# Alive + Aware: Autonomous Agent Architecture

> **Capy Chat** evolves from a stateless query processor to a **persistent, aware, and controllable** agent system.

---

## 1. Design Principles

1. **Always Alive** — Agents persist until explicitly stopped; they don't die on task completion
2. **Fully Aware** — Agents know their state, progress, confidence, and can reflect on their work
3. **Immediately Stoppable** — STOP button cancels ALL work within ~100ms (AbortController pattern)
4. **Plan Before Acting** — Search planning phase before ANY tool execution
5. **Confidence-Driven** — Stop when confident, not when sources are exhausted
6. **Non-Blocking UI** — Everything streams via SSE; UI never freezes

---

## 2. Agent Lifecycle State Machine

```
                    ┌─────────────────────────────────────────────────────────┐
                    │                                                         │
                    ▼                                                         │
┌─────────┐    ┌─────────┐    ┌─────────┐    ┌─────────┐    ┌─────────┐    │
│ CREATED │───▶│ PLANNING│───▶│ RUNNING │───▶│ PAUSED  │───▶│ RUNNING │────┘
└─────────┘    └─────────┘    └─────────┘    └─────────┘    └─────────┘
     │              │              │              │              │
     │              │              │              │              │
     │              ▼              ▼              ▼              ▼
     │         ┌─────────┐    ┌─────────┐    ┌─────────┐    ┌─────────┐
     └────────▶│  ERROR  │◀───│ STOPPED │◀───│COMPLETED│◀───│ STOPPED │
               └─────────┘    └─────────┘    └─────────┘    └─────────┘
                    │              │              │
                    ▼              ▼              ▼
               ┌──────────────────────────────────────┐
               │          RECOVERABLE?                │
               │  YES: retry → PLANNING               │
               │  NO:  → TERMINATED                   │
               └──────────────────────────────────────┘
```

### State Definitions

| State | Description | Transitions |
|-------|-------------|-------------|
| `CREATED` | Agent instantiated, awaiting start | → `PLANNING`, `STOPPED` |
| `PLANNING` | Analyzing query, building search plan | → `RUNNING`, `ERROR`, `STOPPED` |
| `RUNNING` | Actively executing tasks | → `PAUSED`, `COMPLETED`, `ERROR`, `STOPPED` |
| `PAUSED` | Temporarily halted, state preserved | → `RUNNING`, `STOPPED` |
| `COMPLETED` | Task finished successfully | → `STOPPED` |
| `ERROR` | Recoverable error occurred | → `PLANNING` (retry), `TERMINATED` |
| `STOPPED` | User-initiated stop, clean shutdown | Terminal |
| `TERMINATED` | Unrecoverable failure | Terminal |

---

## 3. Cancellation Model (AbortController Pattern)

```typescript
// Every agent has a cancellation token
interface CancellationToken {
  signal: AbortSignal;
  abort: (reason?: string) => void;
  isAborted: boolean;
  reason?: string;
}

// All async operations check the token
async function fetchSource(url: string, token: CancellationToken) {
  if (token.isAborted) throw new AbortedError(token.reason);
  
  const response = await fetch(url, { signal: token.signal });
  
  if (token.isAborted) throw new AbortedError(token.reason);
  
  return response;
}
```

### Cancellation Propagation

```
┌──────────────────────────────────────────────────────────────┐
│  STOP Button Click                                           │
└───────────────────────────────┬──────────────────────────────┘
                                │
                                ▼
┌──────────────────────────────────────────────────────────────┐
│  Frontend: agentStore.stopAgent(agentId)                     │
│  → Sends SSE message: { type: 'cancel', agentId }            │
└───────────────────────────────┬──────────────────────────────┘
                                │ < 10ms
                                ▼
┌──────────────────────────────────────────────────────────────┐
│  Backend: AgentRegistry.cancelAgent(agentId)                 │
│  → Finds agent, calls agent.cancel()                         │
└───────────────────────────────┬──────────────────────────────┘
                                │ < 1ms
                                ▼
┌──────────────────────────────────────────────────────────────┐
│  Agent: this.cancellationToken.abort('user_stop')            │
│  → AbortController.abort() triggers ALL abort signals        │
└───────────────────────────────┬──────────────────────────────┘
                                │ < 1ms
                                ▼
┌──────────────────────────────────────────────────────────────┐
│  All in-flight requests throw AbortError                     │
│  → Parallel executor catches, stops pending tasks            │
│  → Agent transitions to STOPPED                              │
│  → SSE emits: { type: 'stopped', agentId, results }          │
└──────────────────────────────────────────────────────────────┘
                                │
                                ▼
                    Total time: < 100ms
```

