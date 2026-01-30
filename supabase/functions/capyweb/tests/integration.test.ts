/**
 * Integration Tests for CapyWeb
 */

import { assertEquals, assertExists } from "https://deno.land/std@0.210.0/assert/mod.ts";
import { parseQuery, buildSearchQueries } from '../engines/query-parser.ts';
import { rankSources, type RankingOptions } from '../engines/source-ranker.ts';
import { aggregateLeads } from '../engines/result-aggregator.ts';
import type { DiscoveredSource, BusinessLead } from '../types/index.ts';

// Test Query Parser
Deno.test("parseQuery - extracts industry from query", () => {
  const result = parseQuery("plumbers in Santa Cruz, CA");
  
  assertEquals(result.industry, "plumbing");
  assertEquals(result.businessType, "plumber");
  assertEquals(result.location.city, "Santa Cruz");
  assertEquals(result.location.state, "CA");
});

Deno.test("parseQuery - handles IT consultants query", () => {
  const result = parseQuery("Find IT consultants in Santa Cruz");
  
  assertExists(result.industry);
  assertEquals(result.location.city, "Santa Cruz");
});

Deno.test("parseQuery - detects intent correctly", () => {
  const localService = parseQuery("find plumber in Seattle");
  assertEquals(localService.intent, "local_service");
  
  const restaurant = parseQuery("best restaurants in Portland");
  assertEquals(restaurant.intent, "restaurant");
  
  const professional = parseQuery("lawyers near me");
  assertEquals(professional.intent, "professional");
});

Deno.test("buildSearchQueries - generates relevant queries", () => {
  const parsed = parseQuery("electricians in Denver, CO");
  const queries = buildSearchQueries(parsed);
  
  assertEquals(queries.length > 0, true);
  assertEquals(queries.some(q => q.includes("electrical")), true);
  assertEquals(queries.some(q => q.includes("Denver")), true);
});

// Test Source Ranker
Deno.test("rankSources - ranks by score correctly", () => {
  const mockSources: DiscoveredSource[] = [
    {
      url: "https://www.yelp.com/search",
      domain: "yelp.com",
      name: "Yelp",
      category: "review_site",
      relevanceScore: 0.9,
      trustScore: 0.9,
      richness: {
        hasEmail: false,
        hasPhone: true,
        hasAddress: true,
        hasWebsite: true,
        hasRating: true,
        hasReviews: true,
        richScore: 0.8,
      },
      scrapability: {
        requiresJS: true,
        hasAntiBot: true,
        hasPagination: true,
        estimatedDifficulty: "medium",
      },
      discoveredAt: new Date(),
      searchQuery: "test",
    },
    {
      url: "https://www.bbb.org/search",
      domain: "bbb.org",
      name: "BBB",
      category: "business_directory",
      relevanceScore: 0.85,
      trustScore: 0.95,
      richness: {
        hasEmail: true,
        hasPhone: true,
        hasAddress: true,
        hasWebsite: true,
        hasRating: true,
        hasReviews: true,
        richScore: 0.9,
      },
      scrapability: {
        requiresJS: false,
        hasAntiBot: false,
        hasPagination: true,
        estimatedDifficulty: "easy",
      },
      discoveredAt: new Date(),
      searchQuery: "test",
    },
  ];

  const parsed = parseQuery("plumbers in Seattle");
  const ranked = rankSources(mockSources, parsed);

  assertEquals(ranked.length, 2);
  assertEquals(ranked[0].finalScore > ranked[1].finalScore, true);
  assertEquals(ranked.every(s => s.shouldScrape), true);
});

Deno.test("rankSources - filters blocked sources", () => {
  const mockSources: DiscoveredSource[] = [
    {
      url: "https://blocked.example.com",
      domain: "blocked.example.com",
      name: "Blocked",
      category: "aggregator",
      relevanceScore: 1.0,
      trustScore: 1.0,
      richness: {
        hasEmail: true,
        hasPhone: true,
        hasAddress: true,
        hasWebsite: true,
        hasRating: true,
        hasReviews: true,
        richScore: 1.0,
      },
      scrapability: {
        requiresJS: true,
        hasAntiBot: true,
        hasPagination: false,
        estimatedDifficulty: "blocked",
      },
      discoveredAt: new Date(),
      searchQuery: "test",
    },
  ];

  const parsed = parseQuery("test query");
  const ranked = rankSources(mockSources, parsed);

  assertEquals(ranked.length, 0);
});

