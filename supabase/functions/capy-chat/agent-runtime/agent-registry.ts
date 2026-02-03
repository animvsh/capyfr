/**
 * Agent Registry
 * 
 * Global registry for tracking all active agents.
 * Supports in-memory storage with optional Redis fallback for distributed deployments.
 */

import type { Agent } from './agent.ts';
import type { AgentState, AgentContext, SSEEvent, EventEmitter } from './types.ts';
import { Agent as AgentClass } from './agent.ts';

// ============= Registry Interface =============

interface RegistryEntry {
  agent: Agent;
  userId: string;
  sessionId: string;
  createdAt: Date;
  lastActivity: Date;
}

interface RegistryStats {
  totalAgents: number;
  byState: Record<AgentState, number>;
  byUser: Record<string, number>;
  oldestAgentAge: number;
}

// ============= Agent Registry =============

class AgentRegistryImpl {
  private agents: Map<string, RegistryEntry> = new Map();
  private userAgents: Map<string, Set<string>> = new Map();
  private sessionAgents: Map<string, Set<string>> = new Map();
  
  // TTL for inactive agents (30 minutes)
  private readonly AGENT_TTL_MS = 30 * 60 * 1000;
  
  // Cleanup interval (5 minutes)
  private cleanupInterval: ReturnType<typeof setInterval> | null = null;

  constructor() {
    // Start cleanup timer
    this.cleanupInterval = setInterval(() => this.cleanup(), 5 * 60 * 1000);
  }

  // ============= Agent Lifecycle =============

  /**
   * Create and register a new agent
   */
  createAgent(
    userId: string,
    sessionId: string,
    query: string,
    emit: EventEmitter,
    config?: Record<string, unknown>
  ): Agent {
    const id = this.generateId();
    
    const agent = new AgentClass(
      id,
      userId,
      sessionId,
      query,
      emit,
      config
    );
    
    const entry: RegistryEntry = {
      agent,
      userId,
      sessionId,
      createdAt: new Date(),
      lastActivity: new Date(),
    };
    
    // Register in all indexes
    this.agents.set(id, entry);
    
    if (!this.userAgents.has(userId)) {
      this.userAgents.set(userId, new Set());
    }
    this.userAgents.get(userId)!.add(id);
    
    if (!this.sessionAgents.has(sessionId)) {
      this.sessionAgents.set(sessionId, new Set());
    }
    this.sessionAgents.get(sessionId)!.add(id);
    
    return agent;
  }

  /**
   * Get an agent by ID
   */
  getAgent(id: string): Agent | undefined {
    const entry = this.agents.get(id);
    if (entry) {
      entry.lastActivity = new Date();
      return entry.agent;
    }
    return undefined;
  }

  /**
   * Get all agents for a user
   */
  getAgentsByUser(userId: string): Agent[] {
    const ids = this.userAgents.get(userId);
    if (!ids) return [];
    
    return Array.from(ids)
      .map(id => this.agents.get(id)?.agent)
      .filter((a): a is Agent => a !== undefined);
  }

  /**
   * Get all agents for a session
   */
  getAgentsBySession(sessionId: string): Agent[] {
    const ids = this.sessionAgents.get(sessionId);
    if (!ids) return [];
    
    return Array.from(ids)
      .map(id => this.agents.get(id)?.agent)
      .filter((a): a is Agent => a !== undefined);
  }

  /**
   * Get all active agents (not in terminal state)
   */
  getActiveAgents(): Agent[] {
    return Array.from(this.agents.values())
      .filter(e => !this.isTerminal(e.agent.state))
      .map(e => e.agent);
  }

  /**
   * Cancel an agent by ID
   */
  cancelAgent(id: string, reason?: string): boolean {
    const entry = this.agents.get(id);
    if (!entry) return false;
    
    entry.agent.stop(reason);
    entry.lastActivity = new Date();
    return true;
  }

  /**
   * Cancel all agents for a user
   */
  cancelUserAgents(userId: string, reason?: string): number {
    const ids = this.userAgents.get(userId);
    if (!ids) return 0;
    
    let count = 0;
    for (const id of ids) {
      if (this.cancelAgent(id, reason)) {
        count++;
      }
    }
    return count;
  }

