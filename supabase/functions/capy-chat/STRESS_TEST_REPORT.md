# Capy-Chat Stress Test Report

**Date:** February 3, 2026  
**Reviewer:** AI Code Review Agent  
**Status:** ❌ **NOT PRODUCTION-READY** - Critical issues found

---

## Executive Summary

The capy-chat system is a well-architected lead discovery platform with ReAct-style reasoning, campaign management, and multi-source data integration. However, **5 TypeScript compilation errors** were found, along with several high-severity bugs that could cause production failures.

**Issues by Severity:**
- 🔴 **Critical:** 5 issues (compilation failures, infinite loop risks)
- 🟠 **High:** 8 issues (memory leaks, resource cleanup, error handling gaps)
- 🟡 **Medium:** 12 issues (type safety, edge cases, code quality)
- 🟢 **Low:** 6 issues (documentation, minor improvements)

---

## 🔴 CRITICAL ISSUES

### 1. TypeScript Compilation Errors (5 errors)

**Location:** Multiple files  
**Severity:** 🔴 Critical - Code won't compile

```bash
# Running: deno check index.ts

TS2345: Argument of type 'string' is not assignable to parameter of type 'never'.
    textEmails.push(match[1]);
    at brain/extraction/contact-finder.ts:69:21

TS2345: Type 'Filing' is not assignable to type 'Business | Person'.
    this.mergeLeads(observation.results);
    at brain/reasoning-loop.ts:121:27

TS2532: Object is possibly 'undefined'.
    const name = cleanText(cells[0].replace(/<[^>]+>/g, ''));
    at brain/sources/business-registry.ts:169:32

TS2552: Cannot find name 'match'. (2 occurrences)
    at brain/sources/yellow-pages.ts:142:13, 143:21
```

**Fix Required:**

```typescript
// contact-finder.ts - Line 62-70
export function extractEmails(html: string): string[] {
  const emails = new Set<string>();
  const emailPattern = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
  
  // FIX: Change const to let for mutable array
  const textEmails: string[] = html.match(emailPattern) || [];
  
  const mailtoPattern = /mailto:([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/gi;
  let match;
  while ((match = mailtoPattern.exec(html)) !== null) {
    textEmails.push(match[1]);
  }
  // ...
}

// reasoning-loop.ts - Line 121
// FIX: Filter out Filing and Speaker types before merge
if (observation.success) {
  const leads = observation.results.filter(
    (r): r is Business | Person => 'id' in r && 'confidence' in r
  );
  this.mergeLeads(leads);
}

// business-registry.ts - Line 169
// FIX: Add undefined check
if (cells.length >= 2 && cells[0]) {
  const name = cleanText(cells[0].replace(/<[^>]+>/g, ''));
  // ...
}

// yellow-pages.ts - Line 140-160
// FIX: Declare 'match' variable before while loop
let match: RegExpExecArray | null;
while ((match = infoPattern.exec(html)) !== null) {
  const block = match[1];
  // ...
}
```

---

### 2. Potential Infinite Loop in ReAct Reasoning Loop

**Location:** `brain/reasoning-loop.ts` - `investigate()` method  
**Severity:** 🔴 Critical - Can hang the server

**Issue:** The `shouldStop()` method only checks iteration count and timeout, but the loop can run forever if:
1. LLM always returns `shouldStop: false`
2. Heuristic fallback always finds sources to try
3. No leads are found but sources keep returning empty results

```typescript
// Current code - line 57
while (!this.shouldStop()) {
  this.state.iterations++;
  // ... can loop forever if heuristicThink always returns a source
}
```

**Fix:**

