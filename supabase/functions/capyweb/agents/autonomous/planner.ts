/**
 * Planner - LLM-based planning layer for the autonomous agent
 * 
 * Interprets user goals, generates multi-step plans, and adapts based on observations.
 */

import { toolRegistry, type ToolDefinition, type ToolResult } from './tool-manifest.ts';
import type { AgentState } from './agent-loop.ts';

// ============= Types =============

export interface PlanStep {
  id: string;
  toolId: string;
  toolName: string;
  description: string;
  parameters: Record<string, unknown>;
  dependsOn: string[];
  reasoning: string;
}

export interface Plan {
  goal: string;
  interpretation: string;
  steps: PlanStep[];
  estimatedDuration: number;
  confidence: number;
  alternatives?: string[];
}

export interface PlannerConfig {
  model: string;
  apiKey: string;
  maxSteps: number;
  temperature: number;
}

const DEFAULT_CONFIG: PlannerConfig = {
  model: 'gpt-4-turbo-preview',
  apiKey: '',
  maxSteps: 5,
  temperature: 0.3,
};

// ============= Planner Class =============

export class Planner {
  private config: PlannerConfig;

  constructor(config: Partial<PlannerConfig> = {}) {
    this.config = {
      ...DEFAULT_CONFIG,
      ...config,
      apiKey: config.apiKey || Deno.env.get('OPENAI_API_KEY') || '',
    };
  }

  /**
   * Create an initial plan from user message
   */
  async createPlan(userMessage: string, conversationHistory: Array<{ role: string; content: string }> = []): Promise<Plan> {
    const toolDescriptions = toolRegistry.getToolDescriptionsForLLM();
    
    const systemPrompt = `You are a planning assistant for an AI sales agent called Capy. Your job is to interpret user goals and create actionable multi-step plans using available tools.

## Available Tools

${toolDescriptions}

## Instructions

Given the user's message, create a plan that:
1. Interprets their goal clearly
2. Breaks it into concrete steps using the available tools
3. Orders steps logically (dependencies first)
4. Keeps it focused (max ${this.config.maxSteps} steps)

If the request is simple (single tool), still format it as a plan with one step.
If the request is ambiguous, make reasonable assumptions and note them.
If the request cannot be fulfilled with available tools, explain what's missing.

## Response Format (JSON)

{
  "goal": "Clear statement of what user wants to achieve",
  "interpretation": "Your understanding of what they need and any assumptions",
  "steps": [
    {
      "id": "step_1",
      "toolId": "search_leads",
      "toolName": "Search Leads", 
      "description": "What this step accomplishes",
      "parameters": { "query": "...", ... },
      "dependsOn": [],
      "reasoning": "Why this step is needed"
    }
  ],
  "estimatedDuration": 15000,
  "confidence": 0.9,
  "alternatives": ["Optional alternative approaches"]
}

Respond ONLY with valid JSON, no markdown code blocks.`;

    const messages = [
      { role: 'system', content: systemPrompt },
      ...conversationHistory.slice(-4), // Keep recent context
      { role: 'user', content: userMessage },
    ];

    const response = await this.callLLM(messages);
    
    try {
      // Clean up response (remove markdown code blocks if present)
      let cleaned = response.trim();
      if (cleaned.startsWith('```json')) {
        cleaned = cleaned.slice(7);
      }
      if (cleaned.startsWith('```')) {
        cleaned = cleaned.slice(3);
      }
      if (cleaned.endsWith('```')) {
        cleaned = cleaned.slice(0, -3);
      }
      
      const plan = JSON.parse(cleaned.trim()) as Plan;
      
      // Validate plan steps against actual tools
      plan.steps = plan.steps.filter(step => {
        const tool = toolRegistry.get(step.toolId);
        if (!tool) {
          console.warn(`Unknown tool in plan: ${step.toolId}`);
          return false;
        }
        return true;
      });

      return plan;
    } catch (error) {
      console.error('Failed to parse plan:', error, response);
      // Fallback to a simple search if we can't parse
      return this.createFallbackPlan(userMessage);
    }
  }

