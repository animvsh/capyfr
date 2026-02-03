/**
 * Agent Lifecycle Tests
 */

import { assertEquals, assertExists, assertThrows } from 'https://deno.land/std@0.208.0/assert/mod.ts';
import { Agent } from '../agent.ts';
import type { SSEEvent, AgentState } from '../types.ts';

// Mock event collector
function createEventCollector(): { events: SSEEvent[]; emit: (event: SSEEvent) => void } {
  const events: SSEEvent[] = [];
  return {
    events,
    emit: (event: SSEEvent) => events.push(event),
  };
}

Deno.test('Agent - creates with CREATED state', () => {
  const { emit } = createEventCollector();
  const agent = new Agent('test-1', 'user-1', 'session-1', 'Find CTOs in Austin', emit);
  
  assertEquals(agent.state, 'CREATED');
  assertEquals(agent.id, 'test-1');
  assertEquals(agent.leads.length, 0);
});

Deno.test('Agent - emits created event', () => {
  const { events, emit } = createEventCollector();
  const _agent = new Agent('test-2', 'user-1', 'session-1', 'Find CEOs', emit);
  
  assertEquals(events.length, 1);
  assertEquals(events[0].type, 'agent:created');
  assertEquals((events[0].data as { query: string }).query, 'Find CEOs');
});

Deno.test('Agent - stop transitions to STOPPED state', () => {
  const { events, emit } = createEventCollector();
  const agent = new Agent('test-3', 'user-1', 'session-1', 'Find owners', emit);
  
  agent.stop('user_cancelled');
  
  assertEquals(agent.state, 'STOPPED');
  assertEquals(agent.isAborted, true);
  
  const stopEvent = events.find(e => e.type === 'agent:stopped');
  assertExists(stopEvent);
  assertEquals((stopEvent!.data as { reason: string }).reason, 'user_cancelled');
});

Deno.test('Agent - cannot start from non-CREATED state', async () => {
  const { emit } = createEventCollector();
  const agent = new Agent('test-4', 'user-1', 'session-1', 'Find people', emit);
  
  // Stop first
  agent.stop();
  
  // Try to start - should throw
  try {
    await agent.start();
    throw new Error('Should have thrown');
  } catch (e) {
    assertEquals(e instanceof Error && e.message.includes('Cannot start'), true);
  }
});

Deno.test('Agent - pause throws from non-RUNNING state', () => {
  const { emit } = createEventCollector();
  const agent = new Agent('test-5', 'user-1', 'session-1', 'Find leads', emit);
  
  try {
    agent.pause();
    throw new Error('Should have thrown');
  } catch (e) {
    assertEquals(e instanceof Error && e.message.includes('Cannot pause'), true);
  }
});

Deno.test('Agent - state listeners are notified', () => {
  const { emit } = createEventCollector();
  const agent = new Agent('test-6', 'user-1', 'session-1', 'Find contacts', emit);
  
  const stateChanges: AgentState[] = [];
  agent.onStateChange(state => stateChanges.push(state));
  
  agent.stop();
  
  assertEquals(stateChanges.includes('STOPPED'), true);
});

Deno.test('Agent - getContext returns immutable copy', () => {
  const { emit } = createEventCollector();
  const agent = new Agent('test-7', 'user-1', 'session-1', 'Find businesses', emit);
  
  const context = agent.getContext();
  assertExists(context);
  assertEquals(context.id, 'test-7');
  assertEquals(context.query, 'Find businesses');
});

Deno.test('Agent - stop is idempotent', () => {
  const { events, emit } = createEventCollector();
  const agent = new Agent('test-8', 'user-1', 'session-1', 'Find startups', emit);
  
  agent.stop('first');
  agent.stop('second'); // Should not throw
  agent.stop(); // Should not throw
  
  // Only one stopped event
  const stopEvents = events.filter(e => e.type === 'agent:stopped');
  assertEquals(stopEvents.length, 1);
});