```typescript
// Add additional safeguards
private shouldStop(): boolean {
  if (!this.state) return true;

  // NEW: Hard stop after too many consecutive empty results
  const recentObservations = this.state.observations.slice(-3);
  const allEmpty = recentObservations.length >= 3 && 
    recentObservations.every(o => o.results.length === 0);
  if (allEmpty) {
    return true;
  }

  // NEW: Stop if no available sources left
  const availableSources = this.sources.getAvailableSources();
  const untriedSources = availableSources.filter(
    s => !this.state!.sourcesTried.includes(s)
  );
  if (untriedSources.length === 0) {
    return true;
  }

  // Existing checks...
  if (this.state.leads.length >= this.config.maxLeads &&
      this.state.currentConfidence >= this.config.confidenceThreshold) {
    return true;
  }

  if (this.state.iterations >= this.config.maxIterations) {
    return true;
  }

  if (Date.now() - this.state.startTime.getTime() >= this.config.timeoutMs) {
    return true;
  }

  return false;
}
```

---

### 3. Campaign Execution Infinite Loop Risk

**Location:** `campaign/manager.ts` - `executeCampaign()` method  
**Severity:** 🔴 Critical

**Issue:** The campaign execution loop iterates over queries but doesn't track which queries have been processed. If `buildSearchQueries()` generates the same queries repeatedly or the query list is malformed, this can loop indefinitely.

```typescript
// Current code - line 181
for (const query of queries) {
  if (signal.aborted) break;
  // No tracking of processed queries
  // No limit on total queries
}
```

**Fix:**

```typescript
private async executeCampaign(...): Promise<void> {
  // NEW: Track processed queries to prevent duplicates
  const processedQueries = new Set<string>();
  const MAX_QUERIES_PER_RUN = 100; // Hard limit
  let queryCount = 0;

  for (const query of queries) {
    if (signal.aborted) break;
    
    // NEW: Skip duplicate queries
    const queryKey = query.toLowerCase().trim();
    if (processedQueries.has(queryKey)) continue;
    processedQueries.add(queryKey);
    
    // NEW: Hard limit on queries
    if (++queryCount > MAX_QUERIES_PER_RUN) {
      await this.store.addEvent(campaign.id, 'search_completed', 
        `Reached max queries (${MAX_QUERIES_PER_RUN}) for this run`);
      break;
    }
    
    // ... rest of loop
  }
}
```

---

### 4. Memory Leak: Unbounded Event/Lead Arrays

**Location:** `campaign/store.ts`, `agent-runtime/agent.ts`  
**Severity:** 🔴 Critical - Will OOM on long-running campaigns

**Issue:** In-memory store appends to arrays indefinitely without cleanup:

```typescript
// campaign/store.ts - events array grows unbounded
async addEvent(...): Promise<CampaignEvent> {
  const events = this.events.get(campaignId) || [];
  events.push(event);  // Never cleaned up!
  this.events.set(campaignId, events);
}

// campaign/store.ts - leads array on campaign
campaign.leads.push(lead);  // Can grow to millions
```

**Fix:**

```typescript
// Add event limit
async addEvent(...): Promise<CampaignEvent> {
  const events = this.events.get(campaignId) || [];
  events.push(event);
  
  // NEW: Keep only last 1000 events
  if (events.length > 1000) {
    events.splice(0, events.length - 1000);
  }
  
  this.events.set(campaignId, events);
  return event;
}

// Add pagination/streaming for leads instead of loading all in memory
async getLeads(campaignId: string, limit = 100, offset = 0): Promise<CampaignLead[]> {
  // Current implementation is fine, but addLead should have a cap
}

async addLead(...): Promise<CampaignLead> {
  const campaign = this.campaigns.get(campaignId);
  if (!campaign) throw new Error(`Campaign ${campaignId} not found`);
  
  // NEW: Enforce max leads to prevent OOM
  const MAX_LEADS = 10000;
  if (campaign.leads.length >= MAX_LEADS) {
    throw new Error(`Campaign has reached maximum leads (${MAX_LEADS})`);
  }
  // ... rest of method
}
```

---

### 5. Missing AbortController Cleanup

**Location:** `campaign/manager.ts` - Running campaign tracking  
**Severity:** 🔴 Critical - Resource leak

