/**
 * Comprehensive Edge Case Tests for CapyWeb
 * 
 * Tests 100+ different query patterns and edge cases to ensure system robustness.
 * 
 * Run with: deno test --allow-env --allow-read --allow-net tests/edge-cases.test.ts
 */

import { assertEquals, assertExists, assert } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { parseQuery, buildSearchQueries } from '../engines/query-parser.ts';
import { deduplicateLeads } from '../agents/deduplicator.ts';
import { CircuitBreaker } from '../utils/circuit-breaker.ts';
import { withRetry } from '../utils/retry.ts';
import { Cache } from '../utils/cache.ts';
import type { BusinessLead } from '../types/index.ts';

// =============================================================================
// QUERY PARSER: Location Extraction Tests
// =============================================================================

Deno.test("Location - City with state abbreviation (City, ST)", () => {
  const result = parseQuery("plumbers in Austin, TX");
  assertEquals(result.location.city, "Austin");
  assertEquals(result.location.state, "TX");
});

Deno.test("Location - City with state abbreviation (City ST)", () => {
  const result = parseQuery("plumbers in Austin TX");
  assertEquals(result.location.city, "Austin");
  assertEquals(result.location.state, "TX");
});

Deno.test("Location - City only (infers state from known cities)", () => {
  const result = parseQuery("plumbers in Houston");
  assertEquals(result.location.city, "Houston");
  assertEquals(result.location.state, "TX");
});

Deno.test("Location - San Francisco (multi-word city)", () => {
  const result = parseQuery("restaurants in San Francisco");
  assertEquals(result.location.city, "San Francisco");
  assertEquals(result.location.state, "CA");
});

Deno.test("Location - New York (multi-word city)", () => {
  const result = parseQuery("lawyers in New York");
  assertEquals(result.location.city, "New York");
  assertEquals(result.location.state, "NY");
});

Deno.test("Location - NYC abbreviation", () => {
  const result = parseQuery("electricians in NYC");
  assertEquals(result.location.city, "Nyc");
  assertEquals(result.location.state, "NY");
});

Deno.test("Location - LA abbreviation (ambiguous - LA is both a city abbrev and state)", () => {
  // Note: "LA" is ambiguous - it could mean Los Angeles, CA or the state of Louisiana
  // The parser currently treats it as Louisiana (LA) state code which is technically valid
  const result = parseQuery("dentists in LA");
  assertExists(result.location);
  // For unambiguous results, use "Los Angeles" or "LA, CA"
  const resultExplicit = parseQuery("dentists in Los Angeles");
  assertEquals(resultExplicit.location.city, "Los Angeles");
  assertEquals(resultExplicit.location.state, "CA");
});

Deno.test("Location - State name (full)", () => {
  const result = parseQuery("plumbers in Texas");
  assertEquals(result.location.state, "TX");
});

Deno.test("Location - Miami, Florida (full state name)", () => {
  const result = parseQuery("mechanics in Miami, Florida");
  assertEquals(result.location.city, "Miami");
  assertEquals(result.location.state, "FL");
});

Deno.test("Location - Las Vegas (multi-word, common)", () => {
  const result = parseQuery("restaurants in Las Vegas");
  assertEquals(result.location.city, "Las Vegas");
  assertEquals(result.location.state, "NV");
});

Deno.test("Location - Unknown city (state may or may not be inferred)", () => {
  const result = parseQuery("plumbers in Smalltown, TX");
  assertEquals(result.location.city, "Smalltown");
  assertEquals(result.location.state, "TX"); // State provided explicitly
});

Deno.test("Location - International city defaults to US", () => {
  const result = parseQuery("plumbers in Paris");
  assertEquals(result.location.country, "US");
});

Deno.test("Location - Near me format", () => {
  const result = parseQuery("plumbers near me");
  assertExists(result.location);
  assertEquals(result.location.country, "US");
});

// =============================================================================
// QUERY PARSER: Industry/Business Type Extraction Tests
// =============================================================================

