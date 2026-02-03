/**
 * Parallel Executor Tests
 */

import { assertEquals, assertExists } from 'https://deno.land/std@0.208.0/assert/mod.ts';
import { ParallelExecutor, executeBatches, withTimeout } from '../parallel-executor.ts';
import { createCancellationToken, AbortedError } from '../types.ts';
import type { Task, ExecutorEvent } from '../index.ts';

// Helper to create test tasks
function createTestTask(id: string, source: string, priority: number = 0): Task {
  return {
    id,
    phaseId: 'phase-1',
    source: source as Task['source'],
    query: 'test query',
    status: 'pending',
    priority,
    createdAt: new Date(),
    retryCount: 0,
  };
}

Deno.test('ParallelExecutor - executes all tasks', async () => {
  const executor = new ParallelExecutor(2);
  const token = createCancellationToken();
  
  const tasks = [
    createTestTask('t1', 'apollo'),
    createTestTask('t2', 'yelp'),
  ];
  
  const results = await executor.executeTasks(tasks, token);
  
  assertEquals(results.length, 2);
  assertEquals(tasks[0].status, 'completed');
  assertEquals(tasks[1].status, 'completed');
});

Deno.test('ParallelExecutor - respects concurrency limit', async () => {
  const executor = new ParallelExecutor(1); // Only 1 concurrent
  const token = createCancellationToken();
  
  const executionOrder: string[] = [];
  const events: ExecutorEvent[] = [];
  
  const tasks = [
    createTestTask('t1', 'apollo', 1),
    createTestTask('t2', 'yelp', 2),
    createTestTask('t3', 'linkedin', 3),
  ];
  
  await executor.executeTasks(tasks, token, (event) => {
    events.push(event);
    if (event.type === 'task:start') {
      executionOrder.push(event.taskId);
    }
  });
  
  // With concurrency 1, tasks should start in order
  assertEquals(executionOrder, ['t1', 't2', 't3']);
});

Deno.test('ParallelExecutor - emits events', async () => {
  const executor = new ParallelExecutor(2);
  const token = createCancellationToken();
  
  const events: ExecutorEvent[] = [];
  
  const tasks = [createTestTask('t1', 'apollo')];
  
  await executor.executeTasks(tasks, token, (event) => {
    events.push(event);
  });
  
  const startEvent = events.find(e => e.type === 'task:start');
  const completeEvent = events.find(e => e.type === 'task:complete');
  
  assertExists(startEvent);
  assertExists(completeEvent);
  assertEquals(startEvent!.taskId, 't1');
  assertEquals(completeEvent!.taskId, 't1');
});

Deno.test('ParallelExecutor - cancels on token abort', async () => {
  const executor = new ParallelExecutor(1);
  const token = createCancellationToken();
  
  const tasks = [
    createTestTask('t1', 'apollo'),
    createTestTask('t2', 'yelp'),
    createTestTask('t3', 'linkedin'),
  ];
  
  // Abort after short delay
  setTimeout(() => token.abort('test_cancel'), 100);
  
  const results = await executor.executeTasks(tasks, token);
  
  // Some tasks should be cancelled
  const cancelledTasks = tasks.filter(t => t.status === 'cancelled');
  assertEquals(cancelledTasks.length > 0, true);
});

Deno.test('ParallelExecutor - handles empty task list', async () => {
  const executor = new ParallelExecutor(2);
  const token = createCancellationToken();
  
  const results = await executor.executeTasks([], token);
  
  assertEquals(results.length, 0);
});

Deno.test('executeBatches - processes in batches', async () => {
  const token = createCancellationToken();
  const items = [1, 2, 3, 4, 5];
  
  const batchCalls: number[] = [];
  
  const results = await executeBatches(
    items,
    2,
    async (item) => {
      batchCalls.push(item);
      return item * 2;
    },
    token
  );
  
  assertEquals(results, [2, 4, 6, 8, 10]);
  assertEquals(batchCalls.length, 5);
});

Deno.test('executeBatches - respects cancellation', async () => {
  const token = createCancellationToken();
  const items = [1, 2, 3, 4, 5];
  
  let processedCount = 0;
  
  // Abort after first batch
  setTimeout(() => token.abort('test'), 50);
  
  try {
    await executeBatches(
      items,
      2,
      async (item) => {
        processedCount++;
        await new Promise(r => setTimeout(r, 100));
        return item;
      },
      token
    );
  } catch (e) {
    assertEquals(e instanceof AbortedError, true);
  }
  
  // Should not have processed all items
  assertEquals(processedCount < 5, true);
});

Deno.test('withTimeout - resolves before timeout', async () => {
  const promise = Promise.resolve('success');
  
  const result = await withTimeout(promise, 1000);
  
  assertEquals(result, 'success');
});

Deno.test('withTimeout - rejects on timeout', async () => {
  let slowTimeoutId: number | undefined;
  const slowPromise = new Promise<string>(resolve => {
    slowTimeoutId = setTimeout(() => resolve('too late'), 5000);
  });
  
  try {
    await withTimeout(slowPromise, 100);
    throw new Error('Should have timed out');
  } catch (e) {
    assertEquals(e instanceof Error && e.message.includes('timed out'), true);
  } finally {
    if (slowTimeoutId) clearTimeout(slowTimeoutId);
  }
});

Deno.test('withTimeout - respects cancellation', async () => {
  const token = createCancellationToken();
  let slowTimeoutId: number | undefined;
  
  const slowPromise = new Promise<string>(resolve => {
    slowTimeoutId = setTimeout(() => resolve('done'), 5000);
  });
  
  // Abort quickly
  const abortTimeoutId = setTimeout(() => token.abort('cancelled'), 50);
  
  try {
    await withTimeout(slowPromise, 10000, token);
    throw new Error('Should have aborted');
  } catch (e) {
    assertEquals(e instanceof AbortedError, true);
  } finally {
    clearTimeout(abortTimeoutId);
    if (slowTimeoutId) clearTimeout(slowTimeoutId);
  }
});