**Issue:** AbortController instances are stored in `runningCampaigns` Map but cleanup only happens on normal completion. If the server crashes or restarts, these are never cleaned up.

```typescript
// Current code
private runningCampaigns: Map<string, RunningCampaign> = new Map();

// Issue: On server restart, all running campaigns are orphaned
```

**Fix:**

```typescript
// Add cleanup on manager construction (for restarts)
constructor(store?: ICampaignStore) {
  this.store = store || getCampaignStore();
  
  // NEW: Mark any previously "running" campaigns as stopped on startup
  this.cleanupOrphanedCampaigns().catch(console.error);
}

private async cleanupOrphanedCampaigns(): Promise<void> {
  const activeCampaigns = await this.store.getActiveCampaigns();
  for (const campaign of activeCampaigns) {
    // These were running when server died, mark as stopped
    await this.store.updateCampaignStatus(
      campaign.id, 
      'stopped', 
      'Server restart - campaign interrupted'
    );
  }
}
```

---

## 🟠 HIGH SEVERITY ISSUES

### 6. No Request Timeout on External API Calls

**Location:** All source files (`yelp.ts`, `google-maps.ts`, `linkedin.ts`, etc.)  
**Severity:** 🟠 High

**Issue:** External fetch calls have no timeout, can hang indefinitely:

```typescript
// Current code - can hang forever
const response = await fetch(url, { headers: {...} });
```

**Fix:**

```typescript
// Create utility function
async function fetchWithTimeout(
  url: string, 
  options: RequestInit = {}, 
  timeoutMs: number = 30000
): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeoutId);
  }
}

// Use everywhere
const response = await fetchWithTimeout(url, { headers }, 30000);
```

---

### 7. Rate Limiting Not Enforced Per-Source

**Location:** `brain/sources/index.ts`  
**Severity:** 🟠 High - Can get API keys banned

**Issue:** No actual rate limiting implementation despite `rateLimit` defined in source configs:

```typescript
// types.ts defines rate limits
rateLimit: 60,  // requests per minute

// But SourceRegistry never enforces them
async execute(action: Action): Promise<SourceResult[]> {
  // No rate limiting check!
  return await handler.execute(action.query, action.params);
}
```

**Fix:**

```typescript
// Add rate limiter
class RateLimiter {
  private timestamps: Map<string, number[]> = new Map();
  
  canProceed(source: string, ratePerMinute: number): boolean {
    const now = Date.now();
    const timestamps = this.timestamps.get(source) || [];
    
    // Remove timestamps older than 1 minute
    const recent = timestamps.filter(t => now - t < 60000);
    
    if (recent.length >= ratePerMinute) {
      return false;
    }
    
    recent.push(now);
    this.timestamps.set(source, recent);
    return true;
  }
}

// In SourceRegistry
private rateLimiter = new RateLimiter();

async execute(action: Action): Promise<SourceResult[]> {
  const sourceConfig = SourceRegistry.sourceCapabilities[action.source];
  
  // Check rate limit
  if (!this.rateLimiter.canProceed(action.source, 60)) {  // default 60/min
    console.warn(`Rate limited: ${action.source}`);
    return [];
  }
  
  // ... rest
}
```

---

### 8. Streaming Response Not Properly Closed on Error

**Location:** `index.ts` - `createStreamingResponse()`  
**Severity:** 🟠 High

**Issue:** If the generator throws, the controller is closed but client may not receive proper error:

```typescript
// Current code
catch (error) {
  const errorEvent = {...};
  controller.enqueue(encoder.encode(`data: ${JSON.stringify(errorEvent)}\n\n`));
  controller.close();  // Client may not receive if error happens during enqueue
}
```

**Fix:**