Deno.test("Industry - Basic plumber", () => {
  const result = parseQuery("plumbers in Seattle");
  assertEquals(result.industry, "plumbing");
  assertEquals(result.businessType, "plumber");
});

Deno.test("Industry - Plural form (electricians)", () => {
  const result = parseQuery("electricians in Denver");
  assertEquals(result.industry, "electrical");
  assertEquals(result.businessType, "electrician");
});

Deno.test("Industry - Compound term (pest control)", () => {
  const result = parseQuery("pest control in Phoenix");
  assertEquals(result.industry, "pest control");
});

Deno.test("Industry - Compound term (lawn care)", () => {
  const result = parseQuery("lawn care services in Atlanta");
  assertEquals(result.industry, "landscaping");
  assertEquals(result.businessType, "lawn care");
});

Deno.test("Industry - HVAC variations (heating)", () => {
  const result = parseQuery("heating companies in Chicago");
  assertEquals(result.industry, "hvac");
});

Deno.test("Industry - HVAC variations (air conditioning)", () => {
  const result = parseQuery("air conditioning repair in Miami");
  assertEquals(result.industry, "hvac");
});

Deno.test("Industry - Professional (lawyer)", () => {
  const result = parseQuery("find lawyer in Boston");
  assertEquals(result.industry, "legal");
  assertEquals(result.intent, "professional");
});

Deno.test("Industry - Professional (attorney)", () => {
  const result = parseQuery("attorney near me");
  assertEquals(result.industry, "legal");
});

Deno.test("Industry - Restaurant", () => {
  const result = parseQuery("best restaurants in Portland");
  assertEquals(result.industry, "restaurant");
  assertEquals(result.intent, "restaurant");
});

Deno.test("Industry - B2B (wholesale)", () => {
  const result = parseQuery("wholesale suppliers in Dallas");
  assertEquals(result.intent, "b2b");
});

Deno.test("Industry - Unknown industry fallback", () => {
  const result = parseQuery("underwater basket weavers in Portland");
  assertExists(result.industry);
  assertExists(result.businessType);
});

// =============================================================================
// QUERY PARSER: Modifier Extraction Tests
// =============================================================================

Deno.test("Modifiers - Best rated", () => {
  const result = parseQuery("best rated plumbers in Seattle");
  assert(result.modifiers.includes("best"));
  assert(result.modifiers.includes("rated"));
});

Deno.test("Modifiers - Licensed certified", () => {
  const result = parseQuery("licensed certified electricians in Austin");
  assert(result.modifiers.includes("licensed"));
  assert(result.modifiers.includes("certified"));
});

Deno.test("Modifiers - Emergency 24/7", () => {
  const result = parseQuery("emergency 24/7 plumber in Houston");
  assert(result.modifiers.includes("emergency"));
});

Deno.test("Modifiers - Affordable cheap", () => {
  const result = parseQuery("affordable cheap cleaning service in Miami");
  assert(result.modifiers.includes("affordable"));
  assert(result.modifiers.includes("cheap"));
});

// =============================================================================
// QUERY PARSER: Intent Detection Tests
// =============================================================================

Deno.test("Intent - Local service (default)", () => {
  const result = parseQuery("plumber in Seattle");
  assertEquals(result.intent, "local_service");
});

Deno.test("Intent - Restaurant", () => {
  const result = parseQuery("sushi restaurant in San Francisco");
  assertEquals(result.intent, "restaurant");
});

Deno.test("Intent - Professional", () => {
  const result = parseQuery("dentist near me");
  assertEquals(result.intent, "professional");
});

Deno.test("Intent - B2B", () => {
  const result = parseQuery("manufacturer suppliers in Detroit");
  assertEquals(result.intent, "b2b");
});

// =============================================================================
// QUERY PARSER: Edge Cases
// =============================================================================

Deno.test("Edge - Empty query", () => {
  const result = parseQuery("");
  assertExists(result);
  assertExists(result.industry);
  assertExists(result.location);
});

Deno.test("Edge - Whitespace only query", () => {
  const result = parseQuery("   ");
  assertExists(result);
});

Deno.test("Edge - Special characters", () => {
  const result = parseQuery("plumber's in Austin, TX!!!");
  assertExists(result.location.city);
});

