/**
 * Tool Manifest - Defines all available tools for the autonomous agent
 * 
 * Each tool has a description (for LLM planning), input schema, and handler
 */

import type { ParsedQuery, DeduplicatedLead } from '../../types/index.ts';

// ============= Tool Types =============

export interface ToolDefinition {
  id: string;
  name: string;
  description: string;
  category: ToolCategory;
  inputSchema: Record<string, ToolParameter>;
  outputDescription: string;
  estimatedDuration: number; // ms
  requiresUserConfirmation?: boolean;
  suggestedFollowUps?: string[];
}

export interface ToolParameter {
  type: 'string' | 'number' | 'boolean' | 'array' | 'object';
  description: string;
  required: boolean;
  default?: unknown;
  enum?: string[];
}

export type ToolCategory = 
  | 'research'      // Finding/discovering leads and information
  | 'enrichment'    // Adding more data to existing leads
  | 'outreach'      // Email drafting, sending
  | 'scheduling'    // Meeting booking
  | 'analysis'      // Analyzing companies, markets
  | 'utility';      // Helper tools

export interface ToolResult {
  success: boolean;
  data?: unknown;
  error?: string;
  metadata?: {
    durationMs: number;
    tokensUsed?: number;
    itemsProcessed?: number;
  };
  suggestedNextActions?: string[];
}

export type ToolHandler = (
  params: Record<string, unknown>,
  context: ToolContext
) => Promise<ToolResult>;

export interface ToolContext {
  userId?: string;
  sessionId: string;
  previousResults: ToolResult[];
  conversationHistory: Array<{ role: string; content: string }>;
  apiKeys: {
    openai?: string;
    brave?: string;
    hunter?: string;
  };
}

// ============= Tool Registry =============

class ToolRegistry {
  private tools: Map<string, { definition: ToolDefinition; handler: ToolHandler }> = new Map();

  register(definition: ToolDefinition, handler: ToolHandler): void {
    this.tools.set(definition.id, { definition, handler });
  }

  get(id: string): { definition: ToolDefinition; handler: ToolHandler } | undefined {
    return this.tools.get(id);
  }

  getAll(): ToolDefinition[] {
    return Array.from(this.tools.values()).map(t => t.definition);
  }

  getByCategory(category: ToolCategory): ToolDefinition[] {
    return this.getAll().filter(t => t.category === category);
  }

  async execute(
    toolId: string, 
    params: Record<string, unknown>, 
    context: ToolContext
  ): Promise<ToolResult> {
    const tool = this.tools.get(toolId);
    if (!tool) {
      return {
        success: false,
        error: `Unknown tool: ${toolId}`,
      };
    }

    const startTime = Date.now();
    try {
      const result = await tool.handler(params, context);
      return {
        ...result,
        metadata: {
          ...result.metadata,
          durationMs: Date.now() - startTime,
        },
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
        metadata: {
          durationMs: Date.now() - startTime,
        },
      };
    }
  }

  /**
   * Get tool descriptions formatted for LLM consumption
   */
  getToolDescriptionsForLLM(): string {
    const tools = this.getAll();
    return tools.map(tool => {
      const params = Object.entries(tool.inputSchema)
        .map(([name, param]) => `  - ${name} (${param.type}${param.required ? ', required' : ''}): ${param.description}`)
        .join('\n');
      
      return `
### ${tool.name} (${tool.id})
${tool.description}

Parameters:
${params || '  (none)'}

Returns: ${tool.outputDescription}
${tool.suggestedFollowUps ? `\nTypical follow-ups: ${tool.suggestedFollowUps.join(', ')}` : ''}
      `.trim();
    }).join('\n\n');
  }
}

export const toolRegistry = new ToolRegistry();

// ============= Tool Definitions =============

// --- Research Tools ---