```typescript
async start(controller) {
  try {
    for await (const event of generator) {
      const data = JSON.stringify(event);
      controller.enqueue(encoder.encode(`data: ${data}\n\n`));
    }
    controller.enqueue(encoder.encode('data: [DONE]\n\n'));
  } catch (error) {
    try {
      const errorEvent: StreamEvent = {
        type: 'error',
        data: { message: error instanceof Error ? error.message : 'Stream error' },
        timestamp: Date.now(),
      };
      controller.enqueue(encoder.encode(`data: ${JSON.stringify(errorEvent)}\n\n`));
    } catch {
      // Ignore enqueue errors during error handling
    }
  } finally {
    // NEW: Always close in finally
    try {
      controller.close();
    } catch {
      // Already closed
    }
  }
}
```

---

### 9. Email Parsing Vulnerable to Injection

**Location:** `router.ts` - `parseEmailSendCommand()`  
**Severity:** 🟠 High - Security

**Issue:** Email subject/body extracted from user message without sanitization:

```typescript
// Current code
const aboutMatch = remaining.match(/(?:about|regarding|re:?)\s+(.+)/i);
if (aboutMatch) {
  subject = aboutMatch[1].trim();  // Unsanitized user input
}
```

**Fix:**

```typescript
function sanitizeEmailContent(content: string): string {
  return content
    .replace(/<[^>]*>/g, '')  // Strip HTML tags
    .replace(/javascript:/gi, '')  // Remove JS protocol
    .substring(0, 1000);  // Limit length
}

// In parseEmailSendCommand
subject = sanitizeEmailContent(aboutMatch[1].trim());
body = sanitizeEmailContent(body || 'This email was sent via Capy Chat.');
```

---

### 10. LLM Response Parsing Fails Silently

**Location:** `brain/reasoning-loop.ts` - `parseThoughtResponse()`  
**Severity:** 🟠 High

**Issue:** If LLM returns invalid JSON, we fall back to heuristic but don't log what went wrong:

```typescript
// Current code
catch {
  return this.heuristicThink(parsedQuery);  // Silent failure
}
```

**Fix:**

```typescript
catch (error) {
  console.warn('[CapyBrain] Failed to parse LLM response:', {
    error: error instanceof Error ? error.message : error,
    response: response.substring(0, 500),
  });
  return this.heuristicThink(parsedQuery);
}
```

---

### 11. Campaign Chat Handler Missing Error Boundaries

**Location:** `campaign/chat-handler.ts`  
**Severity:** 🟠 High

**Issue:** Some handler methods can throw unhandled errors:

```typescript
// handleLeads doesn't wrap findCampaign errors
private async handleLeads(userId: string, campaignName: string) {
  const campaign = await this.findCampaign(userId, campaignName);
  if (!campaign) {
    return { handled: true, response: `❌ Campaign "${campaignName}" not found.` };
  }
  const leads = await this.manager.getLeads(campaign.id, 10);  // Can throw!
}
```

**Fix:**

```typescript
private async handleLeads(userId: string, campaignName: string): Promise<{...}> {
  try {
    const campaign = await this.findCampaign(userId, campaignName);
    if (!campaign) {
      return { handled: true, response: `❌ Campaign "${campaignName}" not found.` };
    }
    const leads = await this.manager.getLeads(campaign.id, 10);
    // ... rest
  } catch (error) {
    return {
      handled: true,
      response: `❌ Error fetching leads: ${error instanceof Error ? error.message : 'Unknown error'}`,
    };
  }
}
```

---

### 12. Agent State Transitions Not Atomic

**Location:** `agent-runtime/agent.ts`  
**Severity:** 🟠 High

**Issue:** State transitions can race with async operations:

```typescript
async start(): Promise<void> {
  if (this.context.state !== 'CREATED') {  // Check
    throw new Error(...);
  }
  
  this.context.startedAt = new Date();  // Update state
  // Gap here where another call could interfere
  
  await this.runPlanningPhase();  // Async operation
}
```

**Fix:**

