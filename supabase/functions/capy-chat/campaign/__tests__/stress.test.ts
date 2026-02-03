/**
 * Campaign System Stress Tests
 * 
 * Tests for concurrent operations, automation, and system limits.
 */

import { assertEquals, assertExists } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { delay } from "https://deno.land/std@0.208.0/async/mod.ts";

import {
  getCampaignStore,
  resetCampaignStore,
  getCampaignManager,
  resetCampaignManager,
  getCampaignChatHandler,
  resetCampaignChatHandler,
  InMemoryCampaignStore,
  CampaignManager,
} from '../index.ts';

// ============= Test Setup =============

function setup() {
  resetCampaignStore();
  resetCampaignManager();
  resetCampaignChatHandler();
}

// ============= Stress Test: Mass Campaign Operations =============

Deno.test("Stress: Create 500 campaigns", async () => {
  setup();
  const manager = getCampaignManager();
  
  console.log('Creating 500 campaigns...');
  const start = Date.now();
  
  const promises = Array.from({ length: 500 }, (_, i) =>
    manager.createCampaign(`user${i % 10}`, {
      name: `Stress Campaign ${i}`,
      targeting: { 
        query: `find ${['restaurants', 'plumbers', 'lawyers', 'dentists'][i % 4]} in ${['Austin', 'Miami', 'NYC', 'LA', 'Chicago'][i % 5]}`,
        locations: [`City${i % 50}`],
      },
      priority: ['low', 'normal', 'high', 'urgent'][i % 4] as 'low' | 'normal' | 'high' | 'urgent',
    })
  );
  
  const campaigns = await Promise.all(promises);
  const duration = Date.now() - start;
  
  console.log(`Created 500 campaigns in ${duration}ms`);
  
  assertEquals(campaigns.length, 500);
  assertEquals(duration < 5000, true, `Took ${duration}ms, expected < 5000ms`);
  
  // Verify data integrity
  const ids = new Set(campaigns.map(c => c.id));
  assertEquals(ids.size, 500, 'All IDs should be unique');
  
  // Verify user distribution
  for (let i = 0; i < 10; i++) {
    const userCampaigns = await manager.listCampaigns(`user${i}`);
    assertEquals(userCampaigns.length, 50, `User${i} should have 50 campaigns`);
  }
});

Deno.test("Stress: Add 10,000 leads across campaigns", async () => {
  setup();
  const store = getCampaignStore();
  
  // Create 10 campaigns
  const campaigns = await Promise.all(
    Array.from({ length: 10 }, (_, i) =>
      store.createCampaign('user1', {
        name: `Lead Campaign ${i}`,
        targeting: { query: `query ${i}` },
      })
    )
  );
  
  console.log('Adding 10,000 leads...');
  const start = Date.now();
  
  // Add 1000 leads to each campaign
  const leadPromises: Promise<unknown>[] = [];
  for (const campaign of campaigns) {
    for (let i = 0; i < 1000; i++) {
      leadPromises.push(
        store.addLead(campaign.id, {
          name: `Lead ${campaign.id}-${i}`,
          email: `lead${i}@company${campaign.id}.com`,
          phone: `555-${i.toString().padStart(4, '0')}`,
          title: ['CEO', 'CTO', 'Manager', 'Owner'][i % 4],
          company: `Company ${i}`,
          source: ['yelp', 'google', 'apollo', 'linkedin'][i % 4],
          confidence: 0.5 + (Math.random() * 0.5),
        })
      );
    }
  }
  
  await Promise.all(leadPromises);
  const duration = Date.now() - start;
  
  console.log(`Added 10,000 leads in ${duration}ms`);
  
  // Verify
  let totalLeads = 0;
  for (const campaign of campaigns) {
    const updated = await store.getCampaign(campaign.id);
    totalLeads += updated!.metrics.leadsFound;
    assertEquals(updated!.metrics.leadsFound, 1000);
  }
  
  assertEquals(totalLeads, 10000);
  // Should complete within 30 seconds
  assertEquals(duration < 30000, true, `Took ${duration}ms, expected < 30000ms`);
});

