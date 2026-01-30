/**
 * Goal Manager - Tracks active goals across conversation turns
 * 
 * Enables multi-turn memory and continuation of work in progress.
 */

import type { Plan, PlanStep } from './planner.ts';
import type { ToolResult } from './tool-manifest.ts';

// ============= Types =============

export interface Goal {
  id: string;
  description: string;
  plan: Plan;
  status: GoalStatus;
  createdAt: Date;
  updatedAt: Date;
  completedSteps: string[];
  pendingSteps: string[];
  results: ToolResult[];
  metadata: {
    userMessage: string;
    confidence: number;
    totalDuration?: number;
  };
}

export type GoalStatus = 
  | 'planning'     // Creating the plan
  | 'executing'    // Running steps
  | 'paused'       // Waiting for user input
  | 'completed'    // All done
  | 'failed'       // Couldn't complete
  | 'abandoned';   // User moved on

export interface GoalContext {
  activeGoal: Goal | null;
  recentGoals: Goal[];
  lastInteraction: Date;
}

export interface ContinuationDecision {
  shouldContinue: boolean;
  continueGoalId?: string;
  reason: string;
  suggestedAction?: string;
}

// ============= Goal Manager =============

export class GoalManager {
  private goals: Map<string, Goal> = new Map();
  private sessionGoals: Map<string, string[]> = new Map(); // sessionId -> goalIds

  /**
   * Create a new goal from a plan
   */
  createGoal(plan: Plan, sessionId: string, userMessage: string): Goal {
    const goal: Goal = {
      id: crypto.randomUUID(),
      description: plan.goal,
      plan,
      status: 'executing',
      createdAt: new Date(),
      updatedAt: new Date(),
      completedSteps: [],
      pendingSteps: plan.steps.map(s => s.id),
      results: [],
      metadata: {
        userMessage,
        confidence: plan.confidence,
      },
    };

    this.goals.set(goal.id, goal);
    
    const sessionGoalIds = this.sessionGoals.get(sessionId) || [];
    sessionGoalIds.push(goal.id);
    this.sessionGoals.set(sessionId, sessionGoalIds);

    return goal;
  }

  /**
   * Update goal progress
   */
  updateGoalProgress(
    goalId: string,
    stepId: string,
    result: ToolResult
  ): Goal | null {
    const goal = this.goals.get(goalId);
    if (!goal) return null;

    goal.completedSteps.push(stepId);
    goal.pendingSteps = goal.pendingSteps.filter(id => id !== stepId);
    goal.results.push(result);
    goal.updatedAt = new Date();

    // Update status based on progress
    if (goal.pendingSteps.length === 0) {
      goal.status = 'completed';
      goal.metadata.totalDuration = Date.now() - goal.createdAt.getTime();
    }

    return goal;
  }

  /**
   * Mark goal as failed
   */
  failGoal(goalId: string, reason: string): void {
    const goal = this.goals.get(goalId);
    if (goal) {
      goal.status = 'failed';
      goal.updatedAt = new Date();
    }
  }

  /**
   * Pause goal (waiting for user)
   */
  pauseGoal(goalId: string): void {
    const goal = this.goals.get(goalId);
    if (goal) {
      goal.status = 'paused';
      goal.updatedAt = new Date();
    }
  }

  /**
   * Resume a paused goal
   */
  resumeGoal(goalId: string): Goal | null {
    const goal = this.goals.get(goalId);
    if (goal && goal.status === 'paused') {
      goal.status = 'executing';
      goal.updatedAt = new Date();
      return goal;
    }
    return null;
  }

  /**
   * Get goal by ID
   */
  getGoal(goalId: string): Goal | null {
    return this.goals.get(goalId) || null;
  }

  /**
   * Get context for a session
   */
  getSessionContext(sessionId: string): GoalContext {
    const goalIds = this.sessionGoals.get(sessionId) || [];
    const goals = goalIds.map(id => this.goals.get(id)).filter(Boolean) as Goal[];
    
    const activeGoal = goals.find(g => 
      g.status === 'executing' || g.status === 'paused'
    ) || null;

    const recentGoals = goals
      .filter(g => g.status === 'completed' || g.status === 'failed')
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
      .slice(0, 5);

    const lastInteraction = goals.length > 0
      ? new Date(Math.max(...goals.map(g => g.updatedAt.getTime())))
      : new Date();

    return {
      activeGoal,
      recentGoals,
      lastInteraction,
    };
  }