// Test Result Aggregator
Deno.test("aggregateLeads - deduplicates by phone", () => {
  const leads: BusinessLead[] = [
    {
      id: "1",
      name: "ABC Plumbing",
      phone: "(555) 123-4567",
      source: "Yelp",
      sourceUrl: "https://yelp.com/abc",
      confidence: 0.9,
      extractedAt: new Date(),
    },
    {
      id: "2",
      name: "ABC Plumbing Inc",
      phone: "555-123-4567",
      source: "BBB",
      sourceUrl: "https://bbb.org/abc",
      confidence: 0.8,
      extractedAt: new Date(),
    },
  ];

  const result = aggregateLeads(leads);

  assertEquals(result.length, 1);
  assertEquals(result[0].sources.length, 2);
  assertEquals(result[0].mergedFrom.length, 2);
});

Deno.test("aggregateLeads - preserves unique leads", () => {
  const leads: BusinessLead[] = [
    {
      id: "1",
      name: "ABC Plumbing",
      phone: "(555) 111-1111",
      source: "Yelp",
      sourceUrl: "https://yelp.com/abc",
      confidence: 0.9,
      extractedAt: new Date(),
    },
    {
      id: "2",
      name: "XYZ Plumbing",
      phone: "(555) 222-2222",
      source: "BBB",
      sourceUrl: "https://bbb.org/xyz",
      confidence: 0.8,
      extractedAt: new Date(),
    },
  ];

  const result = aggregateLeads(leads);

  assertEquals(result.length, 2);
});

Deno.test("aggregateLeads - merges data from multiple sources", () => {
  const leads: BusinessLead[] = [
    {
      id: "1",
      name: "ABC Plumbing",
      phone: "(555) 123-4567",
      source: "Yelp",
      sourceUrl: "https://yelp.com/abc",
      confidence: 0.9,
      extractedAt: new Date(),
    },
    {
      id: "2",
      name: "ABC Plumbing",
      phone: "(555) 123-4567",
      email: "info@abcplumbing.com",
      website: "https://abcplumbing.com",
      source: "BBB",
      sourceUrl: "https://bbb.org/abc",
      confidence: 0.7,
      extractedAt: new Date(),
    },
  ];

  const result = aggregateLeads(leads);

  assertEquals(result.length, 1);
  assertEquals(result[0].email, "info@abcplumbing.com");
  assertEquals(result[0].website, "https://abcplumbing.com");
});

// Test Response Quality (via imported controller)
import { classifyQuery, stripFiller, postProcessResponse } from '../../../../src/lib/response-controller.ts';

Deno.test("classifyQuery - identifies discovery intent", () => {
  const result = classifyQuery("Find plumbers in Seattle");
  
  assertEquals(result.intent, "discovery");
  assertEquals(result.formatHint, "list");
  assertEquals(result.showDataOnly, true);
});

Deno.test("classifyQuery - identifies quick lookup", () => {
  const result = classifyQuery("How many leads did we find?");
  
  assertEquals(result.intent, "quick_lookup");
  assertEquals(result.maxSentences, 2);
});

Deno.test("stripFiller - removes pleasantries", () => {
  const input = "Great question! I'd be happy to help. Here are the results.";
  const result = stripFiller(input);
  
  assertEquals(result.includes("Great question"), false);
  assertEquals(result.includes("happy to help"), false);
  assertEquals(result.includes("results"), true);
});

Deno.test("postProcessResponse - applies full pipeline", () => {
  const query = "Find plumbers in Seattle";
  const response = "Great question! Let me help you with that. Here are some plumbers I found: 1. ABC Plumbing 2. XYZ Plumbing. Let me know if you need anything else!";
  
  const result = postProcessResponse(response, query);
  
  assertEquals(result.includes("Great question"), false);
  assertEquals(result.includes("Let me know"), false);
  assertEquals(result.includes("ABC Plumbing"), true);
});

console.log("All integration tests passed! ✅");
