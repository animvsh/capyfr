/**
 * Parallel Executor
 * 
 * Non-blocking parallel task execution with concurrency control.
 * Respects cancellation tokens and streams results as they arrive.
 */

import type {
  Task,
  TaskResult,
  TaskStatus,
  CancellationToken,
  RetryConfig,
  Lead,
  SourceName,
} from './types.ts';

import { AbortedError, DEFAULT_RETRY_CONFIG } from './types.ts';

// ============= Executor Event Types =============

export interface ExecutorEvent {
  type: 'task:start' | 'task:complete' | 'task:error' | 'task:cancelled';
  taskId: string;
  data: unknown;
}

export type ExecutorEventHandler = (event: ExecutorEvent) => void;

// ============= Source Adapter Interface =============

interface SourceAdapter {
  name: SourceName;
  execute(query: string, params?: Record<string, unknown>, signal?: AbortSignal): Promise<Lead[]>;
}

// ============= Parallel Executor Class =============

export class ParallelExecutor {
  private maxConcurrency: number;
  private retryConfig: RetryConfig;
  private adapters: Map<SourceName, SourceAdapter>;
  
  constructor(
    maxConcurrency: number = 3,
    retryConfig: RetryConfig = DEFAULT_RETRY_CONFIG
  ) {
    this.maxConcurrency = maxConcurrency;
    this.retryConfig = retryConfig;
    this.adapters = new Map();
    
    // Register default adapters
    this.registerDefaultAdapters();
  }

  /**
   * Execute a list of tasks with concurrency control
   */
  async executeTasks(
    tasks: Task[],
    token: CancellationToken,
    onEvent?: ExecutorEventHandler
  ): Promise<TaskResult[]> {
    const results: TaskResult[] = [];
    const executing: Map<string, Promise<void>> = new Map();
    const taskQueue = [...tasks].sort((a, b) => a.priority - b.priority);
    
    const executeTask = async (task: Task): Promise<void> => {
      if (token.isAborted) {
        task.status = 'cancelled';
        return;
      }
      
      try {
        task.status = 'running';
        task.startedAt = new Date();
        
        onEvent?.({
          type: 'task:start',
          taskId: task.id,
          data: { source: task.source, query: task.query },
        });
        
        const result = await this.executeWithRetry(task, token);
        
        task.status = 'completed';
        task.completedAt = new Date();
        task.result = result;
        results.push(result);
        
        onEvent?.({
          type: 'task:complete',
          taskId: task.id,
          data: { 
            source: result.source,
            leads: result.leads,
            duration: result.duration,
          },
        });
        
      } catch (error) {
        if (error instanceof AbortedError) {
          task.status = 'cancelled';
          onEvent?.({
            type: 'task:cancelled',
            taskId: task.id,
            data: { reason: error.message },
          });
        } else {
          task.status = 'failed';
          task.error = error instanceof Error ? error.message : String(error);
          
          onEvent?.({
            type: 'task:error',
            taskId: task.id,
            data: { error: task.error },
          });
        }
      }
    };
    
    // Process queue with concurrency limit
    let index = 0;
    
    while (index < taskQueue.length || executing.size > 0) {
      // Start new tasks up to concurrency limit
      while (executing.size < this.maxConcurrency && index < taskQueue.length) {
        if (token.isAborted) break;
        
        const task = taskQueue[index++];
        const promise = executeTask(task).finally(() => {
          executing.delete(task.id);
        });
        
        executing.set(task.id, promise);
      }
      
      if (token.isAborted) {
        // Cancel all pending tasks
        for (let i = index; i < taskQueue.length; i++) {
          taskQueue[i].status = 'cancelled';
        }
        break;
      }
      
      // Wait for at least one task to complete
      if (executing.size > 0) {
        await Promise.race(executing.values());
      }
    }
    
    // Wait for all remaining executing tasks
    await Promise.all(executing.values());
    
    return results;
  }

  /**
   * Execute a single task with retry logic
   */
  private async executeWithRetry(
    task: Task,
    token: CancellationToken
  ): Promise<TaskResult> {
    let lastError: Error | null = null;
    
    for (let attempt = 0; attempt <= this.retryConfig.maxRetries; attempt++) {
      token.throwIfAborted();
      
      try {
        const startTime = Date.now();
        const leads = await this.executeSource(task.source, task.query, task.params, token);
        const duration = Date.now() - startTime;
        
        return {
          leads,
          duration,
          source: task.source,
        };
        
      } catch (error) {
        if (error instanceof AbortedError) {
          throw error;
        }
        
        lastError = error instanceof Error ? error : new Error(String(error));
        
        // Check if error is retryable
        if (this.isRetryable(lastError)) {
          task.retryCount++;
          
          if (attempt < this.retryConfig.maxRetries) {
            const delay = this.retryConfig.backoffMs[attempt] || 4000;
            await this.sleep(delay, token);
            continue;
          }
        }
        
        // Non-retryable or max retries exceeded
        break;
      }
    }
    
    throw lastError || new Error('Task execution failed');
  }