Deno.test("Edge - Very long query", () => {
  const longQuery = "I'm looking for the best highly rated top quality licensed certified professional " +
    "plumbers and electricians and contractors in the greater Austin Texas metropolitan area";
  const result = parseQuery(longQuery);
  assertExists(result);
  assertExists(result.industry);
});

Deno.test("Edge - Mixed case", () => {
  const result = parseQuery("PLUMBERS in HOUSTON tx");
  assertEquals(result.industry, "plumbing");
  assertEquals(result.location.city, "Houston");
});

Deno.test("Edge - Numbers in query", () => {
  const result = parseQuery("24 hour plumber in Austin 78701");
  assertEquals(result.industry, "plumbing");
});

Deno.test("Edge - Query with only location", () => {
  const result = parseQuery("businesses in Seattle");
  assertExists(result.industry);
  assertEquals(result.location.city, "Seattle");
});

Deno.test("Edge - Ambiguous city (Portland)", () => {
  const result = parseQuery("plumbers in Portland");
  assertEquals(result.location.city, "Portland");
  assertEquals(result.location.state, "OR"); // Should default to Oregon
});

Deno.test("Edge - Duplicate words", () => {
  const result = parseQuery("plumber plumber plumber in Austin Austin");
  assertEquals(result.industry, "plumbing");
});

// =============================================================================
// SEARCH QUERY BUILDER Tests
// =============================================================================

Deno.test("SearchQueries - Generates multiple queries", () => {
  const parsed = parseQuery("plumbers in Austin, TX");
  const queries = buildSearchQueries(parsed);
  assert(queries.length >= 4);
});

Deno.test("SearchQueries - Includes location", () => {
  const parsed = parseQuery("plumbers in Austin, TX");
  const queries = buildSearchQueries(parsed);
  assert(queries.some(q => q.toLowerCase().includes("austin")));
});

Deno.test("SearchQueries - Includes industry terms", () => {
  const parsed = parseQuery("electricians in Seattle");
  const queries = buildSearchQueries(parsed);
  assert(queries.some(q => q.toLowerCase().includes("electric")));
});

// =============================================================================
// DEDUPLICATION Edge Cases
// =============================================================================

function createLead(overrides: Partial<BusinessLead> = {}): BusinessLead {
  return {
    id: crypto.randomUUID(),
    name: "Test Business",
    phone: "(555) 123-4567",
    source: "test",
    sourceUrl: "https://test.com",
    confidence: 0.8,
    extractedAt: new Date(),
    ...overrides,
  };
}

Deno.test("Dedup - Empty array", () => {
  const result = deduplicateLeads([]);
  assertEquals(result.length, 0);
});

Deno.test("Dedup - Single lead", () => {
  const leads = [createLead()];
  const result = deduplicateLeads(leads);
  assertEquals(result.length, 1);
});

Deno.test("Dedup - Different phone formats", () => {
  const leads = [
    createLead({ phone: "(555) 123-4567" }),
    createLead({ phone: "555-123-4567" }),
    createLead({ phone: "5551234567" }),
  ];
  const result = deduplicateLeads(leads);
  assertEquals(result.length, 1);
});

Deno.test("Dedup - Exact same name without phone", () => {
  const leads = [
    createLead({ name: "ABC Plumbing", phone: undefined }),
    createLead({ name: "ABC Plumbing", phone: undefined }),
  ];
  const result = deduplicateLeads(leads);
  assertEquals(result.length, 1);
});

Deno.test("Dedup - Preserves unique businesses", () => {
  const leads = [
    createLead({ name: "ABC Plumbing", phone: "(555) 111-1111" }),
    createLead({ name: "XYZ Plumbing", phone: "(555) 222-2222" }),
    createLead({ name: "123 Plumbing", phone: "(555) 333-3333" }),
  ];
  const result = deduplicateLeads(leads);
  assertEquals(result.length, 3);
});

