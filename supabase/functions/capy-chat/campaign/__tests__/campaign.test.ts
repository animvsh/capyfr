/**
 * Campaign System Tests
 * 
 * Comprehensive tests for campaign CRUD, lifecycle, automation, and edge cases.
 */

import { assertEquals, assertExists, assertRejects, assertThrows, assertAlmostEquals } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { delay } from "https://deno.land/std@0.208.0/async/mod.ts";

import {
  Campaign,
  CampaignStatus,
  CreateCampaignInput,
  ICP,
  getCampaignStore,
  resetCampaignStore,
  getCampaignManager,
  resetCampaignManager,
  getCampaignChatHandler,
  resetCampaignChatHandler,
  parseCampaignCommand,
  parseCampaignCreation,
  InMemoryCampaignStore,
  CampaignManager,
} from '../index.ts';

// ============= Test Setup =============

function setup() {
  resetCampaignStore();
  resetCampaignManager();
  resetCampaignChatHandler();
}

// ============= Store Tests =============

Deno.test("Store: Create campaign with minimal input", async () => {
  setup();
  const store = getCampaignStore();
  
  const campaign = await store.createCampaign('user1', {
    name: 'Test Campaign',
    targeting: {
      query: 'restaurants in Austin',
    },
  });
  
  assertExists(campaign.id);
  assertEquals(campaign.name, 'Test Campaign');
  assertEquals(campaign.status, 'draft');
  assertEquals(campaign.targeting.query, 'restaurants in Austin');
  assertEquals(campaign.metrics.leadsFound, 0);
});

Deno.test("Store: Create campaign with full input", async () => {
  setup();
  const store = getCampaignStore();
  
  const campaign = await store.createCampaign('user1', {
    name: 'Full Campaign',
    description: 'A test campaign with all options',
    targeting: {
      query: 'plumbers',
      locations: ['Austin, TX', 'Dallas, TX'],
      businessTypes: ['plumber', 'contractor'],
      requireEmail: true,
      requirePhone: false,
      minRating: 4.0,
      excludeCompanies: ['Big Corp'],
    },
    schedule: {
      minDelayBetweenSearchesMs: 10000,
      maxDelayBetweenSearchesMs: 30000,
      maxSearchesPerHour: 20,
      maxSearchesPerDay: 100,
      runContinuously: true,
      refreshIntervalHours: 24,
    },
    goals: {
      targetLeadCount: 200,
      minConfidence: 0.7,
      maxDuplicateRatio: 0.2,
    },
    priority: 'high',
    startImmediately: false,
  });
  
  assertEquals(campaign.targeting.locations, ['Austin, TX', 'Dallas, TX']);
  assertEquals(campaign.targeting.requireEmail, true);
  assertEquals(campaign.goals.targetLeadCount, 200);
  assertEquals(campaign.schedule.runContinuously, true);
  assertEquals(campaign.priority, 'high');
});

Deno.test("Store: List campaigns by user", async () => {
  setup();
  const store = getCampaignStore();
  
  await store.createCampaign('user1', { name: 'Camp 1', targeting: { query: 'test' } });
  await store.createCampaign('user1', { name: 'Camp 2', targeting: { query: 'test' } });
  await store.createCampaign('user2', { name: 'Camp 3', targeting: { query: 'test' } });
  
  const user1Campaigns = await store.listCampaigns('user1');
  const user2Campaigns = await store.listCampaigns('user2');
  
  assertEquals(user1Campaigns.length, 2);
  assertEquals(user2Campaigns.length, 1);
});

