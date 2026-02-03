/**
 * ALIVE + AWARE Agent
 * 
 * Persistent agent class with state management, task queue, and cancellation support.
 * An agent lives until explicitly stopped - it doesn't die on task completion.
 */

import type {
  AgentState,
  AgentContext,
  AgentConfig,
  AgentError,
  CancellationToken,
  SearchPlan,
  Task,
  Lead,
  ConfidenceMetrics,
  ConfidenceHistory,
  SSEEvent,
  EventEmitter,
  PhaseResult,
} from './types.ts';

import {
  DEFAULT_AGENT_CONFIG,
  createCancellationToken,
  AbortedError,
} from './types.ts';

import { SearchPlanner } from './search-planner.ts';
import { ParallelExecutor } from './parallel-executor.ts';
import { ConfidenceTracker } from './confidence-tracker.ts';

// ============= Agent Class =============

export class Agent {
  private context: AgentContext;
  private config: AgentConfig;
  private cancellationToken: CancellationToken;
  private emit: EventEmitter;
  
  private planner: SearchPlanner;
  private executor: ParallelExecutor;
  private confidenceTracker: ConfidenceTracker;
  
  private stateListeners: Set<(state: AgentState) => void> = new Set();
  private eventId = 0;

  constructor(
    id: string,
    userId: string,
    sessionId: string,
    query: string,
    emit: EventEmitter,
    config: Partial<AgentConfig> = {}
  ) {
    this.config = { ...DEFAULT_AGENT_CONFIG, ...config };
    this.cancellationToken = createCancellationToken();
    this.emit = emit;
    
    // Initialize context
    this.context = {
      id,
      userId,
      sessionId,
      query,
      state: 'CREATED',
      tasks: [],
      completedTasks: [],
      leads: [],
      confidence: this.getEmptyConfidence(),
      confidenceHistory: [],
      createdAt: new Date(),
      errors: [],
      retryCount: 0,
    };
    
    // Initialize components
    this.planner = new SearchPlanner();
    this.executor = new ParallelExecutor(this.config.parallelism, this.config.retryConfig);
    this.confidenceTracker = new ConfidenceTracker(this.config.confidenceTarget);
    
    this.emitEvent('agent:created', { query });
  }

  // ============= Public API =============

  get id(): string { return this.context.id; }
  get state(): AgentState { return this.context.state; }
  get leads(): Lead[] { return [...this.context.leads]; }
  get confidence(): ConfidenceMetrics { return { ...this.context.confidence }; }
  get plan(): SearchPlan | undefined { return this.context.plan; }
  get isAborted(): boolean { return this.cancellationToken.isAborted; }

  /**
   * Start the agent's investigation
   */
  async start(): Promise<void> {
    if (this.context.state !== 'CREATED') {
      throw new Error(`Cannot start agent in state: ${this.context.state}`);
    }
    
    this.context.startedAt = new Date();
    
    try {
      // Phase 1: Planning
      await this.runPlanningPhase();
      
      if (this.cancellationToken.isAborted) return;
      
      // Phase 2: Execution
      await this.runExecutionPhase();
      
    } catch (error) {
      if (error instanceof AbortedError) {
        this.transitionTo('STOPPED');
        return;
      }
      this.handleError(error);
    }
  }

  /**
   * Pause the agent (preserves state)
   */
  pause(): void {
    if (this.context.state !== 'RUNNING') {
      throw new Error(`Cannot pause agent in state: ${this.context.state}`);
    }
    
    this.context.pausedAt = new Date();
    this.transitionTo('PAUSED');
    this.emitEvent('agent:paused', {
      leadsFound: this.context.leads.length,
      confidence: this.context.confidence.overall,
    });
  }