  /**
   * Cancel all agents for a session
   */
  cancelSessionAgents(sessionId: string, reason?: string): number {
    const ids = this.sessionAgents.get(sessionId);
    if (!ids) return 0;
    
    let count = 0;
    for (const id of ids) {
      if (this.cancelAgent(id, reason)) {
        count++;
      }
    }
    return count;
  }

  /**
   * Remove an agent from the registry
   */
  removeAgent(id: string): boolean {
    const entry = this.agents.get(id);
    if (!entry) return false;
    
    // Remove from all indexes
    this.agents.delete(id);
    
    const userSet = this.userAgents.get(entry.userId);
    if (userSet) {
      userSet.delete(id);
      if (userSet.size === 0) {
        this.userAgents.delete(entry.userId);
      }
    }
    
    const sessionSet = this.sessionAgents.get(entry.sessionId);
    if (sessionSet) {
      sessionSet.delete(id);
      if (sessionSet.size === 0) {
        this.sessionAgents.delete(entry.sessionId);
      }
    }
    
    return true;
  }

  // ============= Stats & Monitoring =============

  /**
   * Get registry statistics
   */
  getStats(): RegistryStats {
    const byState: Record<AgentState, number> = {
      CREATED: 0,
      PLANNING: 0,
      RUNNING: 0,
      PAUSED: 0,
      COMPLETED: 0,
      ERROR: 0,
      STOPPED: 0,
      TERMINATED: 0,
    };
    
    const byUser: Record<string, number> = {};
    let oldestAge = 0;
    const now = Date.now();
    
    for (const entry of this.agents.values()) {
      byState[entry.agent.state]++;
      byUser[entry.userId] = (byUser[entry.userId] || 0) + 1;
      
      const age = now - entry.createdAt.getTime();
      if (age > oldestAge) {
        oldestAge = age;
      }
    }
    
    return {
      totalAgents: this.agents.size,
      byState,
      byUser,
      oldestAgentAge: oldestAge,
    };
  }

  /**
   * Get agent context for debugging
   */
  getAgentContext(id: string): Readonly<AgentContext> | undefined {
    const agent = this.getAgent(id);
    return agent?.getContext();
  }

  /**
   * List all agent IDs with basic info
   */
  listAgents(): Array<{
    id: string;
    userId: string;
    state: AgentState;
    leadCount: number;
    createdAt: Date;
  }> {
    return Array.from(this.agents.entries()).map(([id, entry]) => ({
      id,
      userId: entry.userId,
      state: entry.agent.state,
      leadCount: entry.agent.leads.length,
      createdAt: entry.createdAt,
    }));
  }

  // ============= Cleanup =============

  /**
   * Clean up stale agents
   */
  cleanup(): void {
    const now = Date.now();
    const toRemove: string[] = [];
    
    for (const [id, entry] of this.agents) {
      // Remove agents that have been inactive and are in terminal state
      const age = now - entry.lastActivity.getTime();
      
      if (age > this.AGENT_TTL_MS && this.isTerminal(entry.agent.state)) {
        toRemove.push(id);
      }
    }
    
    for (const id of toRemove) {
      this.removeAgent(id);
    }
    
    if (toRemove.length > 0) {
      console.log(`[AgentRegistry] Cleaned up ${toRemove.length} stale agents`);
    }
  }

  /**
   * Force cleanup of all agents (for shutdown)
   */
  shutdown(): void {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }
    
    // Stop all active agents
    for (const entry of this.agents.values()) {
      if (!this.isTerminal(entry.agent.state)) {
        entry.agent.stop('shutdown');
      }
    }
    
    this.agents.clear();
    this.userAgents.clear();
    this.sessionAgents.clear();
  }

  // ============= Helpers =============

  private generateId(): string {
    return `agent_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  }

  private isTerminal(state: AgentState): boolean {
    return state === 'STOPPED' || state === 'TERMINATED' || state === 'COMPLETED';
  }
}

// ============= Singleton Export =============

export const AgentRegistry = new AgentRegistryImpl();

export default AgentRegistry;