```typescript
private statelock = false;

async start(): Promise<void> {
  if (this.statelock) {
    throw new Error('State transition in progress');
  }
  this.statelock = true;
  
  try {
    if (this.context.state !== 'CREATED') {
      throw new Error(`Cannot start agent in state: ${this.context.state}`);
    }
    
    this.context.startedAt = new Date();
    this.transitionTo('PLANNING');
    
    // ... rest
  } finally {
    this.statelock = false;
  }
}
```

---

### 13. Parallel Executor Placeholder Adapters in Production

**Location:** `agent-runtime/parallel-executor.ts`  
**Severity:** 🟠 High

**Issue:** The executor registers placeholder adapters that do nothing:

```typescript
const createPlaceholderAdapter = (name: SourceName): SourceAdapter => ({
  name,
  async execute(query): Promise<Lead[]> {
    // Simulate network delay
    await new Promise((resolve) => setTimeout(resolve, 500));
    return [];  // Returns nothing!
  },
});
```

**Fix:** Either:
1. Connect to actual source implementations from `brain/sources/`
2. Or throw an error if adapter isn't properly configured

```typescript
const createPlaceholderAdapter = (name: SourceName): SourceAdapter => ({
  name,
  async execute(): Promise<Lead[]> {
    throw new Error(`Source adapter '${name}' not implemented. Register a real adapter.`);
  },
});
```

---

## 🟡 MEDIUM SEVERITY ISSUES

### 14. Type Abuse: `unknown` and `Record<string, unknown>` Overuse

**Location:** Multiple files  
**Files affected:** `types.ts`, `router.ts`, `campaign/types.ts`

Several places use overly loose types:

```typescript
// types.ts
rawData?: Record<string, unknown>;  // Could be more specific

// StreamEvent
data: unknown;  // Should be discriminated union based on type
```

**Recommendation:** Create specific types for each event type.

---

### 15. Inconsistent Error Handling Patterns

**Location:** Throughout codebase

Some functions return `{ success: false, error }`, others throw, others return empty arrays:

```typescript
// Pattern 1: Return object
return { success: false, error: 'message' };

// Pattern 2: Throw
throw new Error('message');

// Pattern 3: Return empty
return [];
```

**Recommendation:** Standardize on one pattern per layer (sources return empty + log, handlers throw, API returns result objects).

---

### 16. Magic Numbers/Strings

**Location:** Multiple files

```typescript
// brain/reasoning-loop.ts
if (this.state.sourcesTried.length >= 5);  // Magic number

// campaign/manager.ts
await this.sleep(60000, signal);  // Magic number

// router.ts
const emailSummary = result.emails.slice(0, 3).map(...);  // Why 3?
```

**Recommendation:** Extract to named constants.

---

### 17. Missing Input Validation

**Location:** `index.ts` - Main handler

```typescript
const body = await req.json() as Partial<ChatRequest>;
// No validation that body is actually valid JSON
// No validation on field lengths/types
```

**Recommendation:** Add Zod or similar validation:

```typescript
import { z } from 'zod';

const ChatRequestSchema = z.object({
  message: z.string().min(1).max(10000),
  sessionId: z.string().uuid().optional(),
  userId: z.string().max(100).optional(),
  stream: z.boolean().optional(),
});
```

---

### 18. Insufficient Logging

**Location:** Throughout

Many operations complete silently without logging. Add structured logging for:
- Source queries and results
- Campaign state transitions
- Error recovery attempts
- Rate limit hits

---

### 19. HTML Scraping Fragile

**Location:** `yelp.ts`, `yellow-pages.ts`, `business-registry.ts`

Scrapers rely on specific HTML structure that can break anytime:

```typescript
const jsonPattern = /<!--\s*(\{"searchPageProps":[\s\S]*?})\s*-->/g;
```

**Recommendation:** Add fallback parsing, better error handling, and consider using a proper HTML parser like `deno_dom`.

---

### 20. Campaign Name Collision

**Location:** `campaign/store.ts`

Campaign names are matched case-insensitively but stored as-is:

