/**
 * CapyWeb Stress Tests - Test system under load
 * 
 * Run with: deno test --allow-net --allow-env tests/stress.test.ts
 */

import { 
  assertEquals, 
  assertLess,
  assertGreater,
  assertExists,
  assertNotEquals,
} from "https://deno.land/std@0.208.0/assert/mod.ts";

import { processQuery } from '../orchestrator.ts';
import { parseQuery } from '../engines/query-parser.ts';
import { deduplicateLeads } from '../agents/deduplicator.ts';
import { CircuitBreaker } from '../utils/circuit-breaker.ts';
import { Cache } from '../utils/cache.ts';
import type { BusinessLead } from '../types/index.ts';

// =============================================================================
// Load Tests
// =============================================================================

Deno.test({
  name: "Stress - Concurrent queries",
  sanitizeResources: false,
  sanitizeOps: false,
  fn: async () => {
  const queries = [
    "plumbers in Austin, TX",
    "electricians in Houston",
    "lawyers in Dallas",
    "restaurants in San Antonio",
    "dentists in El Paso",
  ];
  
  const startTime = Date.now();
  
  const results = await Promise.all(
    queries.map(query => processQuery({ query, maxResults: 10 }))
  );
  
  const duration = Date.now() - startTime;
  
  // All should complete
  assertEquals(results.length, 5);
  results.forEach(r => assertEquals(typeof r.success, "boolean"));
  
  // Should complete in reasonable time (not necessarily fast, just not hung)
  assertLess(duration, 120000); // 2 minutes max
  
  console.log(`Concurrent queries completed in ${duration}ms`);
  },
});

Deno.test("Stress - Large deduplication set", () => {
  // Generate 1000 leads with some duplicates
  const leads: BusinessLead[] = [];
  
  for (let i = 0; i < 1000; i++) {
    const isDuplicate = i > 0 && Math.random() < 0.2;
    const originalIndex = isDuplicate ? Math.floor(Math.random() * i) : i;
    
    leads.push({
      id: crypto.randomUUID(),
      name: isDuplicate ? `Business ${originalIndex}` : `Business ${i}`,
      phone: isDuplicate 
        ? `512-555-${String(originalIndex).padStart(4, '0')}` 
        : `512-555-${String(i).padStart(4, '0')}`,
      source: `source-${i % 5}`,
      sourceUrl: `https://source${i % 5}.com`,
      confidence: 0.8,
      extractedAt: new Date(),
    });
  }
  
  const startTime = Date.now();
  const deduped = deduplicateLeads(leads);
  const duration = Date.now() - startTime;
  
  // Should complete quickly (dedup is O(n) for phone-based + O(n²) for remainder)
  assertLess(duration, 5000); // 5 seconds max
  
  // Should have removed some duplicates
  assertLess(deduped.length, leads.length);
  
  console.log(`Deduped ${leads.length} leads to ${deduped.length} in ${duration}ms`);
});

Deno.test("Stress - Circuit breaker under load", async () => {
  const breaker = new CircuitBreaker("stress-test", {
    failureThreshold: 10,
    timeout: 1000,
  });
  
  let successes = 0;
  let failures = 0;
  let circuitOpens = 0;
  
  // Simulate 100 requests with 30% failure rate
  for (let i = 0; i < 100; i++) {
    try {
      await breaker.execute(async () => {
        if (Math.random() < 0.3) {
          throw new Error("Simulated failure");
        }
        return "success";
      });
      successes++;
    } catch (e) {
      if (e instanceof Error && e.name === 'CircuitOpenError') {
        circuitOpens++;
      }
      failures++;
    }
  }
  
  console.log(`Circuit breaker: ${successes} successes, ${failures} failures, ${circuitOpens} circuit opens`);
  
  // Should have some of each
  assertGreater(successes, 0);
});