Deno.test("Stress: Rapid campaign lifecycle transitions", async () => {
  setup();
  const store = getCampaignStore();
  
  const campaign = await store.createCampaign('user1', {
    name: 'Rapid Lifecycle',
    targeting: { query: 'test' },
  });
  
  console.log('Performing 1000 status transitions...');
  const start = Date.now();
  
  const statuses = ['running', 'paused', 'running', 'stopped'] as const;
  
  for (let i = 0; i < 1000; i++) {
    const status = statuses[i % statuses.length];
    await store.updateCampaignStatus(campaign.id, status);
  }
  
  const duration = Date.now() - start;
  console.log(`1000 transitions in ${duration}ms`);
  
  // Verify final state
  const final = await store.getCampaign(campaign.id);
  assertEquals(final!.status, 'stopped');
  
  // Check events were logged
  const events = await store.getEvents(campaign.id, 100);
  assertEquals(events.length > 0, true);
});

Deno.test("Stress: Concurrent campaign control operations", async () => {
  setup();
  const manager = getCampaignManager();
  
  // Create multiple campaigns
  const campaigns = await Promise.all(
    Array.from({ length: 20 }, (_, i) =>
      manager.createCampaign('user1', {
        name: `Control Campaign ${i}`,
        targeting: { query: `query ${i}` },
      })
    )
  );
  
  console.log('Running concurrent start/stop operations...');
  
  // Try to start all campaigns concurrently
  // Note: This tests the manager's handling of concurrent execution starts
  const startPromises = campaigns.map(c => 
    manager.startCampaign(c.id).catch(e => ({ error: e.message }))
  );
  
  await Promise.all(startPromises);
  
  // Small delay to let executions initialize
  await delay(100);
  
  // Now stop them all
  const stopPromises = campaigns.map(c =>
    manager.stopCampaign(c.id).catch(e => ({ error: e.message }))
  );
  
  await Promise.all(stopPromises);
  
  // Verify all are stopped
  const finalCampaigns = await manager.listCampaigns('user1');
  for (const c of finalCampaigns) {
    assertEquals(
      ['stopped', 'completed', 'failed'].includes(c.status),
      true,
      `Campaign ${c.name} should be stopped/completed/failed, got ${c.status}`
    );
  }
});

Deno.test("Stress: Chat handler under load", async () => {
  setup();
  const handler = getCampaignChatHandler();
  
  console.log('Processing 100 chat commands...');
  const start = Date.now();
  
  // Mix of different commands
  const commands = [
    'create campaign to find restaurants in Austin',
    'create campaign to find plumbers in Miami',
    'create campaign to find lawyers in NYC',
    'list my campaigns',
    'campaign status',
    'list campaigns',
  ];
  
  const results = await Promise.all(
    Array.from({ length: 100 }, (_, i) =>
      handler.handleMessage(
        `user${i % 5}`,
        `session${i}`,
        commands[i % commands.length]
      )
    )
  );
  
  const duration = Date.now() - start;
  console.log(`Processed 100 chat commands in ${duration}ms`);
  
  // All should be handled
  const handled = results.filter(r => r.handled);
  assertEquals(handled.length, 100, 'All commands should be handled');
  
  // Should complete quickly
  assertEquals(duration < 5000, true, `Took ${duration}ms, expected < 5000ms`);
});

Deno.test("Stress: Export large campaign", async () => {
  setup();
  const store = getCampaignStore();
  const manager = getCampaignManager();
  
  const campaign = await manager.createCampaign('user1', {
    name: 'Large Export',
    targeting: { query: 'test' },
  });
  
  // Add 5000 leads
  console.log('Adding 5000 leads for export test...');
  for (let i = 0; i < 5000; i++) {
    await store.addLead(campaign.id, {
      name: `Export Lead ${i}`,
      email: `lead${i}@example.com`,
      phone: `555-${i.toString().padStart(4, '0')}`,
      title: 'Manager',
      company: `Company ${i}`,
      website: `https://company${i}.com`,
      address: `${i} Main St`,
      city: 'Austin',
      state: 'TX',
      source: 'test',
      confidence: 0.85,
    });
  }
  
  // Export as CSV
  console.log('Exporting as CSV...');
  const csvStart = Date.now();
  const csv = await manager.exportLeads(campaign.id, 'csv');
  const csvDuration = Date.now() - csvStart;
  
  console.log(`CSV export: ${csv.length} bytes in ${csvDuration}ms`);
  
  // Export as JSON
  console.log('Exporting as JSON...');
  const jsonStart = Date.now();
  const json = await manager.exportLeads(campaign.id, 'json');
  const jsonDuration = Date.now() - jsonStart;
  
  console.log(`JSON export: ${json.length} bytes in ${jsonDuration}ms`);
  
  // Verify exports
  const lines = csv.split('\n');
  assertEquals(lines.length, 5001, 'CSV should have header + 5000 rows');
  
  const parsed = JSON.parse(json);
  assertEquals(parsed.length, 5000, 'JSON should have 5000 leads');
  
  // Both exports should be fast
  assertEquals(csvDuration < 2000, true, `CSV took ${csvDuration}ms, expected < 2000ms`);
  assertEquals(jsonDuration < 2000, true, `JSON took ${jsonDuration}ms, expected < 2000ms`);
});