---

## 4. Source Prioritization Graph

```
                         ┌─────────────────┐
                         │   USER QUERY    │
                         └────────┬────────┘
                                  │
                                  ▼
                    ┌─────────────────────────┐
                    │     SEARCH PLANNER      │
                    │   (Analyze Intent +     │
                    │    Location + Role)     │
                    └────────────┬────────────┘
                                 │
             ┌───────────────────┼───────────────────┐
             │                   │                   │
             ▼                   ▼                   ▼
    ┌────────────────┐  ┌────────────────┐  ┌────────────────┐
    │ PEOPLE SEARCH  │  │ BUSINESS SEARCH│  │ ENRICHMENT     │
    └───────┬────────┘  └───────┬────────┘  └───────┬────────┘
            │                   │                   │
            ▼                   ▼                   ▼

    ┌─────────────────────────────────────────────────────────┐
    │                    TIER 1 (HIGH VALUE)                  │
    │  Apollo.io → Clado → RocketReach → PDL                  │
    │  (verified emails, direct phones, decision-makers)      │
    │  Cost: $$$  |  Confidence: 0.85-0.95                    │
    └────────────────────────────┬────────────────────────────┘
                                 │
                                 ▼ (if confidence < 0.7 OR need more)
    ┌─────────────────────────────────────────────────────────┐
    │                    TIER 2 (STRUCTURED)                  │
    │  LinkedIn → Crunchbase → Business Registry              │
    │  (verified company data, funding, filings)              │
    │  Cost: $$   |  Confidence: 0.70-0.85                    │
    └────────────────────────────┬────────────────────────────┘
                                 │
                                 ▼ (if confidence < 0.5 OR need more)
    ┌─────────────────────────────────────────────────────────┐
    │                    TIER 3 (DIRECTORIES)                 │
    │  Google Maps → Yelp → Yellow Pages                      │
    │  (business info, phones, addresses)                     │
    │  Cost: $    |  Confidence: 0.50-0.70                    │
    └────────────────────────────┬────────────────────────────┘
                                 │
                                 ▼ (last resort only)
    ┌─────────────────────────────────────────────────────────┐
    │                    TIER 4 (WEB SCRAPING)                │
    │  Website Contact Page → Web Search → Conference Sites   │
    │  (unstructured, variable quality)                       │
    │  Cost: ¢    |  Confidence: 0.30-0.50                    │
    └─────────────────────────────────────────────────────────┘
```

### Priority Matrix

| Source | Priority | Best For | Email Rate | Phone Rate | Cost/Hit |
|--------|----------|----------|------------|------------|----------|
| Apollo | 1 | B2B contacts | 85% verified | 60% | $0.10 |
| Clado | 2 | Decision-makers | 80% | 55% | $0.08 |
| RocketReach | 3 | Professionals | 75% | 45% | $0.12 |
| PDL | 4 | Bulk data | 70% | 40% | $0.05 |
| LinkedIn | 5 | Titles/companies | 20%* | 5% | $0.00 |
| Crunchbase | 6 | Startups/funding | 30% | 10% | $0.02 |
| Business Registry | 7 | Owners/officers | 10% | 5% | $0.00 |
| Google Maps | 8 | Local business | 5% | 90% | $0.00 |
| Yelp | 9 | Reviews/ratings | 5% | 80% | $0.00 |
| Yellow Pages | 10 | Traditional biz | 5% | 85% | $0.00 |
| Web Scraping | 11 | Edge cases | varies | varies | $0.00 |

