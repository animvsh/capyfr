/**
 * Router - Routes chat requests to the appropriate handler
 */

import type { ChatRequest, ChatMessage, StreamEvent, StatusType } from './types.ts';
import { CapyBrain } from './brain/reasoning-loop.ts';
import { parseQuery, getIntentDescription } from './intents.ts';
import { 
  getCampaignChatHandler, 
  parseCampaignCommand, 
  isICPCommand 
} from './campaign/index.ts';
import { 
  sendEmail, 
  fetchEmails, 
  searchEmails, 
  getEmailStatus,
  type SendEmailParams,
  type FetchEmailsParams,
} from './brain/sources/email.ts';
import {
  isProductQuery,
  generateProductResponse,
  buildProductContext,
  PRODUCT,
  ICP,
} from './product-context.ts';

// ============= Router =============

export interface RouterResponse {
  success: boolean;
  message?: string;
  data?: unknown;
  error?: string;
}

// ============= Email Handlers =============

/**
 * Check if this is an email-related command
 */
function isEmailRelated(message: string): boolean {
  const lower = message.toLowerCase().trim();
  const emailKeywords = [
    'send email', 'write email', 'compose email', 'draft email',
    'read email', 'check email', 'show email', 'get email', 'fetch email',
    'my inbox', 'my mail', 'my emails', 'unread email',
    'search email', 'find email', 'emails from',
  ];
  return emailKeywords.some(kw => lower.includes(kw)) || 
         lower.startsWith('inbox') ||
         lower.match(/email\s+to\s+[\w\.\-]+@/) !== null;
}

/**
 * Parse email send command
 * Examples:
 * - "send email to john@example.com about meeting tomorrow"
 * - "email john@example.com subject: Hello body: Hi there"
 * - "compose email to alice@test.com with subject Project Update"
 */
function parseEmailSendCommand(message: string): SendEmailParams | null {
  // Extract email address
  const emailMatch = message.match(/(?:to\s+)?([\w\.\-\+]+@[\w\.\-]+\.\w+)/i);
  if (!emailMatch) return null;
  
  const to = emailMatch[1];
  let remaining = message.replace(emailMatch[0], '').trim();
  
  // Try to extract subject
  let subject = '';
  let body = '';
  
  // Pattern: "subject: X body: Y" or "subject X body Y"
  const subjectBodyMatch = remaining.match(/(?:subject:?\s*)([^]*?)(?:\s+body:?\s*)([^]*)/i);
  if (subjectBodyMatch) {
    subject = subjectBodyMatch[1].trim();
    body = subjectBodyMatch[2].trim();
  } else {
    // Pattern: "about X" or just the text after email
    const aboutMatch = remaining.match(/(?:about|regarding|re:?)\s+(.+)/i);
    if (aboutMatch) {
      subject = aboutMatch[1].trim();
    } else {
      // Use remaining as subject
      remaining = remaining.replace(/^(?:send|write|compose|draft|email)\s*/i, '');
      remaining = remaining.replace(/^(?:an?\s+)?(?:email|message)\s*/i, '');
      subject = remaining.trim();
    }
  }
  
  // Clean up subject
  subject = subject.replace(/^(?:with\s+)?(?:subject:?\s*)/i, '').trim();
  
  if (!subject) {
    subject = '(no subject)';
  }
  
  return { to, subject, body: body || `This email was sent via Capy Chat.` };
}

/**
 * Parse email fetch/read command
 */
function parseEmailFetchCommand(message: string): FetchEmailsParams {
  const lower = message.toLowerCase();
  const params: FetchEmailsParams = { limit: 10 };
  
  // Check for unread only
  if (lower.includes('unread') || lower.includes('new')) {
    params.unreadOnly = true;
  }
  
  // Check for limit
  const limitMatch = lower.match(/(?:last|recent|top)\s+(\d+)/);
  if (limitMatch) {
    params.limit = parseInt(limitMatch[1]);
  }
  
  // Check for from filter
  const fromMatch = message.match(/from\s+([\w\.\-\+]+@[\w\.\-]+\.\w+)/i);
  if (fromMatch) {
    params.from = fromMatch[1];
  }
  
  // Check for search query
  const searchMatch = message.match(/(?:about|containing|with)\s+"?([^"]+)"?/i);
  if (searchMatch) {
    params.search = searchMatch[1].trim();
  }
  
  return params;
}

