/**
 * Product Context - CapyWeb ICP and Product Information
 * 
 * This file provides the AI chat with full context about what CapyWeb is,
 * who it's for, and what problems it solves. This enables the chat to:
 * 1. Answer questions about the product
 * 2. Understand the user's context
 * 3. Provide relevant suggestions
 */

// ============= Product Information =============

export const PRODUCT = {
  name: 'CapyWeb',
  tagline: 'AI-Powered Lead Discovery Platform',
  description: `CapyWeb is an intelligent lead discovery platform that helps sales teams and businesses 
find high-quality leads from multiple data sources. Using AI-powered search, it aggregates and 
deduplicates business information from Google, Yelp, Yellow Pages, LinkedIn, and more to provide 
comprehensive prospect data including contact information, ratings, and business details.`,
  
  // Core capabilities
  capabilities: [
    'Multi-source lead discovery (Google Maps, Yelp, Yellow Pages, LinkedIn, BBB)',
    'AI-powered query understanding (natural language search)',
    'Lead deduplication and enrichment',
    'Contact information extraction (email, phone)',
    'Business rating and review aggregation',
    'Campaign management for ongoing lead generation',
    'ICP (Ideal Customer Profile) targeting',
    'Email integration for outreach',
    'Calendar booking for meetings',
    'Export to CSV/JSON',
  ],

  // Key features
  features: {
    leadDiscovery: {
      name: 'Lead Discovery',
      description: 'Find businesses and decision-makers using natural language queries',
      examples: [
        'Find plumbers in Miami',
        'Restaurant owners in Austin, TX',
        'Tech startups in San Francisco',
        'Dentists with good reviews in Chicago',
      ],
    },
    campaigns: {
      name: 'Campaign Management',
      description: 'Set up automated lead generation campaigns with goals and targeting',
      examples: [
        'Create campaign to find 100 restaurant owners in NYC',
        'Start campaign for plumbers in Florida with email required',
      ],
    },
    emailOutreach: {
      name: 'Email Integration',
      description: 'Send emails to leads and manage your inbox',
      examples: [
        'Send email to john@example.com about meeting tomorrow',
        'Check my inbox',
        'Search emails for invoice',
      ],
    },
    icpTargeting: {
      name: 'ICP Targeting',
      description: 'Define your ideal customer profile for better targeting',
      examples: [
        'My ICP is restaurant owners in urban areas with 10+ employees',
        'Target small business owners in the healthcare industry',
      ],
    },
  },

  // How it works
  howItWorks: [
    '1. User enters a natural language query (e.g., "plumbers in Miami")',
    '2. AI parses the query to understand intent, business type, and location',
    '3. System searches multiple data sources simultaneously',
    '4. Results are deduplicated and enriched with contact info',
    '5. User can email leads, book meetings, or export data',
  ],
};

// ============= Ideal Customer Profile =============

