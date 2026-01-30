/**
 * Tests for Response Controller
 */

import { 
  classifyQuery, 
  stripFiller, 
  removeRepetition,
  truncateToLimit,
  postProcessResponse,
  QueryIntent,
} from '../response-controller.ts';

// ============= Query Classification Tests =============

describe('classifyQuery', () => {
  const testCases: Array<{ query: string; expectedIntent: QueryIntent }> = [
    // Quick lookup
    { query: 'How many plumbers in SF?', expectedIntent: 'quick_lookup' },
    { query: 'What is the average rating?', expectedIntent: 'quick_lookup' },
    { query: 'When was this lead added?', expectedIntent: 'quick_lookup' },
    { query: 'Is there an email?', expectedIntent: 'quick_lookup' },
    
    // Discovery
    { query: 'Find IT consultants in Santa Cruz', expectedIntent: 'discovery' },
    { query: 'Search for restaurants in Oakland', expectedIntent: 'discovery' },
    { query: 'Get me leads for contractors', expectedIntent: 'discovery' },
    { query: 'Show me businesses in downtown', expectedIntent: 'discovery' },
    { query: 'List all leads in California', expectedIntent: 'discovery' },
    
    // Explanation
    { query: 'Explain how lead scoring works', expectedIntent: 'explanation' },
    { query: 'Why is this lead ranked high?', expectedIntent: 'explanation' },
    { query: 'How do I export leads?', expectedIntent: 'explanation' },
    { query: 'Tell me about this company', expectedIntent: 'explanation' },
    
    // Action
    { query: 'Create a new list', expectedIntent: 'action' },
    { query: 'Add this to favorites', expectedIntent: 'action' },
    { query: 'Delete the duplicate', expectedIntent: 'action' },
    { query: 'Export to CSV', expectedIntent: 'action' },
    { query: 'Send email to selected', expectedIntent: 'action' },
    
    // Conversation
    { query: 'Hi there', expectedIntent: 'conversation' },
    { query: 'Thanks for the help', expectedIntent: 'conversation' },
    { query: 'Ok got it', expectedIntent: 'conversation' },
  ];
  
  testCases.forEach(({ query, expectedIntent }) => {
    test(`classifies "${query}" as ${expectedIntent}`, () => {
      const result = classifyQuery(query);
      expect(result.intent).toBe(expectedIntent);
    });
  });
  
  test('quick_lookup has short limits', () => {
    const result = classifyQuery('How many leads?');
    expect(result.maxResponseLength).toBeLessThanOrEqual(200);
    expect(result.maxSentences).toBeLessThanOrEqual(2);
    expect(result.allowsIntro).toBe(false);
  });
  
  test('discovery shows data only', () => {
    const result = classifyQuery('Find contractors in LA');
    expect(result.showDataOnly).toBe(true);
    expect(result.formatHint).toBe('list');
  });
});

// ============= Filler Stripping Tests =============

describe('stripFiller', () => {
  const fillerTests = [
    {
      input: "Great question! Here are the results.",
      expected: "Here are the results.",
    },
    {
      input: "I'd be happy to help! The answer is 42.",
      expected: "The answer is 42.",
    },
    {
      input: "Certainly! Let me help you with that. Here's what I found.",
      expected: "Here's what I found.",
    },
    {
      input: "Here are your results. Let me know if you need anything else!",
      expected: "Here are your results.",
    },
    {
      input: "Found 15 leads. I hope this helps!",
      expected: "Found 15 leads.",
    },
    {
      input: "Based on my search, I found 10 results.",
      expected: "I found 10 results.",
    },
    {
      input: "Absolutely! Of course! Here's the answer.",
      expected: "Here's the answer.",
    },
  ];
  
  fillerTests.forEach(({ input, expected }) => {
    test(`strips filler from "${input.substring(0, 30)}..."`, () => {
      const result = stripFiller(input);
      expect(result).toBe(expected);
    });
  });
  
  test('leaves clean responses unchanged', () => {
    const clean = "Found 23 plumbers in San Jose.";
    expect(stripFiller(clean)).toBe(clean);
  });
});

