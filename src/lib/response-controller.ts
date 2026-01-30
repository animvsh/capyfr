/**
 * Response Controller - Makes AI responses shorter and smarter
 * 
 * Analyzes queries, classifies intent, and enforces response quality guidelines.
 */

// ============= Query Classification =============

export type QueryIntent = 
  | 'quick_lookup'    // "How many...", "What is...", simple facts
  | 'discovery'       // "Find leads...", "Search for...", list results
  | 'explanation'     // "Explain...", "Why...", "How does..."
  | 'action'          // "Create...", "Send...", "Update..."
  | 'conversation';   // Casual chat, follow-ups

export interface QueryAnalysis {
  intent: QueryIntent;
  maxResponseLength: number;      // Character limit
  maxSentences: number;           // Sentence limit
  allowsIntro: boolean;           // Can include greeting/intro
  allowsClosing: boolean;         // Can include sign-off
  showDataOnly: boolean;          // Just show data, no commentary
  formatHint: 'prose' | 'list' | 'table' | 'number';
}

// ============= Intent Detection Patterns =============

const INTENT_PATTERNS: Record<QueryIntent, RegExp[]> = {
  quick_lookup: [
    /^how many/i,
    /^what is the/i,
    /^what's the/i,
    /^when (is|was|did)/i,
    /^where is/i,
    /^who is/i,
    /^is there/i,
    /^are there/i,
    /^does .+ have/i,
    /^can i/i,
    /\?$/,  // Single question mark at end (simple question)
  ],
  discovery: [
    /^find/i,
    /^search/i,
    /^look up/i,
    /^get me/i,
    /^show me/i,
    /^list/i,
    /leads? (for|in|near)/i,
    /businesses? (in|near)/i,
    /companies? (in|near|that)/i,
    /contractors? (in|near)/i,
    /consultants? (in|near)/i,
  ],
  explanation: [
    /^explain/i,
    /^why (is|are|do|does|did)/i,
    /^how (do|does|can|should)/i,
    /^what (are|is) the (difference|reason|purpose)/i,
    /^describe/i,
    /^tell me (about|more)/i,
    /^walk me through/i,
  ],
  action: [
    /^create/i,
    /^add/i,
    /^update/i,
    /^delete/i,
    /^remove/i,
    /^send/i,
    /^export/i,
    /^save/i,
    /^import/i,
    /^generate/i,
    /^make (a|an|me)/i,
  ],
  conversation: [
    /^(hi|hello|hey|thanks|thank you)/i,
    /^(ok|okay|sure|yes|no|yep|nope)/i,
    /^(good|great|nice|cool|awesome)/i,
    /^what do you think/i,
    /^can you help/i,
  ],
};

// ============= Response Limits by Intent =============

const INTENT_LIMITS: Record<QueryIntent, Omit<QueryAnalysis, 'intent'>> = {
  quick_lookup: {
    maxResponseLength: 150,
    maxSentences: 2,
    allowsIntro: false,
    allowsClosing: false,
    showDataOnly: true,
    formatHint: 'number',
  },
  discovery: {
    maxResponseLength: 800,
    maxSentences: 3, // Intro + list (list doesn't count as sentences)
    allowsIntro: false,
    allowsClosing: false,
    showDataOnly: true,
    formatHint: 'list',
  },
  explanation: {
    maxResponseLength: 600,
    maxSentences: 5,
    allowsIntro: false,
    allowsClosing: false,
    showDataOnly: false,
    formatHint: 'prose',
  },
  action: {
    maxResponseLength: 200,
    maxSentences: 2,
    allowsIntro: false,
    allowsClosing: false,
    showDataOnly: true,
    formatHint: 'prose',
  },
  conversation: {
    maxResponseLength: 300,
    maxSentences: 3,
    allowsIntro: true,
    allowsClosing: false,
    showDataOnly: false,
    formatHint: 'prose',
  },
};

// ============= Filler Patterns to Remove =============