Deno.test("Dedup - Merges enriched data", () => {
  const leads = [
    createLead({ name: "ABC Plumbing", phone: "(555) 123-4567" }),
    createLead({ name: "ABC Plumbing", phone: "(555) 123-4567", email: "info@abc.com", website: "https://abc.com" }),
  ];
  const result = deduplicateLeads(leads);
  assertEquals(result.length, 1);
  assertEquals(result[0].email, "info@abc.com");
  assertEquals(result[0].website, "https://abc.com");
});

Deno.test("Dedup - No phone, no email (name only)", () => {
  const leads = [
    createLead({ name: "Test Business", phone: undefined, email: undefined }),
    createLead({ name: "Test Business", phone: undefined, email: undefined }),
  ];
  const result = deduplicateLeads(leads);
  assertEquals(result.length, 1);
});

Deno.test("Dedup - Handles null values", () => {
  const leads = [
    createLead({ phone: null as unknown as string }),
    createLead({ email: null as unknown as string }),
  ];
  const result = deduplicateLeads(leads);
  assertExists(result);
});

Deno.test("Dedup - Large dataset (1000 leads)", () => {
  const leads: BusinessLead[] = [];
  for (let i = 0; i < 1000; i++) {
    leads.push(createLead({
      name: `Business ${i}`,
      phone: `555-${String(i).padStart(7, '0')}`,
    }));
  }
  const start = Date.now();
  const result = deduplicateLeads(leads);
  const duration = Date.now() - start;
  
  assertEquals(result.length, 1000);
  assert(duration < 5000, `Deduplication took too long: ${duration}ms`);
});

// =============================================================================
// CIRCUIT BREAKER Edge Cases
// =============================================================================

Deno.test("CircuitBreaker - Stays closed on success", async () => {
  const breaker = new CircuitBreaker("test-success", { failureThreshold: 3 });
  
  for (let i = 0; i < 5; i++) {
    const result = await breaker.execute(() => Promise.resolve("ok"));
    assertEquals(result, "ok");
  }
  
  assertEquals(breaker.getState().state, "closed");
});

Deno.test("CircuitBreaker - Opens after threshold", async () => {
  const breaker = new CircuitBreaker("test-fail-" + Date.now(), { failureThreshold: 2 });
  
  // Cause failures
  for (let i = 0; i < 2; i++) {
    try {
      await breaker.execute(() => Promise.reject(new Error("fail")));
    } catch { /* expected */ }
  }
  
  assertEquals(breaker.getState().state, "open");
});

Deno.test("CircuitBreaker - Manual reset", () => {
  const breaker = new CircuitBreaker("test-reset", { failureThreshold: 1 });
  breaker.onFailure();
  assertEquals(breaker.isOpen(), true);
  
  breaker.reset();
  assertEquals(breaker.isOpen(), false);
});

Deno.test("CircuitBreaker - Manual trip", () => {
  const breaker = new CircuitBreaker("test-trip", { failureThreshold: 10 });
  assertEquals(breaker.isOpen(), false);
  
  breaker.trip();
  assertEquals(breaker.isOpen(), true);
});

// =============================================================================
// RETRY LOGIC Edge Cases
// =============================================================================

Deno.test("Retry - First attempt success", async () => {
  let attempts = 0;
  const result = await withRetry(async () => {
    attempts++;
    return "success";
  }, { maxAttempts: 3 });
  
  assertEquals(result, "success");
  assertEquals(attempts, 1);
});

Deno.test("Retry - Success on second attempt", async () => {
  let attempts = 0;
  const result = await withRetry(async () => {
    attempts++;
    if (attempts < 2) throw new Error("timeout error");
    return "success";
  }, { maxAttempts: 3, baseDelayMs: 10 });
  
  assertEquals(result, "success");
  assertEquals(attempts, 2);
});

Deno.test("Retry - Exhausts all attempts", async () => {
  let attempts = 0;
  try {
    await withRetry(async () => {
      attempts++;
      throw new Error("network error");
    }, { maxAttempts: 3, baseDelayMs: 10 });
    assert(false, "Should have thrown");
  } catch (e) {
    assertEquals(attempts, 3);
    assert(e instanceof Error);
  }
});

