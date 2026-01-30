/**
 * Example usage of the response quality system
 */

import { 
  classifyQuery, 
  postProcessResponse,
  buildSystemPrompt,
  getConciseInstructions,
} from '../src/lib/index.ts';
import { formatLeadResults } from '../supabase/functions/capyweb/agents/lead-agent.ts';

// ============= Example 1: Query Classification =============

console.log('=== Query Classification ===\n');

const queries = [
  'How many plumbers are in San Jose?',
  'Find IT consultants in Santa Cruz',
  'Explain how lead scoring works',
  'Export leads to CSV',
  'Thanks!',
];

queries.forEach(query => {
  const analysis = classifyQuery(query);
  console.log(`Query: "${query}"`);
  console.log(`  Intent: ${analysis.intent}`);
  console.log(`  Max length: ${analysis.maxResponseLength} chars`);
  console.log(`  Max sentences: ${analysis.maxSentences}`);
  console.log(`  Format: ${analysis.formatHint}`);
  console.log('');
});

// ============= Example 2: Response Post-Processing =============

console.log('=== Response Post-Processing ===\n');

const verboseResponse = `Great question! I'd be happy to help you find IT consultants in Santa Cruz. Let me search through our databases and find some relevant leads for you. 

Based on my search, I found several promising prospects that might be a good fit for your needs:

1. John Smith - TechSolutions
2. Jane Doe - CodeCraft  
3. Bob Wilson - DevPro

I hope this helps! Let me know if you need anything else or if you'd like me to search for more specific criteria.`;

const query = 'Find IT consultants in Santa Cruz';
const processed = postProcessResponse(verboseResponse, query);

console.log('Original (verbose):');
console.log(verboseResponse);
console.log('\n---\n');
console.log('Processed (concise):');
console.log(processed);

// ============= Example 3: Building System Prompts =============

console.log('\n=== Dynamic System Prompt ===\n');

const systemPrompt = buildSystemPrompt('How many leads do we have?');
console.log('System prompt for quick lookup query:');
console.log(systemPrompt.substring(0, 500) + '...');

// ============= Example 4: Formatting Lead Results =============

console.log('\n=== Lead Formatting ===\n');

const mockLeads = [
  {
    id: '1',
    name: 'John Smith',
    email: 'john@techsol.com',
    phone: '(831) 555-0123',
    categories: ['IT Consulting'],
    city: 'Santa Cruz',
    source: 'yelp',
    sourceUrl: 'https://yelp.com/biz/techsol',
    confidence: 0.9,
    extractedAt: new Date(),
    sources: ['yelp', 'google'],
    mergedFrom: ['lead1', 'lead2'],
  },
  {
    id: '2',
    name: 'Jane Doe',
    email: 'jane@codecraft.io',
    phone: '(831) 555-0456',
    categories: ['Software Development'],
    city: 'Santa Cruz',
    source: 'google',
    sourceUrl: 'https://google.com/maps/...',
    confidence: 0.85,
    extractedAt: new Date(),
    sources: ['google'],
    mergedFrom: ['lead3'],
  },
];

const mockQuery = {
  industry: 'technology',
  businessType: 'IT consultants',
  location: { city: 'Santa Cruz', state: 'CA', country: 'USA' },
  modifiers: [],
  intent: 'b2b' as const,
  rawQuery: 'Find IT consultants in Santa Cruz',
};

const formatted = formatLeadResults(mockLeads as any, mockQuery);
console.log(formatted);

// ============= Example 5: Integration Pattern =============

console.log('\n=== Integration Pattern ===\n');

/**
 * Example of how to integrate with an existing chat endpoint
 */
async function handleChatMessage(userMessage: string): Promise<string> {
  // 1. Classify the query
  const analysis = classifyQuery(userMessage);
  
  // 2. Build appropriate system prompt
  const systemPrompt = buildSystemPrompt(userMessage);
  
  // 3. Call your AI (pseudo-code)
  // const rawResponse = await callOpenAI(systemPrompt, userMessage);
  const rawResponse = "This would be the AI response";
  
  // 4. Post-process for quality
  const finalResponse = postProcessResponse(rawResponse, userMessage);
  
  return finalResponse;
}

console.log('Integration pattern:');
console.log('1. classifyQuery(message) → get intent & limits');
console.log('2. buildSystemPrompt(message) → get optimized prompt');
console.log('3. Call AI with prompt');
console.log('4. postProcessResponse(response, message) → clean output');

// ============= Example 6: Adding to Existing Prompts =============

console.log('\n=== Quick Add to Existing System ===\n');

const existingPrompt = "You are a helpful assistant for lead discovery.";
const enhanced = existingPrompt + '\n\n' + getConciseInstructions();

console.log('Enhanced prompt:');
console.log(enhanced);
