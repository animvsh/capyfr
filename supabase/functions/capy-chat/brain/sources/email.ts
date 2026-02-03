/**
 * Email Source - Send and read emails via API providers
 * 
 * Supported providers:
 * - Resend (RESEND_API_KEY) - Sending
 * - SendGrid (SENDGRID_API_KEY) - Sending  
 * - Gmail API (GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN) - Reading
 * - Nylas (NYLAS_API_KEY, NYLAS_GRANT_ID) - Reading + Sending
 */

export interface EmailMessage {
  id?: string;
  from: string;
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  body: string;
  htmlBody?: string;
  date?: Date;
  threadId?: string;
  labels?: string[];
  isRead?: boolean;
  hasAttachments?: boolean;
}

export interface SendEmailParams {
  to: string | string[];
  subject: string;
  body: string;
  htmlBody?: string;
  cc?: string[];
  bcc?: string[];
  replyTo?: string;
}

export interface FetchEmailsParams {
  folder?: string; // inbox, sent, drafts, etc.
  limit?: number;
  unreadOnly?: boolean;
  search?: string;
  from?: string;
  after?: Date;
  before?: Date;
}

export interface EmailResult {
  success: boolean;
  messageId?: string;
  error?: string;
}

export interface EmailListResult {
  success: boolean;
  emails: EmailMessage[];
  total?: number;
  error?: string;
}

// ============= Provider Detection =============

type EmailProvider = 'resend' | 'sendgrid' | 'nylas' | 'gmail' | 'none';

function detectSendProvider(): EmailProvider {
  if (Deno.env.get('RESEND_API_KEY')) return 'resend';
  if (Deno.env.get('SENDGRID_API_KEY')) return 'sendgrid';
  if (Deno.env.get('NYLAS_API_KEY') && Deno.env.get('NYLAS_GRANT_ID')) return 'nylas';
  return 'none';
}

function detectReadProvider(): EmailProvider {
  if (Deno.env.get('NYLAS_API_KEY') && Deno.env.get('NYLAS_GRANT_ID')) return 'nylas';
  if (Deno.env.get('GMAIL_REFRESH_TOKEN')) return 'gmail';
  return 'none';
}

// ============= Send Email =============

export async function sendEmail(params: SendEmailParams): Promise<EmailResult> {
  const provider = detectSendProvider();
  
  switch (provider) {
    case 'resend':
      return sendViaResend(params);
    case 'sendgrid':
      return sendViaSendGrid(params);
    case 'nylas':
      return sendViaNylas(params);
    default:
      return { 
        success: false, 
        error: 'No email provider configured. Set RESEND_API_KEY, SENDGRID_API_KEY, or NYLAS_API_KEY + NYLAS_GRANT_ID' 
      };
  }
}

async function sendViaResend(params: SendEmailParams): Promise<EmailResult> {
  const apiKey = Deno.env.get('RESEND_API_KEY')!;
  const fromEmail = Deno.env.get('EMAIL_FROM') || 'noreply@example.com';
  
  const to = Array.isArray(params.to) ? params.to : [params.to];
  
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to,
        cc: params.cc,
        bcc: params.bcc,
        reply_to: params.replyTo,
        subject: params.subject,
        text: params.body,
        html: params.htmlBody,
      }),
    });
    
    if (!response.ok) {
      const error = await response.json();
      return { success: false, error: error.message || `Resend error: ${response.status}` };
    }
    
    const result = await response.json();
    return { success: true, messageId: result.id };
    
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Failed to send email' };
  }
}

async function sendViaSendGrid(params: SendEmailParams): Promise<EmailResult> {
  const apiKey = Deno.env.get('SENDGRID_API_KEY')!;
  const fromEmail = Deno.env.get('EMAIL_FROM') || 'noreply@example.com';
  
  const to = Array.isArray(params.to) ? params.to : [params.to];
  
  try {
    const response = await fetch('https://api.sendgrid.com/v3/mail/send', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        personalizations: [{
          to: to.map(email => ({ email })),
          cc: params.cc?.map(email => ({ email })),
          bcc: params.bcc?.map(email => ({ email })),
        }],
        from: { email: fromEmail },
        reply_to: params.replyTo ? { email: params.replyTo } : undefined,
        subject: params.subject,
        content: [
          { type: 'text/plain', value: params.body },
          ...(params.htmlBody ? [{ type: 'text/html', value: params.htmlBody }] : []),
        ],
      }),
    });
    
    if (!response.ok) {
      const error = await response.text();
      return { success: false, error: `SendGrid error: ${error}` };
    }
    
    // SendGrid returns 202 with no body on success
    const messageId = response.headers.get('X-Message-Id');
    return { success: true, messageId: messageId || 'sent' };
    
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Failed to send email' };
  }
}

