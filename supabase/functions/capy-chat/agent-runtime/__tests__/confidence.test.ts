/**
 * Confidence Tracker Tests
 */

import { assertEquals } from 'https://deno.land/std@0.208.0/assert/mod.ts';
import { ConfidenceTracker, createStopCondition } from '../confidence-tracker.ts';
import type { Lead, ConfidenceMetrics, ConfidenceHistory, SearchRequirements } from '../types.ts';

// Helper to create test leads
function createTestLead(overrides: Partial<Lead> = {}): Lead {
  return {
    id: `lead-${Math.random().toString(36).slice(2)}`,
    name: 'Test Lead',
    type: 'person',
    source: 'apollo',
    confidence: 0.8,
    extractedAt: new Date(),
    ...overrides,
  };
}

// Helper to create leads with specific properties
function createLeadsWithEmail(count: number, emailRate: number): Lead[] {
  const leads: Lead[] = [];
  for (let i = 0; i < count; i++) {
    leads.push(createTestLead({
      name: `Lead ${i}`,
      email: i < count * emailRate ? `lead${i}@example.com` : undefined,
    }));
  }
  return leads;
}

Deno.test('ConfidenceTracker - empty leads returns zero confidence', () => {
  const tracker = new ConfidenceTracker();
  
  const metrics = tracker.calculate([]);
  
  assertEquals(metrics.overall, 0);
  assertEquals(metrics.emailCoverage, 0);
  assertEquals(metrics.phoneCoverage, 0);
});

Deno.test('ConfidenceTracker - calculates email coverage', () => {
  const tracker = new ConfidenceTracker();
  
  const leads = [
    createTestLead({ email: 'a@test.com' }),
    createTestLead({ email: 'b@test.com' }),
    createTestLead({ email: undefined }),
    createTestLead({ email: undefined }),
  ];
  
  const metrics = tracker.calculate(leads);
  
  // 50% have email
  assertEquals(metrics.emailCoverage, 0.5 * 0.7); // Weighted by 0.7 for unverified
});

Deno.test('ConfidenceTracker - verified emails score higher', () => {
  const tracker = new ConfidenceTracker();
  
  const leadsWithVerified = [
    createTestLead({ email: 'a@test.com', emailVerified: true }),
    createTestLead({ email: 'b@test.com', emailVerified: true }),
  ];
  
  const leadsWithoutVerified = [
    createTestLead({ email: 'a@test.com', emailVerified: false }),
    createTestLead({ email: 'b@test.com', emailVerified: false }),
  ];
  
  const metricsVerified = tracker.calculate(leadsWithVerified);
  const metricsNotVerified = tracker.calculate(leadsWithoutVerified);
  
  assertEquals(metricsVerified.emailCoverage > metricsNotVerified.emailCoverage, true);
});

Deno.test('ConfidenceTracker - calculates phone coverage', () => {
  const tracker = new ConfidenceTracker();
  
  const leads = [
    createTestLead({ phone: '555-1234' }),
    createTestLead({ phone: undefined }),
  ];
  
  const metrics = tracker.calculate(leads);
  
  assertEquals(metrics.phoneCoverage, 0.5);
});

Deno.test('ConfidenceTracker - title match with requirements', () => {
  const tracker = new ConfidenceTracker();
  
  const leads = [
    createTestLead({ title: 'CEO' }),
    createTestLead({ title: 'CTO' }),
    createTestLead({ title: 'Developer' }),
    createTestLead({ title: undefined }),
  ];
  
  const requirements: SearchRequirements = {
    targetType: 'person',
    roles: ['ceo', 'cto'],
    dataNeeds: ['email'],
  };
  
  const metrics = tracker.calculate(leads, requirements);
  
  // 2 out of 4 match
  assertEquals(metrics.titleMatch, 0.5);
});

Deno.test('ConfidenceTracker - no role requirement gives full score', () => {
  const tracker = new ConfidenceTracker();
  
  const leads = [
    createTestLead({ title: 'Random Title' }),
  ];
  
  const requirements: SearchRequirements = {
    targetType: 'person',
    dataNeeds: ['email'],
    // No roles specified
  };
  
  const metrics = tracker.calculate(leads, requirements);
  
  assertEquals(metrics.titleMatch, 1);
});

Deno.test('ConfidenceTracker - getPhase returns correct phase', () => {
  const tracker = new ConfidenceTracker();
  
  assertEquals(tracker.getPhase(0.1), 'exploring');
  assertEquals(tracker.getPhase(0.25), 'exploring');
  assertEquals(tracker.getPhase(0.4), 'gathering');
  assertEquals(tracker.getPhase(0.55), 'gathering');
  assertEquals(tracker.getPhase(0.7), 'refining');
  assertEquals(tracker.getPhase(0.8), 'refining');
  assertEquals(tracker.getPhase(0.9), 'complete');
  assertEquals(tracker.getPhase(1.0), 'complete');
});

Deno.test('ConfidenceTracker - shouldStop with high confidence', () => {
  const tracker = new ConfidenceTracker(0.75);
  
  const metrics: ConfidenceMetrics = {
    emailCoverage: 0.9,
    phoneCoverage: 0.8,
    titleMatch: 0.9,
    companyMatch: 0.8,
    sourceAgreement: 0.7,
    freshness: 1.0,
    overall: 0.88,
  };
  
  const leads = createLeadsWithEmail(20, 0.9);
  const history: ConfidenceHistory[] = [];
  
  assertEquals(tracker.shouldStop(metrics, leads, history), true);
});