*LinkedIn email requires enrichment; raw data is profile URLs

---

## 5. Confidence-Driven Stopping Logic

```typescript
interface ConfidenceMetrics {
  emailCoverage: number;     // % of leads with verified email
  phoneCoverage: number;     // % of leads with phone
  titleMatch: number;        // % of leads matching requested role
  companyMatch: number;      // % of leads from target industry
  sourceAgreement: number;   // cross-source validation score
  freshness: number;         // how recent is the data
}

function calculateConfidence(leads: Lead[], criteria: SearchCriteria): number {
  const weights = {
    emailCoverage: 0.25,
    phoneCoverage: 0.15,
    titleMatch: 0.20,
    companyMatch: 0.15,
    sourceAgreement: 0.15,
    freshness: 0.10,
  };
  
  const metrics = computeMetrics(leads, criteria);
  
  return Object.entries(weights).reduce(
    (sum, [key, weight]) => sum + metrics[key] * weight,
    0
  );
}

// Stopping conditions
const STOP_CONDITIONS = {
  highConfidence: (c) => c.overall >= 0.85,
  sufficientData: (c, leads) => leads.length >= 50 && c.overall >= 0.70,
  diminishingReturns: (c, history) => {
    const last3 = history.slice(-3);
    const improvement = last3[2] - last3[0];
    return improvement < 0.05 && c.overall >= 0.60;
  },
  budgetExhausted: (spent, budget) => spent >= budget,
  timeoutReached: (elapsed, timeout) => elapsed >= timeout,
};
```

### Confidence State Machine

```
                    ┌───────────────────────────────────┐
                    │  confidence < 0.3                 │
                    │  "EXPLORING" - try all Tier 1     │
                    └─────────────────┬─────────────────┘
                                      │ found leads
                                      ▼
                    ┌───────────────────────────────────┐
                    │  0.3 <= confidence < 0.6          │
                    │  "GATHERING" - try Tier 1+2       │
                    └─────────────────┬─────────────────┘
                                      │ decent coverage
                                      ▼
                    ┌───────────────────────────────────┐
                    │  0.6 <= confidence < 0.85         │
                    │  "REFINING" - selective Tier 3    │
                    └─────────────────┬─────────────────┘
                                      │ high confidence
                                      ▼
                    ┌───────────────────────────────────┐
                    │  confidence >= 0.85               │
                    │  "COMPLETE" - stop searching      │
                    └───────────────────────────────────┘
```

---

## 6. Search Planning Phase

Every search begins with a planning phase BEFORE any tool execution:

```typescript
interface SearchPlan {
  id: string;
  query: string;
  intent: QueryIntent;
  
  // Parsed requirements
  requirements: {
    targetType: 'person' | 'business' | 'both';
    roles?: string[];
    industries?: string[];
    locations?: Location[];
    companySize?: 'startup' | 'smb' | 'enterprise' | 'any';
    dataNeeds: ('email' | 'phone' | 'linkedin' | 'title' | 'company')[];
  };
  
  // Planned execution
  phases: SearchPhase[];
  
  // Budget constraints
  budget: {
    maxSources: number;
    maxTimeMs: number;
    maxCost: number;
    targetLeads: number;
  };
  
  // Confidence targets
  confidenceTarget: number;
  stopConditions: StopCondition[];
}

interface SearchPhase {
  id: string;
  tier: 1 | 2 | 3 | 4;
  sources: SourceConfig[];
  parallelism: number;
  expectedLeads: number;
  expectedConfidence: number;
  dependsOn?: string[];  // phases that must complete first
}
```

### Planning Flow