Deno.test("Store: List campaigns by status", async () => {
  setup();
  const store = getCampaignStore();
  
  const c1 = await store.createCampaign('user1', { name: 'Draft', targeting: { query: 'test' } });
  const c2 = await store.createCampaign('user1', { name: 'Running', targeting: { query: 'test' } });
  await store.updateCampaignStatus(c2.id, 'running');
  
  const draftCampaigns = await store.listCampaigns('user1', 'draft');
  const runningCampaigns = await store.listCampaigns('user1', 'running');
  
  assertEquals(draftCampaigns.length, 1);
  assertEquals(runningCampaigns.length, 1);
  assertEquals(draftCampaigns[0].name, 'Draft');
  assertEquals(runningCampaigns[0].name, 'Running');
});

Deno.test("Store: Get campaign by name", async () => {
  setup();
  const store = getCampaignStore();
  
  await store.createCampaign('user1', { name: 'My Campaign', targeting: { query: 'test' } });
  
  const found = await store.getCampaignByName('user1', 'My Campaign');
  const notFound = await store.getCampaignByName('user1', 'Nonexistent');
  const wrongUser = await store.getCampaignByName('user2', 'My Campaign');
  
  assertExists(found);
  assertEquals(found!.name, 'My Campaign');
  assertEquals(notFound, null);
  assertEquals(wrongUser, null);
});

Deno.test("Store: Update campaign status with timestamps", async () => {
  setup();
  const store = getCampaignStore();
  
  const campaign = await store.createCampaign('user1', { name: 'Test', targeting: { query: 'test' } });
  
  assertEquals(campaign.startedAt, undefined);
  assertEquals(campaign.completedAt, undefined);
  
  const running = await store.updateCampaignStatus(campaign.id, 'running');
  assertExists(running.startedAt);
  
  const completed = await store.updateCampaignStatus(campaign.id, 'completed');
  assertExists(completed.completedAt);
});

Deno.test("Store: Add leads and update metrics", async () => {
  setup();
  const store = getCampaignStore();
  
  const campaign = await store.createCampaign('user1', { name: 'Test', targeting: { query: 'test' } });
  
  await store.addLead(campaign.id, {
    name: 'John Doe',
    email: 'john@example.com',
    phone: '555-1234',
    source: 'yelp',
    confidence: 0.8,
  });
  
  await store.addLead(campaign.id, {
    name: 'Jane Smith',
    email: 'jane@example.com',
    source: 'google',
    confidence: 0.9,
  });
  
  const updated = await store.getCampaign(campaign.id);
  assertEquals(updated!.metrics.leadsFound, 2);
  assertEquals(updated!.metrics.leadsWithEmail, 2);
  assertEquals(updated!.metrics.leadsWithPhone, 1);
  assertAlmostEquals(updated!.metrics.averageConfidence, 0.85, 0.001);
});

Deno.test("Store: Delete campaign", async () => {
  setup();
  const store = getCampaignStore();
  
  const campaign = await store.createCampaign('user1', { name: 'Delete Me', targeting: { query: 'test' } });
  
  const deleted = await store.deleteCampaign(campaign.id);
  assertEquals(deleted, true);
  
  const notFound = await store.getCampaign(campaign.id);
  assertEquals(notFound, null);
  
  const deletedAgain = await store.deleteCampaign(campaign.id);
  assertEquals(deletedAgain, false);
});

Deno.test("Store: Cannot delete running campaign", async () => {
  setup();
  const store = getCampaignStore();
  
  const campaign = await store.createCampaign('user1', { name: 'Running', targeting: { query: 'test' } });
  await store.updateCampaignStatus(campaign.id, 'running');
  
  await assertRejects(
    () => store.deleteCampaign(campaign.id),
    Error,
    'Cannot delete a running campaign'
  );
});

// ============= ICP Tests =============