Deno.test('ConfidenceTracker - shouldStop with sufficient data', () => {
  const tracker = new ConfidenceTracker(0.75);
  
  const metrics: ConfidenceMetrics = {
    emailCoverage: 0.7,
    phoneCoverage: 0.6,
    titleMatch: 0.7,
    companyMatch: 0.7,
    sourceAgreement: 0.6,
    freshness: 1.0,
    overall: 0.72,
  };
  
  const leads = createLeadsWithEmail(50, 0.7);
  const history: ConfidenceHistory[] = [];
  
  assertEquals(tracker.shouldStop(metrics, leads, history), true);
});

Deno.test('ConfidenceTracker - should not stop with low confidence and few leads', () => {
  const tracker = new ConfidenceTracker(0.75);
  
  const metrics: ConfidenceMetrics = {
    emailCoverage: 0.3,
    phoneCoverage: 0.2,
    titleMatch: 0.4,
    companyMatch: 0.3,
    sourceAgreement: 0.2,
    freshness: 1.0,
    overall: 0.35,
  };
  
  const leads = createLeadsWithEmail(5, 0.3);
  const history: ConfidenceHistory[] = [];
  
  assertEquals(tracker.shouldStop(metrics, leads, history), false);
});

Deno.test('ConfidenceTracker - diminishing returns triggers stop', () => {
  const tracker = new ConfidenceTracker(0.75);
  
  const metrics: ConfidenceMetrics = {
    emailCoverage: 0.6,
    phoneCoverage: 0.5,
    titleMatch: 0.6,
    companyMatch: 0.6,
    sourceAgreement: 0.5,
    freshness: 1.0,
    overall: 0.62,
  };
  
  const leads = createLeadsWithEmail(25, 0.6);
  
  // Create history with minimal improvement
  const history: ConfidenceHistory[] = [
    { timestamp: Date.now() - 3000, metrics: { ...metrics, overall: 0.60 }, leadCount: 23, phase: 'refining' },
    { timestamp: Date.now() - 2000, metrics: { ...metrics, overall: 0.61 }, leadCount: 24, phase: 'refining' },
    { timestamp: Date.now() - 1000, metrics: { ...metrics, overall: 0.62 }, leadCount: 25, phase: 'refining' },
  ];
  
  assertEquals(tracker.shouldStop(metrics, leads, history), true);
});

Deno.test('ConfidenceTracker - respects minimum leads before stopping', () => {
  const tracker = new ConfidenceTracker(0.75, undefined, 15);
  
  const metrics: ConfidenceMetrics = {
    emailCoverage: 0.9,
    phoneCoverage: 0.9,
    titleMatch: 0.9,
    companyMatch: 0.9,
    sourceAgreement: 0.9,
    freshness: 1.0,
    overall: 0.95, // Very high confidence
  };
  
  const leads = createLeadsWithEmail(10, 0.9); // Only 10 leads
  const history: ConfidenceHistory[] = [];
  
  // Should NOT stop despite high confidence - below minimum leads
  assertEquals(tracker.shouldStop(metrics, leads, history), false);
});

Deno.test('ConfidenceTracker - custom stop condition', () => {
  const customCondition = createStopCondition(
    'always_stop_at_5',
    (_metrics, leads) => leads.length >= 5
  );
  
  const tracker = new ConfidenceTracker(0.75, [customCondition], 1);
  
  const metrics: ConfidenceMetrics = {
    emailCoverage: 0,
    phoneCoverage: 0,
    titleMatch: 0,
    companyMatch: 0,
    sourceAgreement: 0,
    freshness: 1,
    overall: 0.1,
  };
  
  const fiveLeads = createLeadsWithEmail(5, 0);
  const threeLeads = createLeadsWithEmail(3, 0);
  
  assertEquals(tracker.shouldStop(metrics, fiveLeads, []), true);
  assertEquals(tracker.shouldStop(metrics, threeLeads, []), false);
});

Deno.test('ConfidenceTracker - getStatusMessage', () => {
  const tracker = new ConfidenceTracker();
  
  const metrics: ConfidenceMetrics = {
    emailCoverage: 0.5,
    phoneCoverage: 0.4,
    titleMatch: 0.5,
    companyMatch: 0.5,
    sourceAgreement: 0.4,
    freshness: 1.0,
    overall: 0.45,
  };
  
  const leads = createLeadsWithEmail(15, 0.5);
  const message = tracker.getStatusMessage(metrics, leads);
  
  assertEquals(message.includes('45%'), true);
  assertEquals(message.includes('15 leads'), true);
});

Deno.test('ConfidenceTracker - estimateRemainingWork', () => {
  const tracker = new ConfidenceTracker(0.80);
  
  const metrics: ConfidenceMetrics = {
    emailCoverage: 0.5,
    phoneCoverage: 0.4,
    titleMatch: 0.5,
    companyMatch: 0.5,
    sourceAgreement: 0.4,
    freshness: 1.0,
    overall: 0.50,
  };
  
  const history: ConfidenceHistory[] = [
    { timestamp: Date.now() - 2000, metrics: { ...metrics, overall: 0.30 }, leadCount: 5, phase: 'exploring' },
    { timestamp: Date.now() - 1000, metrics: { ...metrics, overall: 0.40 }, leadCount: 10, phase: 'gathering' },
    { timestamp: Date.now(), metrics, leadCount: 15, phase: 'gathering' },
  ];
  
  const estimate = tracker.estimateRemainingWork(metrics, history);
  
  assertEquals(estimate.estimatedPhases > 0, true);
  assertEquals(estimate.estimatedTimeMs > 0, true);
  assertEquals(typeof estimate.bottleneck, 'string');
});