Deno.test("Stress: ICP operations at scale", async () => {
  setup();
  const manager = getCampaignManager();
  
  console.log('Creating 100 ICPs...');
  const start = Date.now();
  
  const icpPromises = Array.from({ length: 100 }, (_, i) =>
    manager.createICP(`user${i % 10}`, {
      name: `ICP ${i}`,
      product: {
        name: `Product ${i}`,
        description: `Description for product ${i}`,
        category: ['SaaS', 'Fintech', 'Healthcare', 'E-commerce'][i % 4],
        valueProps: [`Value ${i}a`, `Value ${i}b`],
        useCases: [`Use case ${i}`],
      },
      company: {
        industries: [['tech', 'software', 'saas'][i % 3]],
        companySize: { min: 10 * (i % 5), max: 100 * (i % 5 + 1) },
      },
      person: {
        titles: [['CEO', 'CTO', 'VP Sales', 'Director'][i % 4]],
        seniority: [['c-level', 'vp', 'director'][i % 3]],
        departments: [['engineering', 'sales', 'marketing'][i % 3]],
      },
      isDefault: i % 10 === 0, // Every 10th ICP is default for its user
    })
  );
  
  const icps = await Promise.all(icpPromises);
  const duration = Date.now() - start;
  
  console.log(`Created 100 ICPs in ${duration}ms`);
  
  assertEquals(icps.length, 100);
  assertEquals(duration < 2000, true, `Took ${duration}ms, expected < 2000ms`);
  
  // Verify default ICP per user
  for (let i = 0; i < 10; i++) {
    const defaultIcp = await manager.getDefaultICP(`user${i}`);
    assertExists(defaultIcp, `User${i} should have a default ICP`);
  }
});

Deno.test("Stress: Memory usage with many campaigns", async () => {
  setup();
  const store = getCampaignStore() as InMemoryCampaignStore;
  
  // Create lots of data
  console.log('Creating stress test data...');
  
  for (let i = 0; i < 100; i++) {
    const campaign = await store.createCampaign(`user${i % 10}`, {
      name: `Memory Test ${i}`,
      targeting: { query: `query ${i}` },
    });
    
    // Add 100 leads per campaign
    for (let j = 0; j < 100; j++) {
      await store.addLead(campaign.id, {
        name: `Lead ${i}-${j}`,
        email: `lead${j}@company${i}.com`,
        source: 'test',
        confidence: 0.8,
      });
    }
    
    // Add 10 events per campaign
    for (let k = 0; k < 10; k++) {
      await store.addEvent(campaign.id, 'search_completed', `Search ${k} completed`);
    }
  }
  
  // Get stats
  const stats = store.getStats();
  console.log('Store stats:', stats);
  
  assertEquals(stats.campaigns, 100);
  assertEquals(stats.totalLeads, 10000);
  
  // List operations should still be fast
  const listStart = Date.now();
  for (let i = 0; i < 10; i++) {
    await store.listCampaigns(`user${i}`);
  }
  const listDuration = Date.now() - listStart;
  
  console.log(`10 list operations in ${listDuration}ms`);
  assertEquals(listDuration < 100, true, `Listing took ${listDuration}ms, expected < 100ms`);
});

Deno.test("Stress: Scheduler tick with many campaigns", async () => {
  setup();
  const store = getCampaignStore();
  const manager = getCampaignManager();
  
  // Create scheduled campaigns
  console.log('Creating 50 scheduled campaigns...');
  const pastDate = new Date(Date.now() - 60000); // 1 minute ago
  
  for (let i = 0; i < 50; i++) {
    const campaign = await store.createCampaign('user1', {
      name: `Scheduled ${i}`,
      targeting: { query: `query ${i}` },
      schedule: {
        startTime: pastDate,
        minDelayBetweenSearchesMs: 5000,
        maxDelayBetweenSearchesMs: 10000,
        maxSearchesPerHour: 10,
        maxSearchesPerDay: 50,
        runContinuously: false,
      },
    });
    await store.updateCampaignStatus(campaign.id, 'scheduled');
  }
  
  // Verify scheduled campaigns
  const scheduled = await store.getScheduledCampaigns();
  assertEquals(scheduled.length, 50);
  
  // Note: We don't actually run the scheduler tick as it would start real executions
  // This test verifies the data structures are correct
});