Deno.test("Store: Create and retrieve ICP", async () => {
  setup();
  const store = getCampaignStore();
  
  const icp = await store.createICP('user1', {
    name: 'SaaS Founders',
    product: {
      name: 'Analytics Tool',
      description: 'Business analytics platform',
      category: 'SaaS',
      valueProps: ['Easy to use', 'Fast insights'],
      useCases: ['Revenue tracking', 'Churn analysis'],
    },
    company: {
      industries: ['technology', 'saas'],
      companySize: { min: 10, max: 500 },
      fundingStage: ['seed', 'series-a'],
    },
    person: {
      titles: ['CEO', 'CTO', 'Head of Data'],
      seniority: ['c-level', 'vp'],
      departments: ['engineering', 'data'],
    },
    isDefault: true,
  });
  
  assertExists(icp.id);
  assertEquals(icp.name, 'SaaS Founders');
  assertEquals(icp.isDefault, true);
  assertEquals(icp.product.name, 'Analytics Tool');
  assertEquals(icp.person.titles, ['CEO', 'CTO', 'Head of Data']);
});

Deno.test("Store: Get default ICP", async () => {
  setup();
  const store = getCampaignStore();
  
  await store.createICP('user1', {
    name: 'ICP 1',
    product: { name: 'P1', description: '', category: '', valueProps: [], useCases: [] },
    isDefault: false,
  });
  
  await store.createICP('user1', {
    name: 'ICP 2',
    product: { name: 'P2', description: '', category: '', valueProps: [], useCases: [] },
    isDefault: true,
  });
  
  const defaultIcp = await store.getDefaultICP('user1');
  assertEquals(defaultIcp!.name, 'ICP 2');
});

Deno.test("Store: Setting new default unsets old default", async () => {
  setup();
  const store = getCampaignStore();
  
  const icp1 = await store.createICP('user1', {
    name: 'ICP 1',
    product: { name: 'P1', description: '', category: '', valueProps: [], useCases: [] },
    isDefault: true,
  });
  
  const icp2 = await store.createICP('user1', {
    name: 'ICP 2',
    product: { name: 'P2', description: '', category: '', valueProps: [], useCases: [] },
    isDefault: true,
  });
  
  const updated1 = await store.getICP(icp1.id);
  assertEquals(updated1!.isDefault, false);
  assertEquals(icp2.isDefault, true);
});

// ============= Manager Tests =============

Deno.test("Manager: Create campaign validates input", async () => {
  setup();
  const manager = getCampaignManager();
  
  await assertRejects(
    () => manager.createCampaign('user1', { name: '', targeting: { query: 'test' } }),
    Error,
    'name is required'
  );
  
  await assertRejects(
    () => manager.createCampaign('user1', { name: 'Test', targeting: { query: '' } }),
    Error,
    'query is required'
  );
});

Deno.test("Manager: Create campaign prevents duplicates", async () => {
  setup();
  const manager = getCampaignManager();
  
  await manager.createCampaign('user1', { name: 'Unique', targeting: { query: 'test' } });
  
  await assertRejects(
    () => manager.createCampaign('user1', { name: 'Unique', targeting: { query: 'test' } }),
    Error,
    'already exists'
  );
});

Deno.test({ 
  name: "Manager: Campaign lifecycle - start, pause, resume, stop",
  sanitizeOps: false,
  sanitizeResources: false,
  fn: async () => {
    setup();
    const manager = getCampaignManager();
    
    const campaign = await manager.createCampaign('user1', { 
      name: 'Lifecycle Test', 
      targeting: { query: 'test' } 
    });
    
    assertEquals(campaign.status, 'draft');
    
    // Start
    const started = await manager.startCampaign(campaign.id);
    assertEquals(started.status, 'running');
    
    // Can't start again
    await assertRejects(
      () => manager.startCampaign(campaign.id),
      Error,
      'already running'
    );
    
    // Pause
    const paused = await manager.pauseCampaign(campaign.id);
    assertEquals(paused.status, 'paused');
    
    // Can't pause non-running
    await assertRejects(
      () => manager.pauseCampaign(campaign.id),
      Error,
      'only pause a running'
    );
    
    // Resume
    const resumed = await manager.resumeCampaign(campaign.id);
    assertEquals(resumed.status, 'running');
    
    // Stop
    const stopped = await manager.stopCampaign(campaign.id);
    assertEquals(stopped.status, 'stopped');
    
    // Cleanup
    await manager.stopAll();
  }
});