  /**
   * Adapt plan based on step results
   */
  async adaptPlan(
    currentState: AgentState,
    lastResult: ToolResult
  ): Promise<{ 
    shouldContinue: boolean; 
    nextStepIndex?: number;
    revisedSteps?: PlanStep[];
    reasoning: string;
  }> {
    // If we've completed all steps, check if goal is met
    if (currentState.currentStepIndex >= currentState.plan.steps.length) {
      return {
        shouldContinue: false,
        reasoning: 'All planned steps completed',
      };
    }

    // If last step failed, decide whether to retry, skip, or abort
    if (!lastResult.success) {
      const failedStep = currentState.plan.steps[currentState.currentStepIndex - 1];
      
      // Simple heuristic: skip non-critical steps, abort on critical ones
      const criticalTools = ['search_leads']; // Core tools that must work
      
      if (criticalTools.includes(failedStep?.toolId)) {
        return {
          shouldContinue: false,
          reasoning: `Critical step "${failedStep?.toolName}" failed: ${lastResult.error}`,
        };
      }

      // Skip and continue
      return {
        shouldContinue: true,
        nextStepIndex: currentState.currentStepIndex,
        reasoning: `Skipping failed step "${failedStep?.toolName}" and continuing`,
      };
    }

    // Check if we should add more steps based on results
    const suggestions = lastResult.suggestedNextActions || [];
    
    // For now, continue with the plan as-is
    return {
      shouldContinue: true,
      nextStepIndex: currentState.currentStepIndex,
      reasoning: 'Continuing with planned steps',
    };
  }

  /**
   * Decide the next action based on current state
   */
  async planNextAction(state: AgentState): Promise<PlanStep | null> {
    if (state.currentStepIndex >= state.plan.steps.length) {
      return null;
    }

    const nextStep = state.plan.steps[state.currentStepIndex];
    
    // Check dependencies
    const unmetDeps = nextStep.dependsOn.filter(depId => {
      const depStep = state.plan.steps.find(s => s.id === depId);
      return depStep && !state.completedSteps.includes(depStep.id);
    });

    if (unmetDeps.length > 0) {
      console.warn(`Step ${nextStep.id} has unmet dependencies:`, unmetDeps);
      // In a real implementation, we'd reorder or wait
    }

    // Resolve parameter references from previous results
    const resolvedParams = this.resolveParameters(nextStep.parameters, state);

    return {
      ...nextStep,
      parameters: resolvedParams,
    };
  }

  /**
   * Check if the overall goal is complete
   */
  async checkGoalComplete(state: AgentState): Promise<{
    isComplete: boolean;
    reasoning: string;
    suggestedNextGoals?: string[];
  }> {
    // Simple heuristic: goal is complete when all steps are done
    if (state.currentStepIndex >= state.plan.steps.length) {
      // Gather suggestions from all results
      const suggestions = state.results
        .flatMap(r => r.suggestedNextActions || [])
        .filter((s, i, arr) => arr.indexOf(s) === i); // Unique

      return {
        isComplete: true,
        reasoning: `Completed ${state.completedSteps.length} steps successfully`,
        suggestedNextGoals: suggestions.slice(0, 3),
      };
    }

    // Check if we've hit a terminal state (too many failures, timeout, etc.)
    const failedSteps = state.results.filter(r => !r.success).length;
    if (failedSteps >= 3) {
      return {
        isComplete: true,
        reasoning: 'Too many failed steps, stopping execution',
      };
    }

    return {
      isComplete: false,
      reasoning: `${state.plan.steps.length - state.currentStepIndex} steps remaining`,
    };
  }