const FILLER_PATTERNS: RegExp[] = [
  // Pleasantries
  /^(great|good|excellent|wonderful|fantastic) question[!.]?\s*/i,
  /^that's a (great|good|excellent) question[!.]?\s*/i,
  /^i('d| would) be happy to help[!.]?\s*/i,
  /^i('d| would) love to help[!.]?\s*/i,
  /^absolutely[!,]?\s*/i,
  /^certainly[!,]?\s*/i,
  /^of course[!,]?\s*/i,
  /^sure thing[!,]?\s*/i,
  
  // Transitional fluff
  /^let me (help you with that|look into that|check that for you)[!.]?\s*/i,
  /^let me (search|find|look up)[^.!]*[!.]?\s*/i,
  /^i('ll| will) (search|find|look)[^.!]*[!.]?\s*/i,
  /^based on (my|the) (search|analysis|findings)[,]?\s*/i,
  /^after (searching|looking|analyzing)[^,]*[,]\s*/i,
  
  // Excessive hedging
  /^i think\s+/i,
  /^i believe\s+/i,
  /^it (seems|appears) (that|like)\s+/i,
  
  // Closings to trim
  /\s*let me know if you (need|have|want)[^.!]*[!.]\s*$/i,
  /\s*feel free to ask[^.!]*[!.]\s*$/i,
  /\s*i hope this helps[!.]?\s*$/i,
  /\s*is there anything else[^?]*\?\s*$/i,
  /\s*happy to help (further|more)[!.]?\s*$/i,
];

// ============= Repetition Patterns =============

const REPETITION_INDICATORS = [
  /\bIn summary\b/i,
  /\bTo summarize\b/i,
  /\bAs I mentioned\b/i,
  /\bAs noted (above|earlier)\b/i,
  /\bTo reiterate\b/i,
  /\bIn other words\b/i,
  /\bPut simply\b/i,
  /\bBasically\b/i,
  /\bEssentially\b/i,
];

// ============= Main Functions =============

/**
 * Classify a query to determine response style
 */
export function classifyQuery(query: string): QueryAnalysis {
  const trimmedQuery = query.trim();
  
  // Check patterns in priority order
  for (const intent of ['quick_lookup', 'discovery', 'action', 'explanation', 'conversation'] as QueryIntent[]) {
    const patterns = INTENT_PATTERNS[intent];
    for (const pattern of patterns) {
      if (pattern.test(trimmedQuery)) {
        return {
          intent,
          ...INTENT_LIMITS[intent],
        };
      }
    }
  }
  
  // Default to explanation (middle ground)
  return {
    intent: 'explanation',
    ...INTENT_LIMITS.explanation,
  };
}

/**
 * Strip filler phrases from a response
 */
export function stripFiller(response: string): string {
  let cleaned = response;
  
  for (const pattern of FILLER_PATTERNS) {
    cleaned = cleaned.replace(pattern, '');
  }
  
  return cleaned.trim();
}

/**
 * Detect and remove repetitive content
 */
export function removeRepetition(response: string): string {
  const paragraphs = response.split(/\n\n+/);
  
  // If we detect summary/repetition indicators, likely verbose
  for (const indicator of REPETITION_INDICATORS) {
    const idx = paragraphs.findIndex(p => indicator.test(p));
    if (idx > 0 && idx < paragraphs.length - 1) {
      // Found repetition in middle, truncate there
      return paragraphs.slice(0, idx).join('\n\n');
    }
  }
  
  return response;
}

/**
 * Truncate response to fit within limits
 */
export function truncateToLimit(response: string, analysis: QueryAnalysis): string {
  let result = response;
  
  // Character limit
  if (result.length > analysis.maxResponseLength) {
    // Try to cut at sentence boundary
    const truncated = result.substring(0, analysis.maxResponseLength);
    const lastPeriod = truncated.lastIndexOf('.');
    const lastNewline = truncated.lastIndexOf('\n');
    const cutPoint = Math.max(lastPeriod, lastNewline);
    
    if (cutPoint > analysis.maxResponseLength * 0.6) {
      result = truncated.substring(0, cutPoint + 1);
    } else {
      result = truncated + '...';
    }
  }
  
  // Sentence limit (for prose, not lists)
  if (analysis.formatHint === 'prose') {
    const sentences = result.match(/[^.!?]+[.!?]+/g) || [];
    if (sentences.length > analysis.maxSentences) {
      result = sentences.slice(0, analysis.maxSentences).join(' ');
    }
  }
  
  return result;
}

/**
 * Full post-processing pipeline
 */
export function postProcessResponse(response: string, query: string): string {
  const analysis = classifyQuery(query);
  
  let processed = response;
  
  // 1. Strip filler
  processed = stripFiller(processed);
  
  // 2. Remove intro if not allowed
  if (!analysis.allowsIntro) {
    // Remove common intro patterns that got through
    processed = processed.replace(/^(Here are|Here is|I found)[^:]*:\s*/i, '');
  }
  
  // 3. Remove repetition
  processed = removeRepetition(processed);
  
  // 4. Truncate to limits
  processed = truncateToLimit(processed, analysis);
  
  // 5. Clean up whitespace
  processed = processed.replace(/\n{3,}/g, '\n\n').trim();
  
  return processed;
}

/**
 * Get system prompt additions for concise responses
 */
export function getConcisePromptRules(analysis: QueryAnalysis): string {
  const rules: string[] = [
    'Be extremely concise. Every word must earn its place.',
    'Skip pleasantries - no "Great question!" or "I\'d be happy to help".',
    'Get to the answer immediately.',
    'No filler phrases or unnecessary transitions.',
  ];
  
  switch (analysis.intent) {
    case 'quick_lookup':
      rules.push(
        'Answer in 1-2 sentences max.',
        'Lead with the number or fact.',
        'Only add context if absolutely necessary.'
      );
      break;
    case 'discovery':
      rules.push(
        'Show results immediately as a numbered list.',
        'Format: Name - Company (contact info)',
        'No commentary between results.',
        'Brief summary only: "Found X results" or similar.'
      );
      break;
    case 'explanation':
      rules.push(
        'Keep under 5 sentences.',
        'Use short sentences.',
        'No summaries or repetition - explain once, clearly.'
      );
      break;
    case 'action':
      rules.push(
        'Confirm the action was done in 1-2 sentences.',
        'Include only essential details (ID, status).',
        'No explanations unless something went wrong.'
      );
      break;
    case 'conversation':
      rules.push(
        'Keep it natural but brief.',
        'Match the user\'s energy - casual gets casual.',
        '2-3 sentences max.'
      );
      break;
  }
  
  rules.push(
    `Max response length: ${analysis.maxResponseLength} characters.`,
    'If you\'re about to write "Let me know if..." - stop. Don\'t.'
  );
  
  return rules.join('\n');
}

// ============= Exports =============

export const ResponseController = {
  classifyQuery,
  stripFiller,
  removeRepetition,
  truncateToLimit,
  postProcessResponse,
  getConcisePromptRules,
};

export default ResponseController;
