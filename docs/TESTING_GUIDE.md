# CapyWeb Testing Guide

## Test Results Summary

**Total Tests: 132**
- **All Passing: ✅ 132/132**

### Test Files

| File | Tests | Status |
|------|-------|--------|
| `capyweb.test.ts` | 38 | ✅ All Pass |
| `integration.test.ts` | 13 | ✅ All Pass |
| `stress.test.ts` | 8 | ✅ All Pass |
| `edge-cases.test.ts` | 73 | ✅ All Pass |

## Running Tests

```bash
# Run all tests
cd supabase/functions/capyweb
deno test --allow-env --allow-read --allow-net tests/

# Run specific test file
deno test --allow-env --allow-read --allow-net tests/edge-cases.test.ts

# Run with verbose output
deno test --allow-env --allow-read --allow-net tests/ -- --reporter=dot
```

## Test Categories

### 1. Query Parser Tests (`capyweb.test.ts`)
- Location extraction (city, state)
- Industry/business type recognition
- Modifier detection
- Intent classification
- Edge cases (empty queries, special characters)

### 2. Integration Tests (`integration.test.ts`)
- End-to-end query processing
- Source discovery and ranking
- Lead deduplication
- Response quality processing

### 3. Stress Tests (`stress.test.ts`)
- Concurrent query processing
- Large deduplication sets (1000+ leads)
- Circuit breaker under load
- Cache performance (10,000 ops)
- Rate limiting simulation
- Memory usage bounds

### 4. Edge Case Tests (`edge-cases.test.ts`)
- 50+ location parsing patterns
- City-to-state inference
- Ambiguous city names
- Multiple query formats
- 100-query random fuzzer
- Concurrent operations

## Key Findings & Fixes

### Issues Found & Fixed

1. **Type Error in Demo Agent**
   - Fixed `extractedAt` type from string to Date

2. **State Detection Improvements**
   - Added city-to-state mapping for 100+ major US cities
   - Fixed "Houston" now correctly infers "TX"
   - Fixed "San Francisco" → "CA", "Portland" → "OR"

3. **Full State Name Parsing**
   - "Miami, Florida" now correctly parses to city="Miami", state="FL"
   - "plumbers in Texas" now correctly recognizes Texas as a state

4. **Ambiguous Abbreviations Documented**
   - "LA" can mean Los Angeles (city) or Louisiana (state)
   - "IN" excluded from state inference (common word "in")
   - "ME" excluded from state inference (common word "me")
   - "OR" excluded from state inference (common word "or")

### Known Ambiguities

| Input | Current Behavior | Notes |
|-------|------------------|-------|
| "dentists in LA" | state=LA (Louisiana) | Use "Los Angeles" for unambiguous CA |
| "near me" | state=undefined | "me" not treated as Maine |
| "plumbers in Portland" | state=OR | Default to Oregon (larger city) |

## Recommendations for Further Testing

### 1. API Integration Testing (requires API keys)
```bash
# Set environment variables
export GOOGLE_PLACES_API_KEY="your-key"
export YELP_API_KEY="your-key"
export BRAVE_API_KEY="your-key"

# Run with real APIs
deno test --allow-env --allow-read --allow-net tests/
```

### 2. Load Testing
```bash
# Run stress tests with more iterations
deno test --allow-env --allow-read --allow-net tests/stress.test.ts
```

### 3. Production Monitoring
- Monitor circuit breaker states via `/health` endpoint
- Track error rates and response times
- Set alerts for >20% error rate (degraded) or >50% (unhealthy)

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────┐
│                      CapyWeb Engine                         │
├─────────────────────────────────────────────────────────────┤
│  Orchestrator (processQuery)                                │
│    ├── Query Parser (parseQuery)                           │
│    ├── Source Discovery (discoverSources)                  │
│    ├── Source Ranker (rankSources)                         │
│    ├── Parallel Executor (scrapeSourcesParallel)           │
│    └── Deduplicator (deduplicateLeads)                     │
├─────────────────────────────────────────────────────────────┤
│  Agents                                                     │
│    ├── Google Agent (Places API / HTML fallback)           │
│    ├── Yelp Agent (Fusion API / HTML fallback)             │
│    ├── BBB Agent (HTML scraping)                           │
│    ├── Chamber Agent (HTML scraping)                       │
│    ├── Dynamic Scraper (JSON-LD, common patterns)          │
│    └── Demo Agent (mock data for testing)                  │
├─────────────────────────────────────────────────────────────┤
│  Utilities                                                  │
│    ├── Retry Logic (exponential backoff + jitter)          │
│    ├── Circuit Breaker (fail-fast pattern)                 │
│    ├── Rate Limiter (token bucket algorithm)               │
│    ├── Cache (LRU with TTL)                                │
│    └── Logger (structured JSON logging)                    │
└─────────────────────────────────────────────────────────────┘
```

## Error Handling

The system is designed to be "unbreakable":

1. **Circuit Breakers** - Prevent cascading failures
   - Opens after 5 consecutive failures
   - Half-open state after 30 seconds
   - Closes after 2 successes

2. **Retry Logic** - Automatic retry with backoff
   - Max 3 attempts by default
   - Exponential backoff: 1s, 2s, 4s
   - Jitter: ±30% randomization

3. **Graceful Degradation** - Falls back to known sources
   - If discovery fails, uses hardcoded source list
   - If all agents fail, returns empty results (not error)

4. **Rate Limiting** - Protects against abuse
   - Global: 100 requests/minute
   - Per-user: 20 requests/minute

## Adding New Tests

```typescript
// tests/my-test.ts
import { assertEquals, assertExists } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { parseQuery } from '../engines/query-parser.ts';

Deno.test("My test name", () => {
  const result = parseQuery("plumbers in Austin, TX");
  assertEquals(result.location.city, "Austin");
  assertEquals(result.location.state, "TX");
});
```

## Performance Benchmarks

| Operation | Target | Actual |
|-----------|--------|--------|
| Query parsing | <5ms | ~1ms |
| Dedup 1000 leads | <5s | ~4ms |
| Cache 10k ops | <1s | ~22ms |
| Concurrent queries (5) | <120s | ~1s |

---

*Last updated: 2026-01-30*
*Test suite version: 1.0*