```
┌─────────────────────────────────────────────────────────────────┐
│                         PLANNING PHASE                          │
│                                                                 │
│  1. Parse Query                                                 │
│     "Find marketing directors at SaaS companies in Austin"     │
│     → intent: find_by_role                                      │
│     → role: "marketing director"                                │
│     → industry: "saas"                                          │
│     → location: "Austin, TX"                                    │
│                                                                 │
│  2. Determine Data Needs                                        │
│     → needs: [email, linkedin, title, company]                  │
│     → priority: email > linkedin > title                        │
│                                                                 │
│  3. Select Sources                                              │
│     Phase 1: Apollo (best for role + email + industry)          │
│     Phase 2: RocketReach (if Apollo < 20 leads)                 │
│     Phase 3: LinkedIn + Enrichment (if confidence < 0.6)        │
│                                                                 │
│  4. Set Budget & Constraints                                    │
│     → maxLeads: 50                                              │
│     → maxTime: 60s                                              │
│     → confidenceTarget: 0.75                                    │
│                                                                 │
│  5. Generate Plan                                               │
│     → 3 phases, 4 sources, estimated 45s                        │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
                                  │
                                  ▼
                      ┌───────────────────┐
                      │  EXECUTION PHASE  │
                      └───────────────────┘
```

---

## 7. Parallel Execution Model

```typescript
class ParallelExecutor {
  private maxConcurrency: number;
  private activeCount: number = 0;
  private queue: Task[] = [];
  private results: Map<string, TaskResult> = new Map();
  
  async executePhase(
    phase: SearchPhase, 
    token: CancellationToken
  ): Promise<PhaseResult> {
    const tasks = phase.sources.map(source => ({
      id: `${phase.id}:${source.name}`,
      source,
      priority: source.priority,
    }));
    
    // Sort by priority
    tasks.sort((a, b) => a.priority - b.priority);
    
    // Execute with concurrency limit
    const results = await this.executeWithConcurrency(
      tasks,
      phase.parallelism,
      token
    );
    
    return {
      phaseId: phase.id,
      results,
      totalLeads: results.reduce((sum, r) => sum + r.leads.length, 0),
      duration: /* computed */,
    };
  }
  
  private async executeWithConcurrency<T>(
    tasks: Task[],
    limit: number,
    token: CancellationToken
  ): Promise<T[]> {
    const results: T[] = [];
    const executing: Promise<void>[] = [];
    
    for (const task of tasks) {
      if (token.isAborted) break;
      
      const promise = this.executeTask(task, token)
        .then(result => { results.push(result); })
        .finally(() => {
          executing.splice(executing.indexOf(promise), 1);
        });
      
      executing.push(promise);
      
      if (executing.length >= limit) {
        await Promise.race(executing);
      }
    }
    
    await Promise.all(executing);
    return results;
  }
}
```

### Execution Flow

```
┌─────────────────────────────────────────────────────────────────┐
│                      PARALLEL EXECUTOR                          │
│                                                                 │
│  Phase 1: Tier 1 Sources (parallelism: 2)                       │
│  ┌─────────────┐  ┌─────────────┐                               │
│  │   Apollo    │  │   Clado     │   ← executing                 │
│  │  (running)  │  │  (running)  │                               │
│  └─────────────┘  └─────────────┘                               │
│  ┌─────────────┐  ┌─────────────┐                               │
│  │ RocketReach │  │    PDL      │   ← queued                    │
│  │  (waiting)  │  │  (waiting)  │                               │
│  └─────────────┘  └─────────────┘                               │
│                                                                 │
│  When Apollo completes:                                         │
│  → Results merged into lead pool                                │
│  → Confidence recalculated                                      │
│  → If confidence >= target, STOP all remaining                  │
│  → Otherwise, RocketReach starts                                │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

---

## 8. Data Flow Architecture

```
┌──────────────────────────────────────────────────────────────────┐
│                           FRONTEND                               │
│                                                                  │
│  ┌─────────────┐    ┌─────────────┐    ┌─────────────────────┐   │
│  │  AgentStore │◀───│   SSE       │◀───│  EventSource        │   │
│  │  (Zustand)  │    │  Listener   │    │  Connection         │   │
│  └──────┬──────┘    └─────────────┘    └─────────────────────┘   │
│         │                                         ▲              │
│         ▼                                         │              │
│  ┌─────────────────────────────────────┐          │              │
│  │  Components (AgentStatusBar, etc)   │──────────┘              │
│  │  ← Subscribe to store slices        │  (STOP/PAUSE commands)  │
│  └─────────────────────────────────────┘                         │
│                                                                  │
└──────────────────────────────────────────────────────────────────┘
                              │
                              │ HTTP/SSE
                              ▼
