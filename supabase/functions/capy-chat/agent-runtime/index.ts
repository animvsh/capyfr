/**
 * ALIVE + AWARE Agent Runtime
 * 
 * Core exports for the autonomous agent system.
 */

// Types
export type {
  AgentState,
  AgentContext,
  AgentConfig,
  AgentError,
  CancellationToken,
  SearchPlan,
  SearchPhase,
  SearchBudget,
  SearchRequirements,
  ParsedQuery,
  QueryIntent,
  SourceConfig,
  SourceName,
  SourceTier,
  TargetType,
  DataNeed,
  CompanySize,
  ConfidencePhase,
  ConfidenceMetrics,
  ConfidenceHistory,
  StopCondition,
  Lead,
  Task,
  TaskStatus,
  TaskResult,
  PhaseResult,
  Location,
  SSEEvent,
  SSEEventType,
  EventEmitter,
  RetryConfig,
} from './types.ts';

// Type utilities
export {
  AbortedError,
  createCancellationToken,
  DEFAULT_AGENT_CONFIG,
  DEFAULT_RETRY_CONFIG,
  SOURCE_CONFIGS,
} from './types.ts';

// Agent
export { Agent } from './agent.ts';

// Registry
export { AgentRegistry } from './agent-registry.ts';

// Planner
export { SearchPlanner } from './search-planner.ts';

// Router
export { 
  SourceRouter,
  getDefaultPriorityOrder,
  getSourcesByTier,
  getEnabledSources,
} from './source-router.ts';

// Confidence
export {
  ConfidenceTracker,
  createStopCondition,
  getDefaultStopConditions,
} from './confidence-tracker.ts';

// Executor
export {
  ParallelExecutor,
  executeBatches,
  withTimeout,
  raceToSuccess,
} from './parallel-executor.ts';

export type {
  ExecutorEvent,
  ExecutorEventHandler,
} from './parallel-executor.ts';