  /**
   * Resume a paused agent
   */
  async resume(): Promise<void> {
    if (this.context.state !== 'PAUSED') {
      throw new Error(`Cannot resume agent in state: ${this.context.state}`);
    }
    
    this.context.pausedAt = undefined;
    this.transitionTo('RUNNING');
    this.emitEvent('agent:resumed', {});
    
    // Continue execution from where we left off
    try {
      await this.runExecutionPhase();
    } catch (error) {
      if (error instanceof AbortedError) {
        this.transitionTo('STOPPED');
        return;
      }
      this.handleError(error);
    }
  }

  /**
   * Stop the agent immediately (cancels all work)
   */
  stop(reason?: string): void {
    if (this.isTerminal()) {
      return; // Already stopped
    }
    
    // Abort all pending work
    this.cancellationToken.abort(reason || 'user_stop');
    
    // Cancel all pending tasks
    for (const task of this.context.tasks) {
      if (task.status === 'pending' || task.status === 'running') {
        task.status = 'cancelled';
      }
    }
    
    this.context.completedAt = new Date();
    this.transitionTo('STOPPED');
    
    this.emitEvent('agent:stopped', {
      reason: reason || 'user_stop',
      leadsFound: this.context.leads.length,
      confidence: this.context.confidence.overall,
      duration: this.getDuration(),
    });
  }

  /**
   * Get the full agent context (for debugging/logging)
   */
  getContext(): Readonly<AgentContext> {
    return { ...this.context };
  }

  /**
   * Add a state change listener
   */
  onStateChange(listener: (state: AgentState) => void): () => void {
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  }

  // ============= Phase Execution =============

  private async runPlanningPhase(): Promise<void> {
    this.transitionTo('PLANNING');
    this.emitEvent('agent:planning', { stage: 'parsing' });
    
    this.cancellationToken.throwIfAborted();
    
    // Generate search plan
    const plan = await this.planner.createPlan(
      this.context.query,
      {
        maxSources: this.config.maxIterations,
        maxTimeMs: this.config.timeoutMs,
        maxCost: 1000, // $10 max
        targetLeads: this.config.maxLeads,
      },
      this.cancellationToken
    );
    
    this.context.plan = plan;
    
    this.emitEvent('agent:plan', {
      phases: plan.phases.length,
      sources: plan.phases.flatMap(p => p.sources.map(s => s.name)),
      estimatedTimeMs: plan.estimatedTimeMs,
      confidenceTarget: plan.confidenceTarget,
    });
  }

  private async runExecutionPhase(): Promise<void> {
    if (!this.context.plan) {
      throw new Error('No plan available for execution');
    }
    
    this.transitionTo('RUNNING');
    this.emitEvent('agent:running', { phase: 1 });
    
    const plan = this.context.plan;
    
    // Execute each phase
    for (const phase of plan.phases) {
      this.cancellationToken.throwIfAborted();
      
      // Check if we should stop based on confidence
      if (this.confidenceTracker.shouldStop(
        this.context.confidence,
        this.context.leads,
        this.context.confidenceHistory
      )) {
        break;
      }
      
      // Check if paused
      if (this.context.state === 'PAUSED') {
        return; // Will be resumed later
      }
      
      this.context.currentPhase = phase.id;
      
      // Execute phase
      const result = await this.executePhase(phase);
      
      // Process results
      this.processPhaseResult(result);
      
      // Update confidence
      this.updateConfidence();
    }
    
    // Mark as completed
    this.context.completedAt = new Date();
    this.transitionTo('COMPLETED');
    
    this.emitEvent('agent:completed', {
      leadsFound: this.context.leads.length,
      confidence: this.context.confidence.overall,
      duration: this.getDuration(),
      sourcesUsed: this.getSourcesUsed(),
    });
  }

