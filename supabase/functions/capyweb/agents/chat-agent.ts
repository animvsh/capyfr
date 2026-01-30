/**
 * Chat Agent - Handles conversational interactions with concise, smart responses
 */

import { 
  ResponseController,
  classifyQuery,
  postProcessResponse,
  QueryAnalysis,
} from '../../../../src/lib/response-controller.ts';
import { buildSystemPrompt, getConciseInstructions } from '../../../../src/lib/ai/prompts.ts';

// ============= Types =============

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export interface ChatResponse {
  message: string;
  analysis: QueryAnalysis;
  processingTimeMs: number;
}

export interface ChatAgentConfig {
  model?: string;
  apiKey?: string;
  maxTokens?: number;
  temperature?: number;
}

// ============= Chat Agent =============

export class ChatAgent {
  private config: Required<ChatAgentConfig>;
  
  constructor(config: ChatAgentConfig = {}) {
    this.config = {
      model: config.model || 'gpt-4-turbo-preview',
      apiKey: config.apiKey || Deno.env.get('OPENAI_API_KEY') || '',
      maxTokens: config.maxTokens || 500,  // Keep responses short
      temperature: config.temperature || 0.3,  // More focused responses
    };
  }
  
  /**
   * Process a user message and generate a response
   */
  async chat(
    userMessage: string, 
    conversationHistory: ChatMessage[] = []
  ): Promise<ChatResponse> {
    const startTime = Date.now();
    
    // Analyze the query
    const analysis = classifyQuery(userMessage);
    
    // Build the system prompt
    const systemPrompt = buildSystemPrompt(userMessage);
    
    // Prepare messages
    const messages: ChatMessage[] = [
      { role: 'system', content: systemPrompt },
      ...conversationHistory.slice(-6), // Keep last 3 exchanges
      { role: 'user', content: userMessage },
    ];
    
    // Call the AI (you'd implement this based on your provider)
    let rawResponse = await this.callAI(messages, analysis);
    
    // Post-process to ensure conciseness
    const processedResponse = postProcessResponse(rawResponse, userMessage);
    
    return {
      message: processedResponse,
      analysis,
      processingTimeMs: Date.now() - startTime,
    };
  }
  
  /**
   * Call the AI provider - implement based on your setup
   */
  private async callAI(messages: ChatMessage[], analysis: QueryAnalysis): Promise<string> {
    // Adjust max tokens based on query type
    const maxTokens = this.getMaxTokensForIntent(analysis);
    
    // This is a placeholder - implement with your AI provider
    // Example for OpenAI:
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${this.config.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: this.config.model,
        messages: messages.map(m => ({ role: m.role, content: m.content })),
        max_tokens: maxTokens,
        temperature: this.config.temperature,
      }),
    });
    
    if (!response.ok) {
      throw new Error(`AI API error: ${response.statusText}`);
    }
    
    const data = await response.json();
    return data.choices[0]?.message?.content || '';
  }
  
  /**
   * Get appropriate max tokens for query type
   */
  private getMaxTokensForIntent(analysis: QueryAnalysis): number {
    // Rough estimate: 1 token ≈ 4 characters
    const charLimit = analysis.maxResponseLength;
    const tokenEstimate = Math.ceil(charLimit / 4) + 50; // Add buffer for formatting
    
    return Math.min(tokenEstimate, this.config.maxTokens);
  }
}

// ============= Factory Function =============

export function createChatAgent(config?: ChatAgentConfig): ChatAgent {
  return new ChatAgent(config);
}

// ============= Quick Response Helper =============

/**
 * Process a single message without maintaining state
 */
export async function quickResponse(
  message: string, 
  config?: ChatAgentConfig
): Promise<string> {
  const agent = createChatAgent(config);
  const response = await agent.chat(message);
  return response.message;
}

// ============= Exports =============

export default ChatAgent;