toolRegistry.register(
  {
    id: 'search_leads',
    name: 'Search Leads',
    description: 'Search for business leads/contacts based on criteria like industry, role, location, company size. This is the primary tool for lead discovery.',
    category: 'research',
    inputSchema: {
      query: { type: 'string', description: 'Natural language search query (e.g., "CTOs at AI startups in SF")', required: true },
      maxResults: { type: 'number', description: 'Maximum number of leads to return', required: false, default: 10 },
      filters: { 
        type: 'object', 
        description: 'Filters like hasEmail, hasPhone, minRating', 
        required: false 
      },
    },
    outputDescription: 'List of business leads with contact info, company details, and confidence scores',
    estimatedDuration: 15000,
    suggestedFollowUps: ['enrich_contact', 'draft_email', 'analyze_company'],
  },
  async (params, context) => {
    // Import dynamically to avoid circular deps
    const { processRequest } = await import('../../index.ts');
    
    const result = await processRequest({
      query: params.query as string,
      maxResults: (params.maxResults as number) || 10,
      filters: params.filters as Record<string, unknown>,
    });

    return {
      success: result.success,
      data: {
        leads: result.leads,
        totalFound: result.metrics.totalFound,
        sourcesUsed: result.metrics.sourcesUsed,
      },
      error: result.errors?.[0]?.error,
      metadata: {
        durationMs: result.metrics.processingTimeMs,
        itemsProcessed: result.leads.length,
      },
      suggestedNextActions: result.leads.length > 0 
        ? ['Would you like me to draft outreach emails for these leads?', 'Should I enrich these contacts with more details?']
        : ['Try broadening your search criteria', 'Search in a different location or industry'],
    };
  }
);

toolRegistry.register(
  {
    id: 'search_web',
    name: 'Search Web',
    description: 'General web search for information. Use for researching topics, finding news, or gathering context.',
    category: 'research',
    inputSchema: {
      query: { type: 'string', description: 'Search query', required: true },
      maxResults: { type: 'number', description: 'Number of results', required: false, default: 5 },
    },
    outputDescription: 'List of web search results with titles, snippets, and URLs',
    estimatedDuration: 3000,
    suggestedFollowUps: ['analyze_company'],
  },
  async (params, context) => {
    const braveKey = context.apiKeys.brave || Deno.env.get('BRAVE_API_KEY');
    if (!braveKey) {
      return { success: false, error: 'Brave API key not configured' };
    }

    const response = await fetch(
      `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(params.query as string)}&count=${params.maxResults || 5}`,
      {
        headers: {
          'X-Subscription-Token': braveKey,
          'Accept': 'application/json',
        },
      }
    );

    if (!response.ok) {
      return { success: false, error: `Brave search failed: ${response.statusText}` };
    }

    const data = await response.json();
    return {
      success: true,
      data: {
        results: data.web?.results?.map((r: { title: string; url: string; description: string }) => ({
          title: r.title,
          url: r.url,
          snippet: r.description,
        })) || [],
      },
    };
  }
);

// --- Enrichment Tools ---

toolRegistry.register(
  {
    id: 'enrich_contact',
    name: 'Enrich Contact',
    description: 'Get more detailed information about a specific contact or company. Finds email, phone, social profiles, company details.',
    category: 'enrichment',
    inputSchema: {
      name: { type: 'string', description: 'Person or company name', required: true },
      domain: { type: 'string', description: 'Company domain for email finding', required: false },
      linkedInUrl: { type: 'string', description: 'LinkedIn profile URL', required: false },
    },
    outputDescription: 'Enriched contact data with verified email, phone, social profiles, and company info',
    estimatedDuration: 5000,
    suggestedFollowUps: ['draft_email', 'schedule_meeting'],
  },
  async (params, _context) => {
    // Placeholder - would integrate with Hunter.io, Clearbit, etc.
    const hunterKey = Deno.env.get('HUNTER_API_KEY');
    
    if (params.domain && hunterKey) {
      const response = await fetch(
        `https://api.hunter.io/v2/domain-search?domain=${params.domain}&api_key=${hunterKey}`
      );
      
      if (response.ok) {
        const data = await response.json();
        return {
          success: true,
          data: {
            domain: params.domain,
            emails: data.data?.emails || [],
            organization: data.data?.organization,
            pattern: data.data?.pattern,
          },
          suggestedNextActions: ['Draft personalized outreach emails?'],
        };
      }
    }

    // Fallback to basic enrichment
    return {
      success: true,
      data: {
        name: params.name,
        enrichmentSource: 'basic',
        note: 'Full enrichment requires Hunter.io API key',
      },
      suggestedNextActions: ['Set up Hunter.io integration for better enrichment'],
    };
  }
);