  /**
   * Execute a source query
   */
  private async executeSource(
    source: SourceName,
    query: string,
    params?: Record<string, unknown>,
    token?: CancellationToken
  ): Promise<Lead[]> {
    const adapter = this.adapters.get(source);
    
    if (!adapter) {
      console.warn(`[ParallelExecutor] No adapter for source: ${source}`);
      return [];
    }
    
    return adapter.execute(query, params, token?.signal);
  }

  /**
   * Register a source adapter
   */
  registerAdapter(adapter: SourceAdapter): void {
    this.adapters.set(adapter.name, adapter);
  }

  /**
   * Check if an error is retryable
   */
  private isRetryable(error: Error): boolean {
    const message = error.message || error.name || '';
    
    // Check non-retryable first
    for (const pattern of this.retryConfig.nonRetryableErrors) {
      if (message.includes(pattern)) {
        return false;
      }
    }
    
    // Check retryable
    for (const pattern of this.retryConfig.retryableErrors) {
      if (message.includes(pattern)) {
        return true;
      }
    }
    
    // Default: retry on network-like errors
    return message.includes('fetch') || message.includes('network');
  }

  /**
   * Sleep with cancellation support
   */
  private async sleep(ms: number, token: CancellationToken): Promise<void> {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(resolve, ms);
      
      if (token.isAborted) {
        clearTimeout(timeout);
        reject(new AbortedError());
        return;
      }
      
      token.signal.addEventListener('abort', () => {
        clearTimeout(timeout);
        reject(new AbortedError());
      }, { once: true });
    });
  }

  /**
   * Register default source adapters
   */
  private registerDefaultAdapters(): void {
    // Note: In production, these would call the actual source APIs
    // For now, they're placeholders that will be connected to brain/sources
    
    const createPlaceholderAdapter = (name: SourceName): SourceAdapter => ({
      name,
      async execute(query: string, _params?: Record<string, unknown>, signal?: AbortSignal): Promise<Lead[]> {
        // Check for abort before async work
        if (signal?.aborted) {
          throw new AbortedError();
        }
        
        // Simulate network delay
        await new Promise((resolve, reject) => {
          const timeout = setTimeout(resolve, 500 + Math.random() * 1500);
          
          if (signal) {
            signal.addEventListener('abort', () => {
              clearTimeout(timeout);
              reject(new AbortedError());
            }, { once: true });
          }
        });
        
        // Return empty for now - real implementation will call source APIs
        console.log(`[${name}] Executing query: ${query}`);
        return [];
      },
    });
    
    // Register all source adapters
    const sources: SourceName[] = [
      'apollo', 'clado', 'rocketreach', 'pdl',
      'linkedin', 'crunchbase', 'business_registry',
      'google_maps', 'yelp', 'yellow_pages',
      'website', 'web_search', 'conference',
    ];
    
    for (const source of sources) {
      this.registerAdapter(createPlaceholderAdapter(source));
    }
  }
}

// ============= Batch Execution Utilities =============

/**
 * Execute tasks in batches
 */
export async function executeBatches<T, R>(
  items: T[],
  batchSize: number,
  executor: (item: T) => Promise<R>,
  token: CancellationToken
): Promise<R[]> {
  const results: R[] = [];
  
  for (let i = 0; i < items.length; i += batchSize) {
    token.throwIfAborted();
    
    const batch = items.slice(i, i + batchSize);
    const batchResults = await Promise.all(
      batch.map(item => executor(item))
    );
    
    results.push(...batchResults);
  }
  
  return results;
}

/**
 * Execute with timeout
 */
export async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  token?: CancellationToken
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error(`Operation timed out after ${timeoutMs}ms`));
    }, timeoutMs);
    
    if (token?.signal) {
      token.signal.addEventListener('abort', () => {
        clearTimeout(timeout);
        reject(new AbortedError());
      }, { once: true });
    }
    
    promise
      .then(result => {
        clearTimeout(timeout);
        resolve(result);
      })
      .catch(error => {
        clearTimeout(timeout);
        reject(error);
      });
  });
}

/**
 * Race tasks and return first successful result
 */
export async function raceToSuccess<T>(
  tasks: Array<() => Promise<T>>,
  token: CancellationToken
): Promise<T | null> {
  const results = await Promise.allSettled(
    tasks.map(task => {
      token.throwIfAborted();
      return task();
    })
  );
  
  for (const result of results) {
    if (result.status === 'fulfilled') {
      return result.value;
    }
  }
  
  return null;
}

export default ParallelExecutor;