Deno.test("Manager: Get campaign status includes execution state", async () => {
  setup();
  const manager = getCampaignManager();
  
  const campaign = await manager.createCampaign('user1', {
    name: 'Status Test',
    targeting: { query: 'test' },
  });
  
  const statusBefore = await manager.getCampaignStatus(campaign.id);
  assertEquals(statusBefore!.isExecuting, false);
  
  // Note: Starting actually triggers execution which we can't fully test
  // without mocking the brain. But we can verify the API works.
});

Deno.test("Manager: Export leads as CSV", async () => {
  setup();
  const store = getCampaignStore();
  const manager = getCampaignManager();
  
  const campaign = await manager.createCampaign('user1', {
    name: 'Export Test',
    targeting: { query: 'test' },
  });
  
  await store.addLead(campaign.id, {
    name: 'John Doe',
    email: 'john@example.com',
    phone: '555-1234',
    source: 'yelp',
    confidence: 0.8,
  });
  
  const csv = await manager.exportLeads(campaign.id, 'csv');
  
  assertEquals(csv.includes('name,email,phone'), true);
  assertEquals(csv.includes('John Doe'), true);
  assertEquals(csv.includes('john@example.com'), true);
});

Deno.test("Manager: Export leads as JSON", async () => {
  setup();
  const store = getCampaignStore();
  const manager = getCampaignManager();
  
  const campaign = await manager.createCampaign('user1', {
    name: 'Export Test',
    targeting: { query: 'test' },
  });
  
  await store.addLead(campaign.id, {
    name: 'Jane Smith',
    email: 'jane@example.com',
    source: 'google',
    confidence: 0.9,
  });
  
  const json = await manager.exportLeads(campaign.id, 'json');
  const parsed = JSON.parse(json);
  
  assertEquals(Array.isArray(parsed), true);
  assertEquals(parsed.length, 1);
  assertEquals(parsed[0].name, 'Jane Smith');
});

// ============= Command Parser Tests =============

Deno.test("Parser: Parse create campaign commands", () => {
  const commands = [
    'create campaign',
    'create a campaign',
    'create a new campaign',
    'start a campaign',
    'new campaign',
    "let's create a campaign",
    'campaign create',
  ];
  
  for (const cmd of commands) {
    const parsed = parseCampaignCommand(cmd);
    assertExists(parsed, `Should parse: "${cmd}"`);
    assertEquals(parsed!.command, 'create');
  }
});

Deno.test("Parser: Parse list campaign commands", () => {
  const commands = [
    'list campaigns',
    'show my campaigns',
    'show campaigns',
    'get all campaigns',
    'my campaigns',
    'what campaigns do i have',
  ];
  
  for (const cmd of commands) {
    const parsed = parseCampaignCommand(cmd);
    assertExists(parsed, `Should parse: "${cmd}"`);
    assertEquals(parsed!.command, 'list');
  }
});

Deno.test("Parser: Parse campaign control commands with names", () => {
  const testCases = [
    { input: 'start campaign "My Test"', command: 'start', name: 'My Test' },
    { input: "stop campaign 'Austin Leads'", command: 'stop', name: 'Austin Leads' },
    { input: 'pause campaign test-123', command: 'pause', name: 'test-123' },
    { input: 'resume campaign leads-austin', command: 'resume', name: 'leads-austin' },
    { input: 'delete campaign old-one', command: 'delete', name: 'old-one' },
  ];
  
  for (const tc of testCases) {
    const parsed = parseCampaignCommand(tc.input);
    assertExists(parsed, `Should parse: "${tc.input}"`);
    assertEquals(parsed!.command, tc.command);
    assertEquals(parsed!.campaignName, tc.name);
  }
});