export const ICP = {
  // Primary target customers
  primarySegments: [
    {
      name: 'Sales Development Representatives (SDRs)',
      title: ['SDR', 'Sales Development Rep', 'Business Development Rep', 'BDR'],
      painPoints: [
        'Spending hours manually researching prospects',
        'Low quality leads from outdated databases',
        'Missing contact information',
        'Difficulty finding decision-makers',
      ],
      valueProps: [
        'Save 10+ hours per week on prospecting',
        'Higher quality leads with verified contact info',
        'Find decision-makers directly',
      ],
    },
    {
      name: 'Small Business Owners',
      title: ['Owner', 'Founder', 'CEO', 'Managing Director'],
      painPoints: [
        'Limited budget for expensive lead databases',
        'No dedicated sales team',
        'Need local business leads',
        'Time constraints on prospecting',
      ],
      valueProps: [
        'Affordable lead generation',
        'Self-service platform',
        'Local business focus',
        'Quick to use',
      ],
    },
    {
      name: 'Marketing Agencies',
      title: ['Marketing Manager', 'Agency Owner', 'Account Manager'],
      painPoints: [
        'Finding leads for multiple client industries',
        'Scaling lead generation across campaigns',
        'Need verified business data',
      ],
      valueProps: [
        'Multi-industry search',
        'Campaign management',
        'Bulk export capabilities',
      ],
    },
    {
      name: 'Freelance Consultants',
      title: ['Consultant', 'Freelancer', 'Independent Contractor'],
      painPoints: [
        'Building a client pipeline',
        'Finding businesses that need their services',
        'Limited prospecting budget',
      ],
      valueProps: [
        'Find ideal clients quickly',
        'Target by business type and location',
        'Affordable pricing',
      ],
    },
  ],

  // Industries served
  industriesServed: [
    'Home Services (plumbers, electricians, HVAC, landscaping)',
    'Healthcare (dentists, doctors, clinics)',
    'Legal Services (lawyers, law firms)',
    'Food & Hospitality (restaurants, cafes, bars)',
    'Professional Services (accountants, consultants)',
    'Retail (stores, boutiques)',
    'Fitness & Wellness (gyms, spas, salons)',
    'Real Estate (agents, property managers)',
    'Technology (startups, tech companies)',
    'Construction (contractors, builders)',
  ],

  // Company characteristics
  companyFit: {
    size: ['Solo entrepreneur', '2-10 employees', '11-50 employees', '51-200 employees'],
    revenue: ['$0-$100K', '$100K-$1M', '$1M-$10M'],
    techSavviness: 'Low to Medium (simple interface, no technical setup)',
    salesProcess: ['Outbound sales', 'Cold outreach', 'Local B2B sales'],
  },

  // Use cases
  useCases: [
    {
      scenario: 'Local Service Business Prospecting',
      example: 'A marketing agency needs to find 500 dentists in Texas for a client',
      solution: 'Create a campaign targeting dentists in major Texas cities, export leads with emails',
    },
    {
      scenario: 'Restaurant Supplier Sales',
      example: 'A food supplier wants to find new restaurant customers in their delivery area',
      solution: 'Search for restaurants in specific zip codes, filter by rating for established businesses',
    },
    {
      scenario: 'Freelance Consultant Outreach',
      example: 'An IT consultant wants to find small businesses that might need tech help',
      solution: 'Search for businesses by type in their local area, reach out via email',
    },
    {
      scenario: 'Event Venue Lead Gen',
      example: 'A catering company wants to partner with event venues',
      solution: 'Find event venues, conference centers, and hotels in target locations',
    },
  ],
};

// ============= Competitive Positioning =============

export const POSITIONING = {
  competitors: [
    { name: 'ZoomInfo', positioning: 'Enterprise, expensive, B2B focused' },
    { name: 'Apollo.io', positioning: 'Mid-market, chrome extension, B2B' },
    { name: 'Hunter.io', positioning: 'Email finding only' },
    { name: 'Lead411', positioning: 'Sales intelligence, intent data' },
    { name: 'Seamless.AI', positioning: 'Real-time search, B2B' },
  ],
  
  differentiators: [
    'Multi-source aggregation (not just one database)',
    'Local business focus (B2B2C, not just B2B)',
    'AI-powered natural language queries',
    'Affordable for small businesses',
    'No contracts or minimums',
    'Real-time search (not stale databases)',
    'Campaign management built-in',
  ],

  positioningStatement: `CapyWeb is for sales teams and small businesses who need to find local business 
leads quickly and affordably. Unlike expensive enterprise databases or single-source tools, CapyWeb 
aggregates data from multiple sources in real-time using AI, providing higher quality leads at a 
fraction of the cost.`,
};

// ============= Chat Context Builder =============

/**
 * Build a context string for the AI to understand the product
 */
export function buildProductContext(): string {
  return `
# CapyWeb Product Context

## What is CapyWeb?
${PRODUCT.description}

## Key Capabilities
${PRODUCT.capabilities.map(c => `- ${c}`).join('\n')}

## How It Works
${PRODUCT.howItWorks.join('\n')}

## Who Uses CapyWeb?
${ICP.primarySegments.map(s => `- ${s.name}: ${s.valueProps[0]}`).join('\n')}

## Industries Served
${ICP.industriesServed.slice(0, 5).join(', ')}, and more.

## Key Differentiators
${POSITIONING.differentiators.slice(0, 4).join(', ')}.

## Example Queries Users Ask
- "Find plumbers in Miami"
- "Restaurant owners in Austin TX"
- "Dentists with good reviews in Chicago"
- "Create campaign to find 100 lawyers in New York"
- "Show me my campaigns"
- "Export leads from my campaign"
`.trim();
}

/**
 * Get context for a specific topic
 */