Deno.test("Stress - Cache under load", async () => {
  const cache = new Cache<string>({ maxSize: 100 });
  
  const operations = 10000;
  const startTime = Date.now();
  
  for (let i = 0; i < operations; i++) {
    const key = `key-${i % 150}`; // More keys than cache size
    
    if (Math.random() < 0.5) {
      cache.set(key, `value-${i}`);
    } else {
      cache.get(key);
    }
  }
  
  const duration = Date.now() - startTime;
  const stats = cache.getStats();
  
  cache.destroy();
  
  // Should complete quickly
  assertLess(duration, 1000); // 1 second max
  
  // Cache should have managed size
  assertLess(stats.size, 101);
  
  console.log(`Cache: ${operations} ops in ${duration}ms, size=${stats.size}, hitRate=${(stats.hitRate * 100).toFixed(1)}%`);
});

// =============================================================================
// Rate Limiting Simulation
// =============================================================================

Deno.test("Stress - Rate limiting simulation", async () => {
  let requestCount = 0;
  const rateLimit = 10; // 10 requests per second
  const window = 1000; // 1 second window
  let windowStart = Date.now();
  let windowCount = 0;
  let throttled = 0;
  
  const makeRequest = async () => {
    const now = Date.now();
    
    // Reset window if needed
    if (now - windowStart > window) {
      windowStart = now;
      windowCount = 0;
    }
    
    // Check rate limit
    if (windowCount >= rateLimit) {
      throttled++;
      return false;
    }
    
    windowCount++;
    requestCount++;
    
    // Simulate some work
    await new Promise(r => setTimeout(r, 10));
    
    return true;
  };
  
  // Fire 50 requests as fast as possible
  const results = await Promise.all(
    Array(50).fill(null).map(() => makeRequest())
  );
  
  const succeeded = results.filter(Boolean).length;
  
  console.log(`Rate limit test: ${succeeded} succeeded, ${throttled} throttled`);
  
  // Should have throttled some requests
  assertGreater(throttled, 0);
});

// =============================================================================
// Memory Tests
// =============================================================================

Deno.test({
  name: "Stress - Memory usage stays bounded",
  sanitizeResources: false,
  sanitizeOps: false,
  fn: async () => {
  const iterations = 100;
  const cache = new Cache<string>({ maxSize: 50 });
  
  for (let i = 0; i < iterations; i++) {
    // Create and process temporary data
    const leads: BusinessLead[] = Array(100).fill(null).map((_, j) => ({
      id: crypto.randomUUID(),
      name: `Business ${i}-${j}`,
      phone: `555-${String(j).padStart(4, '0')}`,
      source: 'test',
      sourceUrl: 'https://test.com',
      confidence: 0.8,
      extractedAt: new Date(),
    }));
    
    deduplicateLeads(leads);
    
    // Add to cache
    cache.set(`iteration-${i}`, JSON.stringify(leads.slice(0, 5)));
  }
  
  const stats = cache.getStats();
  cache.destroy();
  
  // Cache should have evicted old entries
  assertLess(stats.size, 51);
  assertGreater(stats.evictions, 0);
  
  console.log(`Memory test: cache size=${stats.size}, evictions=${stats.evictions}`);
  },
});

// =============================================================================
// Error Recovery Tests
// =============================================================================

Deno.test("Stress - Graceful degradation", async () => {
  // Process query that will mostly use fallback/mock data
  const result = await processQuery({
    query: "underwater basket weavers in Timbuktu", // Obscure query
    maxResults: 5,
  });
  
  // Should still return a valid response structure
  assertEquals(typeof result.success, "boolean");
  assertEquals(Array.isArray(result.leads), true);
  assertGreater(result.metrics.processingTimeMs, 0);
});

Deno.test("Stress - Recovery after circuit opens", async () => {
  const breaker = new CircuitBreaker("recovery-test", {
    failureThreshold: 2,
    successThreshold: 1,
    timeout: 100, // Very short for testing
  });
  
  // Force circuit open
  breaker.onFailure();
  breaker.onFailure();
  
  assertEquals(breaker.isOpen(), true);
  
  // Wait for half-open
  await new Promise(r => setTimeout(r, 150));
  
  // Simulate successful request
  breaker.onSuccess();
  
  // Circuit should be closed now
  assertEquals(breaker.getState().state, "closed");
  
  // Should be able to execute again
  const result = await breaker.execute(async () => "success");
  assertEquals(result, "success");
});