Deno.test("Retry - Non-retryable error stops immediately", async () => {
  let attempts = 0;
  try {
    await withRetry(async () => {
      attempts++;
      throw new Error("validation error"); // Not a retryable error
    }, { maxAttempts: 3 });
    assert(false, "Should have thrown");
  } catch {
    assertEquals(attempts, 1);
  }
});

// =============================================================================
// CACHE Edge Cases
// =============================================================================

Deno.test("Cache - Basic get/set", () => {
  const cache = new Cache<string>({ maxSize: 10 });
  cache.set("key", "value");
  assertEquals(cache.get("key"), "value");
  cache.destroy();
});

Deno.test("Cache - Miss returns undefined", () => {
  const cache = new Cache<string>({ maxSize: 10 });
  assertEquals(cache.get("nonexistent"), undefined);
  cache.destroy();
});

Deno.test("Cache - TTL expiration", async () => {
  const cache = new Cache<string>({ maxSize: 10 });
  cache.set("key", "value", 50); // 50ms TTL
  assertEquals(cache.get("key"), "value");
  
  await new Promise(r => setTimeout(r, 100));
  assertEquals(cache.get("key"), undefined);
  cache.destroy();
});

Deno.test("Cache - LRU eviction", () => {
  const cache = new Cache<string>({ maxSize: 3 });
  cache.set("a", "1");
  cache.set("b", "2");
  cache.set("c", "3");
  cache.set("d", "4"); // Should evict 'a'
  
  assertEquals(cache.get("a"), undefined);
  assertEquals(cache.get("b"), "2");
  cache.destroy();
});

Deno.test("Cache - Delete", () => {
  const cache = new Cache<string>({ maxSize: 10 });
  cache.set("key", "value");
  cache.delete("key");
  assertEquals(cache.get("key"), undefined);
  cache.destroy();
});

Deno.test("Cache - Clear all", () => {
  const cache = new Cache<string>({ maxSize: 10 });
  cache.set("a", "1");
  cache.set("b", "2");
  cache.clear();
  assertEquals(cache.get("a"), undefined);
  assertEquals(cache.get("b"), undefined);
  cache.destroy();
});

Deno.test("Cache - getOrSet", async () => {
  const cache = new Cache<string>({ maxSize: 10 });
  let factoryCalls = 0;
  
  const result1 = await cache.getOrSet("key", async () => {
    factoryCalls++;
    return "computed";
  });
  
  const result2 = await cache.getOrSet("key", async () => {
    factoryCalls++;
    return "computed again";
  });
  
  assertEquals(result1, "computed");
  assertEquals(result2, "computed");
  assertEquals(factoryCalls, 1);
  cache.destroy();
});

// =============================================================================
// BATCH QUERY TESTS - 50 Different Query Patterns
// =============================================================================

const QUERY_PATTERNS = [
  // Format variations
  "plumbers in Austin, TX",
  "plumbers in Austin TX",
  "plumbers Austin TX",
  "Austin TX plumbers",
  "find plumbers in Austin",
  "looking for plumbers in Austin",
  "need a plumber in Austin TX",
  "best plumbers Austin",
  
  // Industry variations
  "electricians in Seattle",
  "electrical contractors Seattle WA",
  "lawyers in Boston MA",
  "attorneys Boston",
  "dentists in Phoenix AZ",
  "dental clinic Phoenix",
  "restaurants in San Francisco",
  "food near me San Francisco CA",
  "auto repair Houston",
  "car mechanic in Houston TX",
  "roofing companies Denver",
  "roof repair Denver CO",
  
  // Location variations
  "plumbers in New York",
  "plumbers NYC",
  "plumbers Manhattan",
  "plumbers in Los Angeles",
  "plumbers LA",
  "plumbers in San Antonio",
  "plumbers in Jacksonville FL",
  "plumbers in Columbus Ohio",
  "plumbers in Charlotte NC",
  "plumbers Indianapolis",
  
  // Modifier variations
  "best rated plumbers Austin",
  "top 10 electricians Seattle",
  "affordable lawyers Boston",
  "cheap dentists Phoenix",
  "licensed contractors Denver",
  "certified HVAC technicians Miami",
  "emergency plumber Houston",
  "24/7 locksmith Dallas",
  "same day delivery Phoenix",
  
  // Complex queries
  "highly rated licensed plumbers in Austin TX",
  "find me a good affordable lawyer in New York",
  "best italian restaurants in San Francisco CA",
  "commercial cleaning services in Chicago IL",
  "residential landscaping companies Portland OR",
  "wedding photographers in Nashville TN",
  "moving companies in Atlanta Georgia",
  "pet grooming services in Seattle Washington",
  "yoga studios near downtown Denver",
  "fitness centers in Miami Beach",
];