async function sendViaNylas(params: SendEmailParams): Promise<EmailResult> {
  const apiKey = Deno.env.get('NYLAS_API_KEY')!;
  const grantId = Deno.env.get('NYLAS_GRANT_ID')!;
  
  const to = Array.isArray(params.to) ? params.to : [params.to];
  
  try {
    const response = await fetch(`https://api.us.nylas.com/v3/grants/${grantId}/messages/send`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        to: to.map(email => ({ email })),
        cc: params.cc?.map(email => ({ email })),
        bcc: params.bcc?.map(email => ({ email })),
        reply_to: params.replyTo ? [{ email: params.replyTo }] : undefined,
        subject: params.subject,
        body: params.htmlBody || params.body,
      }),
    });
    
    if (!response.ok) {
      const error = await response.json();
      return { success: false, error: error.message || `Nylas error: ${response.status}` };
    }
    
    const result = await response.json();
    return { success: true, messageId: result.data?.id };
    
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Failed to send email' };
  }
}

// ============= Read Emails =============

export async function fetchEmails(params: FetchEmailsParams = {}): Promise<EmailListResult> {
  const provider = detectReadProvider();
  
  switch (provider) {
    case 'nylas':
      return fetchViaNylas(params);
    case 'gmail':
      return fetchViaGmail(params);
    default:
      return { 
        success: false, 
        emails: [],
        error: 'No email read provider configured. Set NYLAS_API_KEY + NYLAS_GRANT_ID, or GMAIL_REFRESH_TOKEN' 
      };
  }
}

async function fetchViaNylas(params: FetchEmailsParams): Promise<EmailListResult> {
  const apiKey = Deno.env.get('NYLAS_API_KEY')!;
  const grantId = Deno.env.get('NYLAS_GRANT_ID')!;
  
  try {
    const queryParams = new URLSearchParams();
    queryParams.set('limit', String(params.limit || 20));
    
    if (params.unreadOnly) {
      queryParams.set('unread', 'true');
    }
    if (params.search) {
      queryParams.set('search_query_native', params.search);
    }
    if (params.from) {
      queryParams.set('from', params.from);
    }
    if (params.folder && params.folder !== 'inbox') {
      queryParams.set('in', params.folder);
    }
    if (params.after) {
      queryParams.set('received_after', String(Math.floor(params.after.getTime() / 1000)));
    }
    if (params.before) {
      queryParams.set('received_before', String(Math.floor(params.before.getTime() / 1000)));
    }
    
    const response = await fetch(
      `https://api.us.nylas.com/v3/grants/${grantId}/messages?${queryParams}`,
      {
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Accept': 'application/json',
        },
      }
    );
    
    if (!response.ok) {
      const error = await response.json();
      return { success: false, emails: [], error: error.message || `Nylas error: ${response.status}` };
    }
    
    const result = await response.json();
    
    const emails: EmailMessage[] = (result.data || []).map((msg: Record<string, unknown>) => ({
      id: msg.id as string,
      from: (msg.from as Array<{ email: string }>)?.[0]?.email || '',
      to: ((msg.to as Array<{ email: string }>) || []).map(t => t.email),
      cc: ((msg.cc as Array<{ email: string }>) || []).map(t => t.email),
      subject: msg.subject as string || '(no subject)',
      body: msg.snippet as string || msg.body as string || '',
      date: msg.date ? new Date((msg.date as number) * 1000) : undefined,
      threadId: msg.thread_id as string,
      isRead: !(msg.unread as boolean),
      hasAttachments: ((msg.attachments as unknown[]) || []).length > 0,
    }));
    
    return { success: true, emails, total: result.count };
    
  } catch (error) {
    return { success: false, emails: [], error: error instanceof Error ? error.message : 'Failed to fetch emails' };
  }
}