export function getContextForTopic(topic: string): string | null {
  const lower = topic.toLowerCase();
  
  if (lower.includes('feature') || lower.includes('capability')) {
    return `CapyWeb Features:\n${Object.values(PRODUCT.features).map(f => 
      `- ${f.name}: ${f.description}`
    ).join('\n')}`;
  }
  
  if (lower.includes('icp') || lower.includes('customer') || lower.includes('who')) {
    return `CapyWeb serves:\n${ICP.primarySegments.map(s => 
      `- ${s.name}: ${s.painPoints[0]}`
    ).join('\n')}`;
  }
  
  if (lower.includes('competitor') || lower.includes('vs') || lower.includes('compare')) {
    return `CapyWeb vs Competitors:\n${POSITIONING.competitors.map(c => 
      `- ${c.name}: ${c.positioning}`
    ).join('\n')}\n\nCapyWeb differentiates by: ${POSITIONING.differentiators.slice(0, 3).join(', ')}`;
  }
  
  if (lower.includes('industry') || lower.includes('vertical')) {
    return `Industries CapyWeb serves:\n${ICP.industriesServed.join(', ')}`;
  }
  
  if (lower.includes('use case') || lower.includes('example')) {
    return `Example use cases:\n${ICP.useCases.map(u => 
      `- ${u.scenario}: ${u.example}`
    ).join('\n')}`;
  }
  
  return null;
}

/**
 * Check if message is asking about the product itself
 */
export function isProductQuery(message: string): boolean {
  const lower = message.toLowerCase();
  const productKeywords = [
    'what is capyweb', 'what does capyweb', 'how does capyweb',
    'capyweb features', 'capyweb capabilities', 'tell me about capyweb',
    'what can you do', 'what can capyweb do', 'how do i use',
    'getting started', 'help me understand', 'what is this',
    'who is this for', 'who uses', 'pricing', 'cost',
    'vs', 'compare', 'competitor', 'alternative',
    'industries', 'verticals', 'use cases',
  ];
  
  return productKeywords.some(kw => lower.includes(kw));
}

/**
 * Generate a product-related response
 */
export function generateProductResponse(message: string): string | null {
  if (!isProductQuery(message)) return null;
  
  const lower = message.toLowerCase();
  
  // What is CapyWeb
  if (lower.includes('what is') || lower.includes('what does') || lower.includes('tell me about')) {
    return `🦫 **CapyWeb** is an AI-powered lead discovery platform.

${PRODUCT.description}

**Key Features:**
${PRODUCT.capabilities.slice(0, 5).map(c => `• ${c}`).join('\n')}

**Try it out!** Just type something like:
• "Find plumbers in Miami"
• "Restaurant owners in Austin"
• "Create campaign to find dentists in Chicago"`;
  }
  
  // How to use
  if (lower.includes('how do i') || lower.includes('how to') || lower.includes('getting started')) {
    return `🚀 **Getting Started with CapyWeb**

${PRODUCT.howItWorks.join('\n')}

**Example commands:**
• \`find [business type] in [location]\` - Discover leads
• \`create campaign [name] to find [query]\` - Set up automated lead gen
• \`list campaigns\` - See your campaigns
• \`send email to [email] about [topic]\` - Send outreach

Try: "Find plumbers in Miami" to see it in action!`;
  }
  
  // Who is it for
  if (lower.includes('who') || lower.includes('for')) {
    return `👥 **Who Uses CapyWeb?**

${ICP.primarySegments.map(s => `**${s.name}**\n• Pain: ${s.painPoints[0]}\n• Value: ${s.valueProps[0]}`).join('\n\n')}

**Industries Served:**
${ICP.industriesServed.slice(0, 8).join(', ')}`;
  }
  
  // What can it do
  if (lower.includes('what can') || lower.includes('capabilities') || lower.includes('features')) {
    return `✨ **CapyWeb Capabilities**

${Object.values(PRODUCT.features).map(f => 
  `**${f.name}**\n${f.description}\n_Examples: ${f.examples.slice(0, 2).join(', ')}_`
).join('\n\n')}`;
  }
  
  // Competitors
  if (lower.includes('vs') || lower.includes('compare') || lower.includes('competitor') || lower.includes('alternative')) {
    return `⚔️ **How CapyWeb Compares**

${POSITIONING.positioningStatement}

**Key Differentiators:**
${POSITIONING.differentiators.map(d => `• ${d}`).join('\n')}

**Compared to:**
${POSITIONING.competitors.map(c => `• ${c.name}: ${c.positioning}`).join('\n')}`;
  }
  
  // Default product info
  return `🦫 **CapyWeb** - ${PRODUCT.tagline}

${PRODUCT.description.split('\n')[0]}

Type "what can CapyWeb do" for features, or just try: "Find plumbers in Miami"`;
}

export default {
  PRODUCT,
  ICP,
  POSITIONING,
  buildProductContext,
  getContextForTopic,
  isProductQuery,
  generateProductResponse,
};