/**
 * Handle email-related commands
 */
async function handleEmailCommand(message: string): Promise<RouterResponse> {
  const parsed = parseQuery(message);
  const status = getEmailStatus();
  
  // Send email
  if (parsed.intent === 'send_email') {
    if (!status.canSend) {
      return {
        success: false,
        message: `📧 Email sending is not configured.\n\n**To enable email sending, set one of these in Supabase Edge Function secrets:**\n• RESEND_API_KEY (recommended)\n• SENDGRID_API_KEY\n• NYLAS_API_KEY + NYLAS_GRANT_ID\n\n**Also set:**\n• EMAIL_FROM - Your verified sending email address`,
      };
    }
    
    const emailParams = parseEmailSendCommand(message);
    if (!emailParams) {
      return {
        success: false,
        message: `📧 I couldn't parse your email request. Try:\n• "send email to john@example.com about meeting tomorrow"\n• "email alice@test.com subject: Hello body: Hi there"`,
      };
    }
    
    const result = await sendEmail(emailParams);
    
    if (result.success) {
      return {
        success: true,
        message: `✅ Email sent successfully!\n\n**To:** ${emailParams.to}\n**Subject:** ${emailParams.subject}\n**Message ID:** ${result.messageId}`,
        data: { emailSent: true, messageId: result.messageId, to: emailParams.to },
      };
    } else {
      return {
        success: false,
        message: `❌ Failed to send email: ${result.error}`,
      };
    }
  }
  
  // Read/fetch emails
  if (parsed.intent === 'read_emails') {
    if (!status.canRead) {
      return {
        success: false,
        message: `📬 Email reading is not configured.\n\n**To enable email reading, set one of these in Supabase Edge Function secrets:**\n• NYLAS_API_KEY + NYLAS_GRANT_ID (recommended)\n• GMAIL_CLIENT_ID + GMAIL_CLIENT_SECRET + GMAIL_REFRESH_TOKEN`,
      };
    }
    
    const fetchParams = parseEmailFetchCommand(message);
    const result = await fetchEmails(fetchParams);
    
    if (!result.success) {
      return {
        success: false,
        message: `❌ Failed to fetch emails: ${result.error}`,
      };
    }
    
    if (result.emails.length === 0) {
      return {
        success: true,
        message: fetchParams.unreadOnly 
          ? '📭 No unread emails in your inbox.' 
          : '📭 No emails found matching your criteria.',
        data: { emails: [], total: 0 },
      };
    }
    
    // Format email list
    const emailSummary = result.emails.map((email, i) => {
      const readStatus = email.isRead ? '' : '🔵 ';
      const date = email.date ? email.date.toLocaleDateString() : '';
      const from = email.from.split('<')[0].trim() || email.from;
      return `${i + 1}. ${readStatus}**${email.subject}**\n   From: ${from} • ${date}\n   ${email.body.slice(0, 100)}${email.body.length > 100 ? '...' : ''}`;
    }).join('\n\n');
    
    return {
      success: true,
      message: `📬 **Your Emails** (${result.emails.length}${result.total ? ` of ${result.total}` : ''}):\n\n${emailSummary}`,
      data: { emails: result.emails, total: result.total },
    };
  }
  
  // Search emails
  if (parsed.intent === 'search_emails') {
    if (!status.canRead) {
      return {
        success: false,
        message: `📬 Email search requires email reading to be configured.\n\n**Set one of these in Supabase Edge Function secrets:**\n• NYLAS_API_KEY + NYLAS_GRANT_ID\n• GMAIL_CLIENT_ID + GMAIL_CLIENT_SECRET + GMAIL_REFRESH_TOKEN`,
      };
    }
    
    // Extract search query
    const searchQuery = message
      .replace(/^(?:search|find)\s+(?:in\s+)?(?:my\s+)?(?:emails?|inbox|mail)\s*/i, '')
      .replace(/^(?:for|about|containing)\s*/i, '')
      .trim();
    
    if (!searchQuery) {
      return {
        success: false,
        message: `🔍 Please specify what to search for. Examples:\n• "search emails for invoice"\n• "find emails from john@example.com"\n• "emails about project update"`,
      };
    }
    
    const result = await searchEmails(searchQuery);
    
    if (!result.success) {
      return {
        success: false,
        message: `❌ Failed to search emails: ${result.error}`,
      };
    }
    
    if (result.emails.length === 0) {
      return {
        success: true,
        message: `🔍 No emails found matching "${searchQuery}"`,
        data: { emails: [], query: searchQuery },
      };
    }
    
    const emailSummary = result.emails.map((email, i) => {
      const from = email.from.split('<')[0].trim() || email.from;
      const date = email.date ? email.date.toLocaleDateString() : '';
      return `${i + 1}. **${email.subject}**\n   From: ${from} • ${date}`;
    }).join('\n\n');
    
    return {
      success: true,
      message: `🔍 **Search Results for "${searchQuery}"** (${result.emails.length} found):\n\n${emailSummary}`,
      data: { emails: result.emails, query: searchQuery },
    };
  }
  
  return {
    success: false,
    message: 'Unknown email command',
  };
}