  /**
   * Determine if a new message continues an existing goal or starts fresh
   */
  async analyzeContinuation(
    newMessage: string,
    sessionId: string
  ): Promise<ContinuationDecision> {
    const context = this.getSessionContext(sessionId);
    
    // No active goal - start fresh
    if (!context.activeGoal) {
      // Check if user is referencing recent completed goal
      if (context.recentGoals.length > 0) {
        const referencePatterns = [
          /those (?:leads|contacts|results|emails)/i,
          /the (?:same|previous|last)/i,
          /continue|keep going|more of/i,
          /send (?:it|them|the email)/i,
        ];

        const referencesRecent = referencePatterns.some(p => p.test(newMessage));
        
        if (referencesRecent) {
          const lastGoal = context.recentGoals[0];
          return {
            shouldContinue: false,
            reason: 'User referencing previous work',
            suggestedAction: `Reference results from: ${lastGoal.description}`,
          };
        }
      }

      return {
        shouldContinue: false,
        reason: 'No active goal, starting fresh',
      };
    }

    // There's an active goal - analyze if message continues it
    const activeGoal = context.activeGoal;
    
    // Clear continuation signals
    const continuationSignals = [
      /^(yes|yeah|yep|sure|ok|okay|do it|go ahead|sounds good)/i,
      /continue|proceed|next|keep going/i,
      /send (?:it|them|the email)/i,
      /^(please|can you|could you)/i,
    ];

    // Clear new topic signals  
    const newTopicSignals = [
      /^(?:actually|instead|forget|never ?mind|different)/i,
      /^find .* (?:leads|contacts|people)/i,
      /^search for/i,
      /^what (?:about|if)/i,
    ];

    const isContinuation = continuationSignals.some(p => p.test(newMessage));
    const isNewTopic = newTopicSignals.some(p => p.test(newMessage));

    if (isNewTopic) {
      // User wants something different - abandon current goal
      this.abandonGoal(activeGoal.id);
      return {
        shouldContinue: false,
        reason: 'User starting new topic',
      };
    }

    if (isContinuation || activeGoal.status === 'paused') {
      return {
        shouldContinue: true,
        continueGoalId: activeGoal.id,
        reason: 'Continuing active goal',
        suggestedAction: activeGoal.pendingSteps.length > 0
          ? `Next: ${activeGoal.plan.steps.find(s => s.id === activeGoal.pendingSteps[0])?.description}`
          : 'Goal nearly complete',
      };
    }

    // Ambiguous - could be either
    // Default to continuing if goal is in progress
    if (activeGoal.pendingSteps.length > 0) {
      return {
        shouldContinue: true,
        continueGoalId: activeGoal.id,
        reason: 'Assuming continuation of active goal',
      };
    }

    return {
      shouldContinue: false,
      reason: 'Starting fresh',
    };
  }

  /**
   * Abandon a goal (user moved on)
   */
  abandonGoal(goalId: string): void {
    const goal = this.goals.get(goalId);
    if (goal) {
      goal.status = 'abandoned';
      goal.updatedAt = new Date();
    }
  }

  /**
   * Get suggested next actions based on completed work
   */
  getSuggestedNextActions(sessionId: string): string[] {
    const context = this.getSessionContext(sessionId);
    const suggestions: string[] = [];

    // From active goal results
    if (context.activeGoal) {
      for (const result of context.activeGoal.results) {
        if (result.suggestedNextActions) {
          suggestions.push(...result.suggestedNextActions);
        }
      }
    }

    // From recent completed goals
    for (const goal of context.recentGoals) {
      const lastResult = goal.results[goal.results.length - 1];
      if (lastResult?.suggestedNextActions) {
        suggestions.push(...lastResult.suggestedNextActions);
      }
    }

    // Deduplicate and limit
    return [...new Set(suggestions)].slice(0, 5);
  }

  /**
   * Clean up old goals
   */
  cleanup(maxAgeMs: number = 3600000): void {
    const cutoff = Date.now() - maxAgeMs;
    
    for (const [id, goal] of this.goals) {
      if (goal.updatedAt.getTime() < cutoff && 
          (goal.status === 'completed' || goal.status === 'failed' || goal.status === 'abandoned')) {
        this.goals.delete(id);
      }
    }

    // Clean up session references
    for (const [sessionId, goalIds] of this.sessionGoals) {
      const validIds = goalIds.filter(id => this.goals.has(id));
      if (validIds.length === 0) {
        this.sessionGoals.delete(sessionId);
      } else {
        this.sessionGoals.set(sessionId, validIds);
      }
    }
  }

  /**
   * Serialize goal context for response
   */
  serializeContext(sessionId: string): Record<string, unknown> {
    const context = this.getSessionContext(sessionId);
    
    return {
      hasActiveGoal: !!context.activeGoal,
      activeGoal: context.activeGoal ? {
        id: context.activeGoal.id,
        description: context.activeGoal.description,
        status: context.activeGoal.status,
        progress: {
          completed: context.activeGoal.completedSteps.length,
          pending: context.activeGoal.pendingSteps.length,
        },
      } : null,
      recentGoals: context.recentGoals.map(g => ({
        id: g.id,
        description: g.description,
        status: g.status,
        completedAt: g.updatedAt,
      })),
      suggestedActions: this.getSuggestedNextActions(sessionId),
    };
  }
}

// ============= Singleton Instance =============

let goalManagerInstance: GoalManager | null = null;

export function getGoalManager(): GoalManager {
  if (!goalManagerInstance) {
    goalManagerInstance = new GoalManager();
  }
  return goalManagerInstance;
}

export default GoalManager;