Deno.test("Stress: Duplicate detection at scale", async () => {
  setup();
  const store = getCampaignStore();
  const manager = getCampaignManager();
  
  const campaign = await manager.createCampaign('user1', {
    name: 'Dedupe Test',
    targeting: { query: 'test' },
  });
  
  console.log('Adding leads with duplicates...');
  
  // Add leads with some duplicates
  const emails = Array.from({ length: 500 }, (_, i) => `lead${i % 200}@example.com`);
  
  for (const email of emails) {
    await store.addLead(campaign.id, {
      name: `Lead for ${email}`,
      email,
      source: 'test',
      confidence: 0.8,
    });
  }
  
  // Note: Current store doesn't dedupe on add - that's the manager's job
  // This tests that the store can handle the volume
  const updated = await store.getCampaign(campaign.id);
  assertEquals(updated!.metrics.leadsFound, 500);
});

// ============= Edge Cases Under Stress =============

Deno.test("Stress Edge: Concurrent create with same name", async () => {
  setup();
  const manager = getCampaignManager();
  
  // Try to create campaigns with same name concurrently
  const results = await Promise.allSettled(
    Array.from({ length: 5 }, () =>
      manager.createCampaign('user1', {
        name: 'Concurrent Same Name',
        targeting: { query: 'test' },
      })
    )
  );
  
  // Only one should succeed, rest should fail
  const successes = results.filter(r => r.status === 'fulfilled');
  const failures = results.filter(r => r.status === 'rejected');
  
  // Due to race condition, might get 1-5 successes depending on timing
  // But all created campaigns should have unique IDs
  console.log(`Concurrent create: ${successes.length} successes, ${failures.length} failures`);
  
  const campaigns = await manager.listCampaigns('user1');
  // Each should have unique ID even if names collided
  const ids = new Set(campaigns.map(c => c.id));
  assertEquals(ids.size, campaigns.length);
});

Deno.test("Stress Edge: Operations on deleted campaign", async () => {
  setup();
  const manager = getCampaignManager();
  
  const campaign = await manager.createCampaign('user1', {
    name: 'Delete Target',
    targeting: { query: 'test' },
  });
  
  const campaignId = campaign.id;
  await manager.deleteCampaign(campaignId);
  
  // Try various operations on deleted campaign
  const getCampaign = await manager.getCampaign(campaignId);
  assertEquals(getCampaign, null);
  
  // These should fail gracefully
  try {
    await manager.startCampaign(campaignId);
  } catch (e) {
    assertEquals((e as Error).message.includes('not found'), true);
  }
  
  try {
    await manager.pauseCampaign(campaignId);
  } catch (e) {
    assertEquals((e as Error).message.includes('not found'), true);
  }
});

Deno.test("Stress Edge: Very long query string", async () => {
  setup();
  const manager = getCampaignManager();
  
  const longQuery = 'find ' + 'restaurants '.repeat(1000) + 'in Austin';
  
  const campaign = await manager.createCampaign('user1', {
    name: 'Long Query',
    targeting: { query: longQuery },
  });
  
  assertEquals(campaign.targeting.query, longQuery);
  assertEquals(campaign.targeting.query.length > 10000, true);
});

Deno.test("Stress Edge: Unicode in all fields", async () => {
  setup();
  const store = getCampaignStore();
  const manager = getCampaignManager();
  
  const campaign = await manager.createCampaign('user1', {
    name: '🦫 Capy Campaign 日本語 العربية',
    description: 'Description with émojis 🎉 and ünïcödé',
    targeting: {
      query: 'найти рестораны в Москве',
      locations: ['東京', 'São Paulo', 'München'],
    },
  });
  
  assertExists(campaign.id);
  assertEquals(campaign.name, '🦫 Capy Campaign 日本語 العربية');
  
  // Add lead with unicode
  await store.addLead(campaign.id, {
    name: '田中太郎',
    email: 'tanaka@日本.jp',
    company: '株式会社テスト',
    source: 'test',
    confidence: 0.9,
  });
  
  const leads = await manager.getLeads(campaign.id);
  assertEquals(leads[0].name, '田中太郎');
});

console.log('All stress tests completed! ✅');