/**
 * Check if this message is a campaign-related command
 */
function isCampaignRelated(message: string): boolean {
  const lower = message.toLowerCase().trim();
  
  // Check for explicit campaign commands
  if (parseCampaignCommand(message)) return true;
  
  // Check for ICP commands
  if (isICPCommand(message)) return true;
  
  // Check for campaign-related keywords
  const campaignKeywords = [
    'campaign', 'campaigns',
    'create campaign', 'start campaign', 'stop campaign',
    'list campaign', 'show campaign', 'my campaign',
    'pause campaign', 'resume campaign', 'delete campaign',
    'export leads', 'campaign status', 'campaign leads',
  ];
  
  return campaignKeywords.some(kw => lower.includes(kw));
}

/**
 * Route a chat request and return a response
 */
export async function routeRequest(request: ChatRequest): Promise<RouterResponse> {
  const { message, userId, sessionId } = request;
  
  // First, check if this is a product-related question (about CapyWeb itself)
  if (isProductQuery(message)) {
    const productResponse = generateProductResponse(message);
    if (productResponse) {
      return {
        success: true,
        message: productResponse,
        data: { 
          type: 'product_info',
          product: PRODUCT.name,
          icp: ICP.primarySegments.map(s => s.name),
        },
      };
    }
  }
  
  // Check if this is an email-related command
  if (isEmailRelated(message)) {
    return await handleEmailCommand(message);
  }
  
  // Check if this is a campaign-related command
  if (isCampaignRelated(message)) {
    const handler = getCampaignChatHandler();
    const result = await handler.handleMessage(userId, sessionId, message);
    
    if (result.handled) {
      return {
        success: true,
        message: result.response,
        data: result.data,
      };
    }
  }
  
  // Parse the query to determine intent
  const parsed = parseQuery(message);
  
  // Check if this is a discovery/prospecting query
  if (isDiscoveryIntent(parsed.intent)) {
    // Use the brain for intelligent investigation
    const results = await runInvestigation(message, userId, sessionId);
    return results;
  }
  
  // For non-discovery queries, return a helpful response with product context
  const emailStatus = getEmailStatus();
  const emailNote = emailStatus.canSend || emailStatus.canRead 
    ? `\n\n📧 **Email commands:**\n• "check my inbox" or "read my emails"\n• "send email to john@example.com about ..."\n• "search emails for invoice"`
    : '';
  
  return {
    success: true,
    message: `🦫 **CapyWeb** - AI-Powered Lead Discovery

I understood your query as: ${getIntentDescription(parsed.intent)}

**What I can help with:**
• **Find Leads**: "find plumbers in Miami", "restaurant owners in Austin TX"
• **Create Campaigns**: "create campaign to find 100 dentists in Chicago"
• **Manage Campaigns**: "list campaigns", "start/pause/stop campaign [name]"
• **Learn About CapyWeb**: "what is CapyWeb", "what can you do", "who is this for"${emailNote}

💡 Try: "Find plumbers in Miami" to see lead discovery in action!`,
    data: {
      intent: parsed.intent,
      productContext: buildProductContext(),
    },
  };
}

/**
 * Route a chat request with streaming
 */
export async function* routeRequestStreaming(
  request: ChatRequest
): AsyncGenerator<StreamEvent> {
  const { message, userId, sessionId } = request;
  
  // Parse the query to determine intent
  const parsed = parseQuery(message);
  
  yield {
    type: 'status',
    data: { 
      intent: parsed.intent,
      description: getIntentDescription(parsed.intent),
    },
    timestamp: Date.now(),
  };
  
  // Check if this is a discovery/prospecting query
  if (isDiscoveryIntent(parsed.intent)) {
    // Use the brain for intelligent investigation with streaming
    yield* runInvestigationStreaming(message, userId, sessionId);
    return;
  }
  
  // For non-discovery queries, return a simple response
  yield {
    type: 'complete',
    data: {
      message: `I understood your query as: ${getIntentDescription(parsed.intent)}. For prospecting queries like "find restaurant owners in Austin", I'll investigate multiple sources and find leads for you.`,
    },
    timestamp: Date.now(),
  };
}