  private async executePhase(phase: { id: string; sources: { name: string }[]; parallelism: number }): Promise<PhaseResult> {
    // Create tasks for each source in the phase
    const tasks: Task[] = phase.sources.map((source, idx) => ({
      id: `${phase.id}:${source.name}:${idx}`,
      phaseId: phase.id,
      source: source.name as Task['source'],
      query: this.buildSourceQuery(source.name as Task['source']),
      status: 'pending' as const,
      priority: idx,
      createdAt: new Date(),
      retryCount: 0,
    }));
    
    this.context.tasks.push(...tasks);
    
    // Execute tasks in parallel
    const results = await this.executor.executeTasks(
      tasks,
      this.cancellationToken,
      (event) => {
        if (event.type === 'task:start') {
          this.emitEvent('agent:task:start', event.data);
        } else if (event.type === 'task:complete') {
          this.emitEvent('agent:task:complete', event.data);
          
          // Emit individual leads
          const result = event.data as { leads?: Lead[] };
          if (result.leads) {
            for (const lead of result.leads) {
              this.emitEvent('agent:lead', lead);
            }
          }
        }
      }
    );
    
    // Move completed tasks
    for (const task of tasks) {
      if (task.status !== 'pending' && task.status !== 'running') {
        this.context.completedTasks.push(task);
      }
    }
    this.context.tasks = this.context.tasks.filter(
      t => t.status === 'pending' || t.status === 'running'
    );
    
    // Calculate phase result
    const totalLeads = results.reduce((sum, r) => sum + r.leads.length, 0);
    const duration = results.reduce((max, r) => Math.max(max, r.duration), 0);
    
    return {
      phaseId: phase.id,
      tier: 1, // Will be set correctly by executor
      results,
      totalLeads,
      duration,
      confidence: this.context.confidence.overall,
    };
  }

  // ============= Result Processing =============

  private processPhaseResult(result: PhaseResult): void {
    // Merge leads with deduplication
    for (const taskResult of result.results) {
      for (const lead of taskResult.leads) {
        this.mergeLead(lead);
      }
    }
  }

  private mergeLead(newLead: Lead): void {
    const normalizedName = this.normalizeName(newLead.name);
    const existingIdx = this.context.leads.findIndex(
      l => this.normalizeName(l.name) === normalizedName
    );
    
    if (existingIdx === -1) {
      // New lead
      this.context.leads.push(newLead);
    } else {
      // Merge with existing
      const existing = this.context.leads[existingIdx];
      this.context.leads[existingIdx] = {
        ...existing,
        // Prefer non-null values from new lead
        email: newLead.email || existing.email,
        emailVerified: newLead.emailVerified || existing.emailVerified,
        phone: newLead.phone || existing.phone,
        linkedinUrl: newLead.linkedinUrl || existing.linkedinUrl,
        title: newLead.title || existing.title,
        company: newLead.company || existing.company,
        // Keep higher confidence
        confidence: Math.max(existing.confidence, newLead.confidence),
      };
    }
  }