async function fetchViaGmail(params: FetchEmailsParams): Promise<EmailListResult> {
  const clientId = Deno.env.get('GMAIL_CLIENT_ID');
  const clientSecret = Deno.env.get('GMAIL_CLIENT_SECRET');
  const refreshToken = Deno.env.get('GMAIL_REFRESH_TOKEN');
  
  if (!clientId || !clientSecret || !refreshToken) {
    return { 
      success: false, 
      emails: [], 
      error: 'Gmail requires GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, and GMAIL_REFRESH_TOKEN' 
    };
  }
  
  try {
    // Get access token from refresh token
    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }),
    });
    
    if (!tokenResponse.ok) {
      return { success: false, emails: [], error: 'Failed to refresh Gmail access token' };
    }
    
    const { access_token } = await tokenResponse.json();
    
    // Build Gmail search query
    let gmailQuery = 'in:inbox';
    if (params.unreadOnly) gmailQuery += ' is:unread';
    if (params.from) gmailQuery += ` from:${params.from}`;
    if (params.search) gmailQuery += ` ${params.search}`;
    if (params.after) gmailQuery += ` after:${params.after.toISOString().split('T')[0]}`;
    if (params.before) gmailQuery += ` before:${params.before.toISOString().split('T')[0]}`;
    
    // List messages
    const listResponse = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${params.limit || 20}&q=${encodeURIComponent(gmailQuery)}`,
      {
        headers: { 'Authorization': `Bearer ${access_token}` },
      }
    );
    
    if (!listResponse.ok) {
      return { success: false, emails: [], error: 'Failed to list Gmail messages' };
    }
    
    const listResult = await listResponse.json();
    const messageIds = (listResult.messages || []).map((m: { id: string }) => m.id);
    
    // Fetch each message
    const emails: EmailMessage[] = [];
    for (const id of messageIds.slice(0, params.limit || 20)) {
      const msgResponse = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=full`,
        {
          headers: { 'Authorization': `Bearer ${access_token}` },
        }
      );
      
      if (msgResponse.ok) {
        const msg = await msgResponse.json();
        const headers = msg.payload?.headers || [];
        const getHeader = (name: string) => headers.find((h: { name: string; value: string }) => 
          h.name.toLowerCase() === name.toLowerCase()
        )?.value;
        
        // Get body (simplified - real implementation would handle multipart better)
        let body = '';
        if (msg.snippet) {
          body = msg.snippet;
        }
        
        emails.push({
          id: msg.id,
          from: getHeader('From') || '',
          to: (getHeader('To') || '').split(',').map((e: string) => e.trim()),
          cc: (getHeader('Cc') || '').split(',').filter(Boolean).map((e: string) => e.trim()),
          subject: getHeader('Subject') || '(no subject)',
          body,
          date: msg.internalDate ? new Date(parseInt(msg.internalDate)) : undefined,
          threadId: msg.threadId,
          labels: msg.labelIds,
          isRead: !msg.labelIds?.includes('UNREAD'),
          hasAttachments: msg.payload?.parts?.some((p: { filename: string }) => p.filename) || false,
        });
      }
    }
    
    return { success: true, emails, total: listResult.resultSizeEstimate };
    
  } catch (error) {
    return { success: false, emails: [], error: error instanceof Error ? error.message : 'Failed to fetch Gmail' };
  }
}

// ============= Email Search (Full Text) =============

export async function searchEmails(query: string, limit = 10): Promise<EmailListResult> {
  return fetchEmails({ search: query, limit });
}

// ============= Get Single Email =============

export async function getEmail(messageId: string): Promise<{ success: boolean; email?: EmailMessage; error?: string }> {
  const provider = detectReadProvider();
  
  if (provider === 'nylas') {
    const apiKey = Deno.env.get('NYLAS_API_KEY')!;
    const grantId = Deno.env.get('NYLAS_GRANT_ID')!;
    
    try {
      const response = await fetch(
        `https://api.us.nylas.com/v3/grants/${grantId}/messages/${messageId}`,
        {
          headers: {
            'Authorization': `Bearer ${apiKey}`,
            'Accept': 'application/json',
          },
        }
      );
      
      if (!response.ok) {
        return { success: false, error: `Failed to get email: ${response.status}` };
      }
      
      const result = await response.json();
      const msg = result.data;
      
      return {
        success: true,
        email: {
          id: msg.id,
          from: msg.from?.[0]?.email || '',
          to: (msg.to || []).map((t: { email: string }) => t.email),
          subject: msg.subject || '(no subject)',
          body: msg.body || msg.snippet || '',
          date: msg.date ? new Date(msg.date * 1000) : undefined,
          threadId: msg.thread_id,
          isRead: !msg.unread,
        },
      };
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : 'Failed to get email' };
    }
  }
  
  return { success: false, error: 'Email read not supported with current provider' };
}

// ============= Status Check =============

export function getEmailStatus(): { 
  canSend: boolean; 
  canRead: boolean;
  sendProvider: EmailProvider;
  readProvider: EmailProvider;
  fromEmail?: string;
} {
  const sendProvider = detectSendProvider();
  const readProvider = detectReadProvider();
  
  return {
    canSend: sendProvider !== 'none',
    canRead: readProvider !== 'none',
    sendProvider,
    readProvider,
    fromEmail: Deno.env.get('EMAIL_FROM'),
  };
}

export default {
  sendEmail,
  fetchEmails,
  searchEmails,
  getEmail,
  getEmailStatus,
};