```typescript
async getCampaignByName(userId: string, name: string): Promise<Campaign | null> {
  const normalizedName = name.toLowerCase().trim();
  // Returns first match, but what if "Test" and "test" both exist?
}
```

**Recommendation:** Normalize names on creation or enforce unique constraint.

---

### 21. Confidence Calculation May Divide by Zero

**Location:** `campaign/store.ts`

```typescript
campaign.metrics.averageConfidence = totalConfidence / campaign.leads.length;
// If leads.length is 0 after filtering, this is NaN
```

**Fix:**

```typescript
campaign.metrics.averageConfidence = campaign.leads.length > 0 
  ? totalConfidence / campaign.leads.length 
  : 0;
```

---

### 22. Date/Timezone Handling

**Location:** `campaign/manager.ts`

```typescript
const hour = now.getHours(); // TODO: Handle timezone
```

The TODO comment is concerning for production. Active hours scheduling won't work correctly.

---

### 23. Gemini API Key Exposed in URL

**Location:** `brain/reasoning-loop.ts`, `web-search.ts`, `linkedin.ts`

```typescript
const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${this.geminiKey}`;
```

**Recommendation:** Use `Authorization` header instead:

```typescript
const response = await fetch(url, {
  headers: {
    'x-goog-api-key': this.geminiKey,
  },
});
```

---

### 24. runHistory Array Growth

**Location:** `campaign/manager.ts`

```typescript
campaign.runHistory.push(runRecord);
// Never cleaned up
```

**Fix:** Limit history to last N runs.

---

### 25. Missing Test Coverage

**Location:** `tests/`, `campaign/__tests__/`

Tests exist but don't cover:
- Error paths
- Edge cases (empty results, malformed input)
- Concurrent campaign execution
- Memory pressure scenarios

---

## 🟢 LOW SEVERITY ISSUES

### 26. Documentation Incomplete

`README.md` exists but doesn't document:
- All environment variables needed
- Error codes
- Rate limits
- API response formats

### 27. Inconsistent Naming

Mix of `camelCase`, `snake_case`, and `SCREAMING_CASE`:
- `sourcesTried` vs `sources_tried`
- `CAMPAIGN_COMMAND_PATTERNS` vs `campaignKeywords`

### 28. Dead Code

`agent-runtime/` module is not integrated with main flow (uses placeholder adapters).

### 29. Console Logging Instead of Structured Logs

```typescript
console.log('[web_search] Starting search for:', query);
```

Should use structured logger for production.

### 30. No Health Check for Dependencies

`/health` endpoint reports API key presence but doesn't actually test connectivity.

### 31. Missing CORS Origin Validation

```typescript
'Access-Control-Allow-Origin': '*'  // Allows any origin
```

Should restrict to known frontends in production.

---

## Recommended Priority Order

1. **Immediately:** Fix TypeScript compilation errors (Issue #1)
2. **Before deploy:** Fix infinite loop risks (Issues #2, #3)
3. **Before deploy:** Add request timeouts (Issue #6)
4. **Before deploy:** Fix memory leak issues (Issue #4)
5. **Week 1:** Implement rate limiting (Issue #7)
6. **Week 1:** Add error boundaries (Issues #8, #10, #11)
7. **Week 2:** Security fixes (Issues #9, #23)
8. **Ongoing:** Address medium/low severity issues

---

## Testing Recommendations

Before production, add tests for:

1. **Load test:** 100 concurrent campaign executions
2. **Memory test:** Run 1000 searches, check memory growth
3. **Chaos test:** Kill server mid-campaign, verify recovery
4. **Rate limit test:** Exceed API rate limits, verify backoff
5. **Timeout test:** Mock slow external APIs, verify timeout handling

---

## Conclusion

The codebase has solid architecture but needs the critical issues fixed before production deployment. The TypeScript errors must be fixed first (code won't run), followed by the infinite loop protections and memory management fixes.

Estimated time to production-ready: **2-3 days** of focused work.