  private normalizeName(name: string): string {
    return name.toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  // ============= Confidence Tracking =============

  private updateConfidence(): void {
    const metrics = this.confidenceTracker.calculate(
      this.context.leads,
      this.context.plan?.requirements
    );
    
    this.context.confidence = metrics;
    
    // Record history
    this.context.confidenceHistory.push({
      timestamp: Date.now(),
      metrics,
      leadCount: this.context.leads.length,
      phase: this.confidenceTracker.getPhase(metrics.overall),
    });
    
    this.emitEvent('agent:confidence', {
      value: metrics.overall,
      leads: this.context.leads.length,
      emailCoverage: metrics.emailCoverage,
      phoneCoverage: metrics.phoneCoverage,
    });
  }

  private getEmptyConfidence(): ConfidenceMetrics {
    return {
      emailCoverage: 0,
      phoneCoverage: 0,
      titleMatch: 0,
      companyMatch: 0,
      sourceAgreement: 0,
      freshness: 1,
      overall: 0,
    };
  }

  // ============= State Management =============

  private transitionTo(newState: AgentState): void {
    const oldState = this.context.state;
    
    // Validate transition
    if (!this.isValidTransition(oldState, newState)) {
      throw new Error(`Invalid state transition: ${oldState} → ${newState}`);
    }
    
    this.context.state = newState;
    
    // Notify listeners
    for (const listener of this.stateListeners) {
      try {
        listener(newState);
      } catch (e) {
        console.error('State listener error:', e);
      }
    }
  }

  private isValidTransition(from: AgentState, to: AgentState): boolean {
    const transitions: Record<AgentState, AgentState[]> = {
      CREATED: ['PLANNING', 'STOPPED'],
      PLANNING: ['RUNNING', 'ERROR', 'STOPPED'],
      RUNNING: ['PAUSED', 'COMPLETED', 'ERROR', 'STOPPED'],
      PAUSED: ['RUNNING', 'STOPPED'],
      COMPLETED: ['STOPPED'],
      ERROR: ['PLANNING', 'TERMINATED', 'STOPPED'],
      STOPPED: [],
      TERMINATED: [],
    };
    
    return transitions[from]?.includes(to) ?? false;
  }

  private isTerminal(): boolean {
    return this.context.state === 'STOPPED' || this.context.state === 'TERMINATED';
  }

  // ============= Error Handling =============

  private handleError(error: unknown): void {
    const agentError: AgentError = {
      code: error instanceof Error ? error.name : 'UNKNOWN_ERROR',
      message: error instanceof Error ? error.message : String(error),
      timestamp: new Date(),
      recoverable: this.isRecoverableError(error),
    };
    
    this.context.errors.push(agentError);
    
    if (agentError.recoverable && this.context.retryCount < this.config.retryConfig.maxRetries) {
      this.context.retryCount++;
      this.transitionTo('ERROR');
      
      this.emitEvent('agent:error', {
        error: agentError,
        willRetry: true,
        retryCount: this.context.retryCount,
      });
      
      // Schedule retry
      setTimeout(() => {
        if (this.context.state === 'ERROR') {
          this.start().catch(console.error);
        }
      }, this.config.retryConfig.backoffMs[this.context.retryCount - 1] || 4000);
    } else {
      this.transitionTo('TERMINATED');
      
      this.emitEvent('agent:error', {
        error: agentError,
        willRetry: false,
        fatal: true,
      });
    }
  }

  private isRecoverableError(error: unknown): boolean {
    if (!(error instanceof Error)) return false;
    
    const recoverable = this.config.retryConfig.retryableErrors;
    const nonRecoverable = this.config.retryConfig.nonRetryableErrors;
    
    const errorCode = error.name || error.message;
    
    if (nonRecoverable.some(e => errorCode.includes(e))) {
      return false;
    }
    
    return recoverable.some(e => errorCode.includes(e));
  }

  // ============= Helpers =============

  private buildSourceQuery(source: Task['source']): string {
    const plan = this.context.plan;
    if (!plan) return this.context.query;
    
    const req = plan.requirements;
    const location = req.locations?.[0];
    const locationStr = location 
      ? `${location.city || ''} ${location.state || ''}`.trim()
      : '';
    
    switch (source) {
      case 'apollo':
      case 'clado':
      case 'rocketreach':
      case 'pdl':
        return `${req.roles?.[0] || ''} ${req.industries?.[0] || ''} ${locationStr}`.trim();
      
      case 'linkedin':
        return `${req.roles?.[0] || ''} ${req.industries?.[0] || ''} ${locationStr}`.trim();
      
      case 'google_maps':
      case 'yelp':
      case 'yellow_pages':
        return `${req.industries?.[0] || 'businesses'} ${locationStr}`.trim();
      
      case 'business_registry':
        return locationStr || this.context.query;
      
      default:
        return this.context.query;
    }
  }

  private getDuration(): number {
    const end = this.context.completedAt || new Date();
    const start = this.context.startedAt || this.context.createdAt;
    return end.getTime() - start.getTime();
  }

  private getSourcesUsed(): string[] {
    return [...new Set(this.context.completedTasks.map(t => t.source))];
  }

  private emitEvent(type: SSEEvent['type'], data: unknown): void {
    this.emit({
      id: `${this.context.id}:${++this.eventId}`,
      type,
      agentId: this.context.id,
      timestamp: Date.now(),
      data,
    });
  }
}

export default Agent;