/**
 * Check if intent requires brain investigation
 */
function isDiscoveryIntent(intent: string): boolean {
  return [
    'discover_businesses',
    'discover_people',
    'find_owners',
    'find_by_role',
    'general_search',
  ].includes(intent);
}

/**
 * Run brain investigation (non-streaming)
 */
async function runInvestigation(
  query: string,
  userId: string,
  sessionId: string
): Promise<RouterResponse> {
  const events: StreamEvent[] = [];
  
  const emit = (type: StatusType, message: string, data?: Record<string, unknown>) => {
    events.push({
      type: type === 'complete' || type === 'error' ? type : 'status',
      data: { type, message, ...data },
      timestamp: Date.now(),
    });
  };
  
  const brain = new CapyBrain(userId, sessionId, emit);
  
  try {
    const results = await brain.investigate(query);
    const parsed = parseQuery(query);
    
    // Return in capyweb-compatible format for frontend compatibility
    return {
      success: results.success,
      data: {
        query: parsed,
        leads: results.leads,
        pagination: {
          total: results.totalFound,
          limit: 50,
          offset: 0,
          hasMore: false,
        },
        metrics: {
          totalFound: results.totalFound,
          afterDedup: results.totalFound,
          sourcesUsed: results.sourcesTried,
          processingTimeMs: results.duration,
        },
        // Also include original capy-chat fields for backwards compatibility
        totalFound: results.totalFound,
        sourcesTried: results.sourcesTried,
        reasoning: results.reasoning,
        duration: results.duration,
        confidence: results.confidence,
        warnings: results.warnings,
        events,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Investigation failed',
      data: { events },
    };
  }
}

/**
 * Run brain investigation with streaming
 */
async function* runInvestigationStreaming(
  query: string,
  userId: string,
  sessionId: string
): AsyncGenerator<StreamEvent> {
  const eventQueue: StreamEvent[] = [];
  let resolveNext: (() => void) | null = null;
  
  const emit = (type: StatusType, message: string, data?: Record<string, unknown>) => {
    const event: StreamEvent = {
      type: type as StreamEvent['type'],
      data: { message, ...data },
      timestamp: Date.now(),
    };
    eventQueue.push(event);
    if (resolveNext) {
      resolveNext();
      resolveNext = null;
    }
  };
  
  const brain = new CapyBrain(userId, sessionId, emit);
  
  // Start investigation in background
  const investigationPromise = brain.investigate(query);
  let completed = false;
  
  investigationPromise.then(results => {
    // Add final results
    eventQueue.push({
      type: 'complete',
      data: {
        leads: results.leads,
        totalFound: results.totalFound,
        sourcesTried: results.sourcesTried,
        reasoning: results.reasoning,
        duration: results.duration,
        confidence: results.confidence,
      },
      timestamp: Date.now(),
    });
    completed = true;
    if (resolveNext) {
      resolveNext();
      resolveNext = null;
    }
  }).catch(error => {
    eventQueue.push({
      type: 'error',
      data: { message: error instanceof Error ? error.message : 'Investigation failed' },
      timestamp: Date.now(),
    });
    completed = true;
    if (resolveNext) {
      resolveNext();
      resolveNext = null;
    }
  });
  
  // Yield events as they come
  while (!completed || eventQueue.length > 0) {
    if (eventQueue.length > 0) {
      const event = eventQueue.shift()!;
      yield event;
      
      // Also yield individual leads as they're found
      if (event.type === 'observing' && event.data) {
        const data = event.data as Record<string, unknown>;
        if (data.count && (data.count as number) > 0) {
          // Lead found event is implicit in observing
        }
      }
    } else if (!completed) {
      // Wait for next event
      await new Promise<void>(resolve => {
        resolveNext = resolve;
        // Timeout to prevent hanging
        setTimeout(resolve, 100);
      });
    }
  }
}

export default {
  routeRequest,
  routeRequestStreaming,
};