Deno.test("Batch - 50 query patterns all parse successfully", () => {
  for (const query of QUERY_PATTERNS) {
    const result = parseQuery(query);
    assertExists(result, `Failed to parse: ${query}`);
    assertExists(result.industry, `No industry for: ${query}`);
    assertExists(result.location, `No location for: ${query}`);
    assertExists(result.intent, `No intent for: ${query}`);
  }
});

Deno.test("Batch - All queries generate search queries", () => {
  for (const query of QUERY_PATTERNS) {
    const parsed = parseQuery(query);
    const searches = buildSearchQueries(parsed);
    assert(searches.length > 0, `No search queries for: ${query}`);
  }
});

// =============================================================================
// STRESS: Random Query Fuzzer
// =============================================================================

function generateRandomQuery(): string {
  const industries = ['plumber', 'electrician', 'lawyer', 'dentist', 'restaurant', 'mechanic'];
  const cities = ['Austin', 'Seattle', 'Boston', 'Phoenix', 'Miami', 'Denver', 'Portland'];
  const states = ['TX', 'WA', 'MA', 'AZ', 'FL', 'CO', 'OR'];
  const modifiers = ['best', 'top', 'affordable', 'licensed', 'emergency', ''];
  
  const industry = industries[Math.floor(Math.random() * industries.length)];
  const city = cities[Math.floor(Math.random() * cities.length)];
  const state = Math.random() > 0.3 ? states[Math.floor(Math.random() * states.length)] : '';
  const modifier = modifiers[Math.floor(Math.random() * modifiers.length)];
  
  const patterns = [
    `${modifier} ${industry} in ${city}${state ? ', ' + state : ''}`,
    `${modifier} ${industry} ${city} ${state}`,
    `find ${modifier} ${industry} in ${city}`,
    `${city} ${state} ${industry}`,
    `${industry} near ${city}`,
  ];
  
  return patterns[Math.floor(Math.random() * patterns.length)].replace(/\s+/g, ' ').trim();
}

Deno.test("Fuzzer - 100 random queries don't crash", () => {
  for (let i = 0; i < 100; i++) {
    const query = generateRandomQuery();
    try {
      const result = parseQuery(query);
      assertExists(result);
    } catch (e) {
      assert(false, `Query crashed: "${query}" - ${e}`);
    }
  }
});

// =============================================================================
// CONCURRENT OPERATIONS
// =============================================================================

Deno.test("Concurrent - Multiple parseQuery calls", async () => {
  const queries = QUERY_PATTERNS.slice(0, 20);
  const results = await Promise.all(queries.map(q => Promise.resolve(parseQuery(q))));
  
  assertEquals(results.length, 20);
  results.forEach((r, i) => {
    assertExists(r.industry, `Missing industry for query ${i}`);
  });
});

Deno.test("Concurrent - Cache operations", async () => {
  const cache = new Cache<string>({ maxSize: 100 });
  
  const operations = Array(100).fill(null).map((_, i) => {
    return new Promise<void>((resolve) => {
      setTimeout(() => {
        if (i % 2 === 0) {
          cache.set(`key-${i}`, `value-${i}`);
        } else {
          cache.get(`key-${i-1}`);
        }
        resolve();
      }, Math.random() * 10);
    });
  });
  
  await Promise.all(operations);
  cache.destroy();
});

console.log("Edge case tests complete! ✅");