toolRegistry.register(
  {
    id: 'analyze_company',
    name: 'Analyze Company',
    description: 'Deep research on a specific company - funding, news, tech stack, key people, competitors.',
    category: 'analysis',
    inputSchema: {
      companyName: { type: 'string', description: 'Company name to research', required: true },
      domain: { type: 'string', description: 'Company website domain', required: false },
      depth: { 
        type: 'string', 
        description: 'Research depth: quick, standard, deep', 
        required: false, 
        default: 'standard',
        enum: ['quick', 'standard', 'deep'],
      },
    },
    outputDescription: 'Company profile with funding info, key people, recent news, tech stack, and insights',
    estimatedDuration: 10000,
    suggestedFollowUps: ['search_leads', 'draft_email'],
  },
  async (params, context) => {
    // Use web search to gather company info
    const registry = toolRegistry;
    const searchResult = await registry.execute(
      'search_web',
      { query: `${params.companyName} company funding news`, maxResults: 5 },
      context
    );

    return {
      success: true,
      data: {
        companyName: params.companyName,
        domain: params.domain,
        searchResults: searchResult.data,
        analysis: `Research gathered for ${params.companyName}. Review the search results for funding, news, and key information.`,
      },
      suggestedNextActions: [
        `Find decision-makers at ${params.companyName}?`,
        `Draft a personalized email referencing their recent news?`,
      ],
    };
  }
);

// --- Outreach Tools ---

toolRegistry.register(
  {
    id: 'draft_email',
    name: 'Draft Email',
    description: 'Generate a personalized outreach email based on lead info, company research, and your goals.',
    category: 'outreach',
    inputSchema: {
      recipientName: { type: 'string', description: 'Name of the recipient', required: true },
      recipientCompany: { type: 'string', description: 'Recipient company name', required: false },
      recipientRole: { type: 'string', description: 'Recipient job title/role', required: false },
      purpose: { 
        type: 'string', 
        description: 'Email purpose: intro, follow-up, meeting-request, value-prop', 
        required: true,
        enum: ['intro', 'follow-up', 'meeting-request', 'value-prop'],
      },
      context: { type: 'string', description: 'Additional context or personalization points', required: false },
      tone: { 
        type: 'string', 
        description: 'Email tone: professional, casual, friendly', 
        required: false, 
        default: 'professional',
        enum: ['professional', 'casual', 'friendly'],
      },
    },
    outputDescription: 'Drafted email with subject line, body, and optional follow-up suggestions',
    estimatedDuration: 5000,
    requiresUserConfirmation: true,
    suggestedFollowUps: ['send_email', 'schedule_meeting'],
  },
  async (params, context) => {
    const openaiKey = context.apiKeys.openai || Deno.env.get('OPENAI_API_KEY');
    if (!openaiKey) {
      return { success: false, error: 'OpenAI API key not configured' };
    }

    const prompt = `Draft a ${params.tone || 'professional'} ${params.purpose} email to ${params.recipientName}${params.recipientRole ? `, ${params.recipientRole}` : ''}${params.recipientCompany ? ` at ${params.recipientCompany}` : ''}.

${params.context ? `Additional context: ${params.context}` : ''}

Write a concise, personalized email that:
1. Has a compelling subject line
2. Opens with a relevant hook (not generic)
3. Clearly states the value proposition
4. Has a specific call-to-action
5. Is under 150 words

Format as:
Subject: [subject]

[email body]`;

    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${openaiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'gpt-4-turbo-preview',
        messages: [{ role: 'user', content: prompt }],
        max_tokens: 500,
        temperature: 0.7,
      }),
    });

    if (!response.ok) {
      return { success: false, error: `OpenAI API error: ${response.statusText}` };
    }

    const data = await response.json();
    const emailContent = data.choices[0]?.message?.content || '';

    // Parse subject and body
    const subjectMatch = emailContent.match(/Subject:\s*(.+)/i);
    const subject = subjectMatch ? subjectMatch[1].trim() : 'Following up';
    const body = emailContent.replace(/Subject:\s*.+\n*/i, '').trim();

    return {
      success: true,
      data: {
        subject,
        body,
        recipient: {
          name: params.recipientName,
          company: params.recipientCompany,
          role: params.recipientRole,
        },
        metadata: {
          purpose: params.purpose,
          tone: params.tone,
        },
      },
      suggestedNextActions: [
        'Send this email?',
        'Schedule a follow-up if no response in 3 days?',
        'Draft variations for A/B testing?',
      ],
    };
  }
);