┌──────────────────────────────────────────────────────────────────┐
│                           BACKEND                                │
│                                                                  │
│  ┌─────────────────────────────────────────────────────────────┐ │
│  │                    AGENT REGISTRY                           │ │
│  │  ┌─────────┐  ┌─────────┐  ┌─────────┐                      │ │
│  │  │ Agent 1 │  │ Agent 2 │  │ Agent 3 │  ...                 │ │
│  │  └────┬────┘  └────┬────┘  └────┬────┘                      │ │
│  └───────┼────────────┼────────────┼───────────────────────────┘ │
│          │            │            │                             │
│          ▼            ▼            ▼                             │
│  ┌─────────────────────────────────────────────────────────────┐ │
│  │                    PARALLEL EXECUTOR                        │ │
│  │  ← Manages concurrent source queries                        │ │
│  │  ← Respects cancellation tokens                             │ │
│  │  ← Streams results as they arrive                           │ │
│  └───────────────────────────┬─────────────────────────────────┘ │
│                              │                                   │
│                              ▼                                   │
│  ┌─────────────────────────────────────────────────────────────┐ │
│  │                    SOURCE ROUTER                            │ │
│  │  Apollo → Clado → RocketReach → PDL → LinkedIn → ...        │ │
│  └─────────────────────────────────────────────────────────────┘ │
│                                                                  │
└──────────────────────────────────────────────────────────────────┘
```

---

## 9. SSE Event Protocol

### Event Types

```typescript
type SSEEventType = 
  | 'agent:created'      // Agent instantiated
  | 'agent:planning'     // Planning phase started
  | 'agent:plan'         // Plan generated
  | 'agent:running'      // Execution started
  | 'agent:task:start'   // Individual task started
  | 'agent:task:complete'// Individual task completed
  | 'agent:lead'         // New lead found
  | 'agent:confidence'   // Confidence updated
  | 'agent:paused'       // Agent paused
  | 'agent:resumed'      // Agent resumed
  | 'agent:completed'    // All work done
  | 'agent:stopped'      // User stopped
  | 'agent:error';       // Error occurred

interface SSEEvent<T = unknown> {
  id: string;            // Event ID for resumability
  type: SSEEventType;
  agentId: string;
  timestamp: number;
  data: T;
}
```

### Example Event Stream

```
data: {"id":"e1","type":"agent:created","agentId":"a1","timestamp":1699999999000,"data":{"query":"Find CTOs in Austin"}}

data: {"id":"e2","type":"agent:planning","agentId":"a1","timestamp":1699999999100,"data":{"stage":"parsing"}}

data: {"id":"e3","type":"agent:plan","agentId":"a1","timestamp":1699999999500,"data":{"phases":3,"sources":["apollo","rocketreach","linkedin"],"estimatedTime":45000}}

data: {"id":"e4","type":"agent:running","agentId":"a1","timestamp":1699999999600,"data":{"phase":1}}

data: {"id":"e5","type":"agent:task:start","agentId":"a1","timestamp":1699999999700,"data":{"source":"apollo","query":"cto saas austin"}}

data: {"id":"e6","type":"agent:lead","agentId":"a1","timestamp":1700000000500,"data":{"name":"John Smith","title":"CTO","company":"Acme SaaS","email":"john@acme.com"}}

data: {"id":"e7","type":"agent:confidence","agentId":"a1","timestamp":1700000001000,"data":{"value":0.72,"leads":15,"emailCoverage":0.80}}