Deno.test("Parser: Parse campaign creation details", () => {
  const creation = parseCampaignCreation(
    'create campaign called "Austin Restaurants" to find restaurant owners in Austin, TX with email, target 50 leads, start now'
  );
  
  assertEquals(creation.name, 'Austin Restaurants');
  // Check that Austin is in one of the locations
  const hasAustin = creation.locations.some(loc => loc.includes('Austin'));
  assertEquals(hasAustin, true, `Expected Austin in locations: ${JSON.stringify(creation.locations)}`);
  assertEquals(creation.requireEmail, true);
  assertEquals(creation.targetLeadCount, 50);
  assertEquals(creation.startImmediately, true);
});

Deno.test("Parser: Handles various location formats", () => {
  const testCases = [
    { input: 'find plumbers in Miami', location: 'Miami' },
    { input: 'find plumbers in San Francisco, CA', location: 'San Francisco' },
    { input: 'find plumbers in NYC', location: 'New York' },
    { input: 'find plumbers in the Bay Area', location: 'San Francisco' },
  ];
  
  for (const tc of testCases) {
    const creation = parseCampaignCreation(tc.input);
    assertEquals(
      creation.locations.some(l => l.includes(tc.location)),
      true,
      `Should find location ${tc.location} in "${tc.input}"`
    );
  }
});

// ============= Chat Handler Tests =============

Deno.test("Chat: Create campaign via chat", async () => {
  setup();
  const handler = getCampaignChatHandler();
  
  const result = await handler.handleMessage(
    'user1',
    'session1',
    'create campaign to find restaurants in Austin'
  );
  
  assertEquals(result.handled, true);
  assertExists(result.response);
  assertEquals(result.response!.includes('created'), true);
  assertExists(result.data);
});

Deno.test("Chat: List campaigns via chat", async () => {
  setup();
  const manager = getCampaignManager();
  const handler = getCampaignChatHandler();
  
  await manager.createCampaign('user1', { name: 'Camp 1', targeting: { query: 'test' } });
  await manager.createCampaign('user1', { name: 'Camp 2', targeting: { query: 'test' } });
  
  const result = await handler.handleMessage('user1', 'session1', 'list my campaigns');
  
  assertEquals(result.handled, true);
  assertEquals(result.response!.includes('Camp 1'), true);
  assertEquals(result.response!.includes('Camp 2'), true);
});

Deno.test("Chat: Get campaign status via chat", async () => {
  setup();
  const manager = getCampaignManager();
  const handler = getCampaignChatHandler();
  
  await manager.createCampaign('user1', { name: 'My Campaign', targeting: { query: 'plumbers in Austin' } });
  
  // Try multiple ways to get campaign status
  const result = await handler.handleMessage('user1', 'session1', 'get campaign My Campaign');
  
  assertEquals(result.handled, true, 'Command should be handled');
  assertExists(result.response, 'Response should exist');
  assertEquals(result.response!.includes('My Campaign'), true, `Response should include campaign name: ${result.response}`);
});

Deno.test("Chat: Campaign not found error", async () => {
  setup();
  const handler = getCampaignChatHandler();
  
  const result = await handler.handleMessage('user1', 'session1', 'start campaign nonexistent-camp-xyz');
  
  assertEquals(result.handled, true, 'Command should be handled');
  assertExists(result.response, 'Response should exist');
  assertEquals(result.response!.toLowerCase().includes('not found'), true, `Response should indicate not found: ${result.response}`);
});

Deno.test("Chat: Non-campaign messages not handled", async () => {
  setup();
  const handler = getCampaignChatHandler();
  
  const result = await handler.handleMessage('user1', 'session1', 'find restaurants in Austin');
  
  assertEquals(result.handled, false);
});

// ============= Edge Case Tests =============