// ============= Repetition Removal Tests =============

describe('removeRepetition', () => {
  test('removes "in summary" sections', () => {
    const input = `Here are the results.

First item details.

In summary, here are the results again.

More repetition.`;
    
    const result = removeRepetition(input);
    expect(result).not.toContain('In summary');
    expect(result).toContain('First item details');
  });
  
  test('removes "to summarize" sections', () => {
    const input = `The answer is 42.

To summarize, the answer is 42.`;
    
    const result = removeRepetition(input);
    expect(result).not.toContain('To summarize');
  });
  
  test('keeps content without repetition markers', () => {
    const input = `Found 15 leads.

1. John Smith
2. Jane Doe`;
    
    const result = removeRepetition(input);
    expect(result).toBe(input);
  });
});

// ============= Truncation Tests =============

describe('truncateToLimit', () => {
  test('truncates long responses at sentence boundary', () => {
    const analysis = {
      intent: 'quick_lookup' as QueryIntent,
      maxResponseLength: 50,
      maxSentences: 2,
      allowsIntro: false,
      allowsClosing: false,
      showDataOnly: true,
      formatHint: 'prose' as const,
    };
    
    const input = "This is sentence one. This is sentence two. This is sentence three.";
    const result = truncateToLimit(input, analysis);
    
    expect(result.length).toBeLessThanOrEqual(55); // Allow small buffer
  });
  
  test('respects sentence limit for prose', () => {
    const analysis = {
      intent: 'explanation' as QueryIntent,
      maxResponseLength: 1000,
      maxSentences: 2,
      allowsIntro: false,
      allowsClosing: false,
      showDataOnly: false,
      formatHint: 'prose' as const,
    };
    
    const input = "First. Second. Third. Fourth.";
    const result = truncateToLimit(input, analysis);
    
    // Should only have 2 sentences
    const sentences = result.match(/[^.!?]+[.!?]+/g) || [];
    expect(sentences.length).toBeLessThanOrEqual(2);
  });
  
  test('does not sentence-limit lists', () => {
    const analysis = {
      intent: 'discovery' as QueryIntent,
      maxResponseLength: 1000,
      maxSentences: 2,
      allowsIntro: false,
      allowsClosing: false,
      showDataOnly: true,
      formatHint: 'list' as const,
    };
    
    const input = "Found 5 results.\n1. First\n2. Second\n3. Third";
    const result = truncateToLimit(input, analysis);
    
    expect(result).toBe(input); // Lists should not be sentence-limited
  });
});

// ============= Full Pipeline Tests =============

describe('postProcessResponse', () => {
  test('full pipeline on verbose response', () => {
    const query = 'How many plumbers in SF?';
    const verbose = "Great question! I'd be happy to help you find plumbers. Based on my search, I found 23 plumbers in San Francisco. I hope this helps! Let me know if you need anything else.";
    
    const result = postProcessResponse(verbose, query);
    
    expect(result).not.toContain('Great question');
    expect(result).not.toContain("I'd be happy");
    expect(result).not.toContain('I hope this helps');
    expect(result).not.toContain('Let me know');
    expect(result).toContain('23');
    expect(result).toContain('plumber');
    expect(result.length).toBeLessThan(verbose.length);
  });
  
  test('preserves concise responses', () => {
    const query = 'Find restaurants in Oakland';
    const concise = "Found 15 restaurants in Oakland.\n\n1. **Chez Panisse**\n2. **Commis**";
    
    const result = postProcessResponse(concise, query);
    
    expect(result).toContain('Found 15');
    expect(result).toContain('Chez Panisse');
  });
});

// ============= Run tests =============

// If using Deno
if (typeof Deno !== 'undefined') {
  // Deno test runner will pick these up
} else {
  // Jest/Node would run these automatically
}