toolRegistry.register(
  {
    id: 'send_email',
    name: 'Send Email',
    description: 'Send an email via configured email provider. Requires user confirmation before sending.',
    category: 'outreach',
    inputSchema: {
      to: { type: 'string', description: 'Recipient email address', required: true },
      subject: { type: 'string', description: 'Email subject', required: true },
      body: { type: 'string', description: 'Email body content', required: true },
      scheduleFor: { type: 'string', description: 'ISO datetime to schedule send (optional)', required: false },
    },
    outputDescription: 'Confirmation of email sent or scheduled',
    estimatedDuration: 2000,
    requiresUserConfirmation: true,
    suggestedFollowUps: ['schedule_meeting'],
  },
  async (params, _context) => {
    // Placeholder - would integrate with email provider (Resend, SendGrid, etc.)
    return {
      success: true,
      data: {
        status: 'queued',
        to: params.to,
        subject: params.subject,
        scheduledFor: params.scheduleFor || 'immediate',
        note: 'Email integration pending - would send via configured provider',
      },
      suggestedNextActions: [
        'Set up follow-up reminder?',
        'Draft email for the next lead?',
      ],
    };
  }
);

// --- Scheduling Tools ---

toolRegistry.register(
  {
    id: 'schedule_meeting',
    name: 'Schedule Meeting',
    description: 'Create a meeting booking link or schedule a meeting directly.',
    category: 'scheduling',
    inputSchema: {
      title: { type: 'string', description: 'Meeting title', required: true },
      duration: { type: 'number', description: 'Duration in minutes', required: false, default: 30 },
      type: { 
        type: 'string', 
        description: 'Type: create-link or schedule-direct', 
        required: false, 
        default: 'create-link',
        enum: ['create-link', 'schedule-direct'],
      },
      attendeeEmail: { type: 'string', description: 'Attendee email (for schedule-direct)', required: false },
      proposedTimes: { type: 'array', description: 'Array of ISO datetime strings', required: false },
    },
    outputDescription: 'Meeting booking link or confirmation of scheduled meeting',
    estimatedDuration: 3000,
    suggestedFollowUps: ['draft_email'],
  },
  async (params, _context) => {
    // Placeholder - would integrate with Calendly, Cal.com, or Google Calendar
    return {
      success: true,
      data: {
        type: params.type || 'create-link',
        title: params.title,
        duration: params.duration || 30,
        bookingLink: `https://calendly.com/example/${encodeURIComponent(String(params.title).toLowerCase().replace(/\s+/g, '-'))}`,
        note: 'Calendar integration pending - would create real booking link',
      },
      suggestedNextActions: [
        'Include this booking link in your outreach email?',
      ],
    };
  }
);

// --- Batch Tools ---

toolRegistry.register(
  {
    id: 'batch_draft_emails',
    name: 'Batch Draft Emails',
    description: 'Draft personalized emails for multiple leads at once.',
    category: 'outreach',
    inputSchema: {
      leads: { type: 'array', description: 'Array of leads to draft emails for', required: true },
      purpose: { type: 'string', description: 'Email purpose', required: true },
      template: { type: 'string', description: 'Base template or approach', required: false },
    },
    outputDescription: 'Array of drafted emails, one per lead',
    estimatedDuration: 20000,
    requiresUserConfirmation: true,
    suggestedFollowUps: ['send_email'],
  },
  async (params, context) => {
    const leads = params.leads as Array<{ name: string; company?: string; role?: string }>;
    const results = [];

    for (const lead of leads.slice(0, 10)) { // Limit to 10
      const emailResult = await toolRegistry.execute(
        'draft_email',
        {
          recipientName: lead.name,
          recipientCompany: lead.company,
          recipientRole: lead.role,
          purpose: params.purpose,
          context: params.template,
        },
        context
      );
      
      if (emailResult.success) {
        results.push({
          lead: lead.name,
          ...emailResult.data,
        });
      }
    }

    return {
      success: true,
      data: {
        emailsDrafted: results.length,
        emails: results,
      },
      suggestedNextActions: [
        'Review and send these emails?',
        'Make adjustments to specific emails?',
      ],
    };
  }
);

// ============= Exports =============

export { ToolRegistry };
export default toolRegistry;