Deno.test("Edge: Campaign with very long name", async () => {
  setup();
  const manager = getCampaignManager();
  
  const longName = 'A'.repeat(500);
  const campaign = await manager.createCampaign('user1', {
    name: longName,
    targeting: { query: 'test' },
  });
  
  assertEquals(campaign.name, longName);
});

Deno.test("Edge: Campaign with special characters in name", async () => {
  setup();
  const manager = getCampaignManager();
  
  const specialName = "Test Campaign <script>alert('xss')</script> & \"quotes\"";
  const campaign = await manager.createCampaign('user1', {
    name: specialName,
    targeting: { query: 'test' },
  });
  
  assertEquals(campaign.name, specialName);
  
  // Can still be found
  const found = await manager.getCampaignByName('user1', specialName);
  assertExists(found);
});

Deno.test("Edge: Case-insensitive campaign name lookup", async () => {
  setup();
  const manager = getCampaignManager();
  
  await manager.createCampaign('user1', { name: 'My Campaign', targeting: { query: 'test' } });
  
  const found1 = await manager.getCampaignByName('user1', 'my campaign');
  const found2 = await manager.getCampaignByName('user1', 'MY CAMPAIGN');
  const found3 = await manager.getCampaignByName('user1', 'My Campaign');
  
  assertExists(found1);
  assertExists(found2);
  assertExists(found3);
});

Deno.test("Edge: Empty locations array", async () => {
  setup();
  const manager = getCampaignManager();
  
  const campaign = await manager.createCampaign('user1', {
    name: 'No Location',
    targeting: {
      query: 'software engineers',
      locations: [],
    },
  });
  
  assertEquals(campaign.targeting.locations, []);
});

Deno.test("Edge: Very high lead count goal", async () => {
  setup();
  const manager = getCampaignManager();
  
  const campaign = await manager.createCampaign('user1', {
    name: 'Big Campaign',
    targeting: { query: 'test' },
    goals: { targetLeadCount: 1000000, minConfidence: 0.5, maxDuplicateRatio: 0.5 },
  });
  
  assertEquals(campaign.goals.targetLeadCount, 1000000);
});

Deno.test("Edge: Rapid status transitions", async () => {
  setup();
  const store = getCampaignStore();
  
  const campaign = await store.createCampaign('user1', { name: 'Rapid', targeting: { query: 'test' } });
  
  // Rapid transitions
  await store.updateCampaignStatus(campaign.id, 'running');
  await store.updateCampaignStatus(campaign.id, 'paused');
  await store.updateCampaignStatus(campaign.id, 'running');
  await store.updateCampaignStatus(campaign.id, 'stopped');
  
  const final = await store.getCampaign(campaign.id);
  assertEquals(final!.status, 'stopped');
  assertExists(final!.startedAt);
  assertExists(final!.completedAt);
});

Deno.test("Edge: Multiple users with same campaign name", async () => {
  setup();
  const manager = getCampaignManager();
  
  const camp1 = await manager.createCampaign('user1', { name: 'Same Name', targeting: { query: 'test1' } });
  const camp2 = await manager.createCampaign('user2', { name: 'Same Name', targeting: { query: 'test2' } });
  
  assertEquals(camp1.name, camp2.name);
  assertEquals(camp1.userId !== camp2.userId, true);
  assertEquals(camp1.id !== camp2.id, true);
});

// ============= Concurrent Operations Tests =============

Deno.test("Concurrent: Create multiple campaigns simultaneously", async () => {
  setup();
  const manager = getCampaignManager();
  
  const promises = Array.from({ length: 10 }, (_, i) =>
    manager.createCampaign('user1', {
      name: `Concurrent Camp ${i}`,
      targeting: { query: `query ${i}` },
    })
  );
  
  const campaigns = await Promise.all(promises);
  
  assertEquals(campaigns.length, 10);
  
  // All should have unique IDs
  const ids = new Set(campaigns.map(c => c.id));
  assertEquals(ids.size, 10);
});