  /**
   * Generate a natural language summary of results
   */
  async summarizeResults(state: AgentState): Promise<string> {
    const successfulSteps = state.results.filter(r => r.success);
    const failedSteps = state.results.filter(r => !r.success);

    // Build context from results
    let resultsContext = '';
    for (let i = 0; i < state.plan.steps.length; i++) {
      const step = state.plan.steps[i];
      const result = state.results[i];
      if (result) {
        resultsContext += `\n\n### ${step.toolName}\n`;
        resultsContext += result.success 
          ? `Success: ${JSON.stringify(result.data, null, 2).slice(0, 500)}...`
          : `Failed: ${result.error}`;
      }
    }

    const prompt = `Summarize the results of this AI agent's work for the user. Be concise and actionable.

## User's Goal
${state.plan.goal}

## What Was Done
${state.plan.steps.map(s => `- ${s.description}`).join('\n')}

## Results
${resultsContext}

## Instructions
Write a brief, friendly summary that:
1. States what was accomplished
2. Highlights key findings/numbers
3. Suggests 1-2 natural next steps
4. Is under 150 words

Don't be robotic. Be helpful like a good assistant.`;

    return await this.callLLM([
      { role: 'user', content: prompt },
    ]);
  }

  /**
   * Resolve parameter references to actual values from previous results
   */
  private resolveParameters(
    params: Record<string, unknown>,
    state: AgentState
  ): Record<string, unknown> {
    const resolved: Record<string, unknown> = {};

    for (const [key, value] of Object.entries(params)) {
      if (typeof value === 'string' && value.startsWith('$')) {
        // Reference format: $step_1.data.leads
        const [stepRef, ...path] = value.slice(1).split('.');
        const stepIndex = state.plan.steps.findIndex(s => s.id === stepRef);
        
        if (stepIndex >= 0 && state.results[stepIndex]) {
          let result: unknown = state.results[stepIndex];
          for (const p of path) {
            result = (result as Record<string, unknown>)?.[p];
          }
          resolved[key] = result;
          continue;
        }
      }
      resolved[key] = value;
    }

    return resolved;
  }

  /**
   * Create a simple fallback plan when parsing fails
   */
  private createFallbackPlan(userMessage: string): Plan {
    // Check if it looks like a search request
    const searchKeywords = ['find', 'search', 'get', 'look for', 'discover', 'leads', 'contacts', 'people'];
    const isSearchRequest = searchKeywords.some(kw => userMessage.toLowerCase().includes(kw));

    if (isSearchRequest) {
      return {
        goal: userMessage,
        interpretation: 'Searching for leads based on your query',
        steps: [{
          id: 'step_1',
          toolId: 'search_leads',
          toolName: 'Search Leads',
          description: 'Search for leads matching your criteria',
          parameters: { query: userMessage, maxResults: 10 },
          dependsOn: [],
          reasoning: 'Direct search based on user query',
        }],
        estimatedDuration: 15000,
        confidence: 0.7,
      };
    }

    // Generic web search fallback
    return {
      goal: userMessage,
      interpretation: 'Gathering information to help with your request',
      steps: [{
        id: 'step_1',
        toolId: 'search_web',
        toolName: 'Search Web',
        description: 'Search for relevant information',
        parameters: { query: userMessage, maxResults: 5 },
        dependsOn: [],
        reasoning: 'Fallback to web search for general queries',
      }],
      estimatedDuration: 3000,
      confidence: 0.5,
    };
  }

  /**
   * Call the LLM API
   */
  private async callLLM(messages: Array<{ role: string; content: string }>): Promise<string> {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${this.config.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: this.config.model,
        messages,
        max_tokens: 1000,
        temperature: this.config.temperature,
      }),
    });

    if (!response.ok) {
      throw new Error(`LLM API error: ${response.statusText}`);
    }

    const data = await response.json();
    return data.choices[0]?.message?.content || '';
  }
}

// ============= Factory =============

export function createPlanner(config?: Partial<PlannerConfig>): Planner {
  return new Planner(config);
}

export default Planner;