data: {"id":"e8","type":"agent:completed","agentId":"a1","timestamp":1700000030000,"data":{"leads":47,"confidence":0.86,"duration":31000}}
```

---

## 10. Error Recovery

### Retry Strategy

```typescript
const RETRY_CONFIG = {
  maxRetries: 3,
  backoffMs: [1000, 2000, 4000],  // Exponential backoff
  retryableErrors: [
    'ECONNRESET',
    'ETIMEDOUT', 
    'rate_limited',
    'service_unavailable',
  ],
  nonRetryableErrors: [
    'invalid_api_key',
    'quota_exceeded',
    'unauthorized',
  ],
};

async function withRetry<T>(
  fn: () => Promise<T>,
  config: RetryConfig,
  token: CancellationToken
): Promise<T> {
  let lastError: Error;
  
  for (let attempt = 0; attempt <= config.maxRetries; attempt++) {
    if (token.isAborted) throw new AbortedError();
    
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      
      if (isNonRetryable(error, config)) {
        throw error;
      }
      
      if (attempt < config.maxRetries) {
        await sleep(config.backoffMs[attempt], token);
      }
    }
  }
  
  throw lastError;
}
```

### Circuit Breaker

```typescript
class CircuitBreaker {
  private failures: number = 0;
  private lastFailure: number = 0;
  private state: 'closed' | 'open' | 'half-open' = 'closed';
  
  async execute<T>(fn: () => Promise<T>): Promise<T> {
    if (this.state === 'open') {
      if (Date.now() - this.lastFailure > this.resetTimeout) {
        this.state = 'half-open';
      } else {
        throw new CircuitOpenError();
      }
    }
    
    try {
      const result = await fn();
      this.onSuccess();
      return result;
    } catch (error) {
      this.onFailure();
      throw error;
    }
  }
  
  private onSuccess() {
    this.failures = 0;
    this.state = 'closed';
  }
  
  private onFailure() {
    this.failures++;
    this.lastFailure = Date.now();
    
    if (this.failures >= this.threshold) {
      this.state = 'open';
    }
  }
}
```

---

## 11. File Structure

```
supabase/functions/capy-chat/
├── agent-runtime/
│   ├── agent.ts              # Core agent class
│   ├── agent-registry.ts     # Global agent registry
│   ├── search-planner.ts     # Pre-execution planning
│   ├── source-router.ts      # Source prioritization
│   ├── confidence-tracker.ts # Confidence scoring
│   ├── parallel-executor.ts  # Concurrent execution
│   ├── types.ts              # All type definitions
│   └── __tests__/
│       ├── agent.test.ts
│       ├── cancellation.test.ts
│       ├── parallel-executor.test.ts
│       └── confidence.test.ts
├── agents/
│   └── orchestrator.ts       # Enhanced orchestrator
├── brain/
│   └── (existing reasoning-loop.ts, sources/, etc.)
└── index.ts                  # Entry point

web/src/
├── stores/
│   └── agentStore.ts         # Zustand agent store
└── components/
    └── agent/
        ├── AgentStatusBar.tsx
        ├── AgentTaskList.tsx
        └── AgentThinking.tsx
```

---

## 12. Performance Targets

| Metric | Target | Measurement |
|--------|--------|-------------|
| Stop latency | < 100ms | Time from STOP click to all work cancelled |
| Planning phase | < 500ms | Time to generate search plan |
| First lead | < 3s | Time to stream first result to UI |
| UI responsiveness | 60fps | No frame drops during streaming |
| Memory per agent | < 10MB | Includes all state and buffered results |
| Concurrent agents | 10+ | Per user session |

---

## 13. Security Considerations

1. **API Key Isolation** — Each source adapter has its own key scope
2. **Rate Limiting** — Per-user, per-source rate limits
3. **Data Sanitization** — All scraped data sanitized before storage
4. **Cancellation Audit** — Log all user-initiated stops
5. **Cost Controls** — Budget limits enforced at agent level

---

## Next Steps

1. Implement `agent-runtime/` backend modules
2. Update orchestrator with new agent lifecycle
3. Create frontend store and components
4. Add comprehensive test coverage
5. Performance testing and optimization