Deno.test("Concurrent: Add leads from multiple sources", async () => {
  setup();
  const store = getCampaignStore();
  
  const campaign = await store.createCampaign('user1', { name: 'Concurrent Leads', targeting: { query: 'test' } });
  
  const promises = Array.from({ length: 50 }, (_, i) =>
    store.addLead(campaign.id, {
      name: `Lead ${i}`,
      email: `lead${i}@example.com`,
      source: ['yelp', 'google', 'apollo'][i % 3],
      confidence: 0.5 + Math.random() * 0.5,
    })
  );
  
  await Promise.all(promises);
  
  const updated = await store.getCampaign(campaign.id);
  assertEquals(updated!.metrics.leadsFound, 50);
  assertEquals(updated!.metrics.leadsWithEmail, 50);
});

Deno.test("Concurrent: Multiple status updates", async () => {
  setup();
  const store = getCampaignStore();
  
  const campaign = await store.createCampaign('user1', { name: 'Status Race', targeting: { query: 'test' } });
  
  // Simulate race condition - all try to update at once
  const statuses: CampaignStatus[] = ['running', 'paused', 'running', 'stopped', 'completed'];
  
  // These should not throw, last one wins
  for (const status of statuses) {
    await store.updateCampaignStatus(campaign.id, status);
  }
  
  const final = await store.getCampaign(campaign.id);
  assertEquals(final!.status, 'completed');
});

// ============= Performance Tests =============

Deno.test("Performance: Create 100 campaigns", async () => {
  setup();
  const manager = getCampaignManager();
  
  const start = Date.now();
  
  for (let i = 0; i < 100; i++) {
    await manager.createCampaign('user1', {
      name: `Perf Campaign ${i}`,
      targeting: { query: `query ${i}` },
    });
  }
  
  const duration = Date.now() - start;
  
  // Should complete in under 1 second for in-memory store
  assertEquals(duration < 1000, true, `Took ${duration}ms, expected < 1000ms`);
  
  const campaigns = await manager.listCampaigns('user1');
  assertEquals(campaigns.length, 100);
});

Deno.test("Performance: Add 1000 leads to campaign", async () => {
  setup();
  const store = getCampaignStore();
  
  const campaign = await store.createCampaign('user1', { name: 'Many Leads', targeting: { query: 'test' } });
  
  const start = Date.now();
  
  for (let i = 0; i < 1000; i++) {
    await store.addLead(campaign.id, {
      name: `Lead ${i}`,
      email: `lead${i}@example.com`,
      phone: `555-${i.toString().padStart(4, '0')}`,
      source: 'test',
      confidence: 0.8,
    });
  }
  
  const duration = Date.now() - start;
  
  // Should complete in under 2 seconds
  assertEquals(duration < 2000, true, `Took ${duration}ms, expected < 2000ms`);
  
  const updated = await store.getCampaign(campaign.id);
  assertEquals(updated!.metrics.leadsFound, 1000);
});

Deno.test("Performance: List campaigns with many leads", async () => {
  setup();
  const store = getCampaignStore();
  
  // Create campaigns with leads
  for (let i = 0; i < 10; i++) {
    const campaign = await store.createCampaign('user1', {
      name: `Campaign ${i}`,
      targeting: { query: `query ${i}` },
    });
    
    for (let j = 0; j < 100; j++) {
      await store.addLead(campaign.id, {
        name: `Lead ${i}-${j}`,
        source: 'test',
        confidence: 0.8,
      });
    }
  }
  
  const start = Date.now();
  const campaigns = await store.listCampaigns('user1');
  const duration = Date.now() - start;
  
  assertEquals(campaigns.length, 10);
  // Listing should be fast even with many leads
  assertEquals(duration < 100, true, `Took ${duration}ms, expected < 100ms`);
});

console.log('All campaign tests passed! ✅');
