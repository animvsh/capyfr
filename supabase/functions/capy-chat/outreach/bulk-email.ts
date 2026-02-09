/**
 * Bulk Email Handler - Send personalized emails to multiple recipients
 * 
 * Features:
 * - Find emails at a company via Hunter.io
 * - Reference past outreach emails for style
 * - AI-powered email personalization
 * - Batch sending with rate limiting
 */

import {
  searchCompanyEmails,
  hunterEmailsToPeople,
  isHunterAvailable,
  type HunterEmail,
} from '../brain/sources/hunter.ts';
import {
  sendEmail,
  fetchEmails,
  searchEmails,
  getEmailStatus,
  type EmailMessage,
} from '../brain/sources/email.ts';
import type { Person } from '../types.ts';

// ============= Types =============

export interface BulkEmailRequest {
  company: string;
  customMessage?: string;
  subject?: string;
  purpose?: 'intro' | 'follow-up' | 'meeting-request' | 'partnership';
  tone?: 'professional' | 'casual' | 'friendly';
  maxRecipients?: number;
  filters?: {
    departments?: string[];
    seniority?: ('junior' | 'senior' | 'executive')[];
    roles?: string[];
  };
  dryRun?: boolean; // If true, compose but don't send
}

export interface BulkEmailResult {
  success: boolean;
  company: string;
  recipientsFound: number;
  emailsSent: number;
  emailsDrafted: EmailDraft[];
  errors: Array<{ recipient: string; error: string }>;
  styleReference?: {
    foundPastEmails: boolean;
    samplesUsed: number;
  };
}

export interface EmailDraft {
  to: string;
  name: string;
  title?: string;
  subject: string;
  body: string;
  sent: boolean;
  error?: string;
}

// ============= Past Email Style Reference =============

interface EmailStyle {
  greeting: string;
  signOff: string;
  avgLength: number;
  tone: string;
  commonPhrases: string[];
  sampleEmail?: string;
}

async function extractEmailStyle(): Promise<EmailStyle | null> {
  const status = getEmailStatus();
  
  if (!status.canRead) {
    return null;
  }

  try {
    // Search for past outreach emails in sent folder
    const sentEmails = await fetchEmails({
      folder: 'sent',
      limit: 20,
    });

    if (!sentEmails.success || sentEmails.emails.length === 0) {
      // Try searching for partnership/outreach keywords
      const searchResult = await searchEmails('partnership OR introduction OR collaboration', 15);
      if (!searchResult.success || searchResult.emails.length === 0) {
        return null;
      }
      return analyzeEmailStyle(searchResult.emails);
    }

    return analyzeEmailStyle(sentEmails.emails);
  } catch (error) {
    console.error('Failed to extract email style:', error);
    return null;
  }
}

function analyzeEmailStyle(emails: EmailMessage[]): EmailStyle | null {
  if (emails.length === 0) return null;

  // Extract patterns from emails
  const greetings: Record<string, number> = {};
  const signOffs: Record<string, number> = {};
  const lengths: number[] = [];
  const allPhrases: string[] = [];

  for (const email of emails) {
    const body = email.body || '';
    lengths.push(body.length);

    // Extract greeting
    const greetingMatch = body.match(/^(Hi|Hello|Hey|Dear|Good\s+(morning|afternoon|evening))[,\s]*/i);
    if (greetingMatch) {
      const g = greetingMatch[0].trim();
      greetings[g] = (greetings[g] || 0) + 1;
    }

    // Extract sign-off
    const signOffMatch = body.match(/(Best|Thanks|Regards|Cheers|Sincerely|Best\s+regards|Kind\s+regards|Thank\s+you)[,.\s]*$/im);
    if (signOffMatch) {
      const s = signOffMatch[0].trim();
      signOffs[s] = (signOffs[s] || 0) + 1;
    }

    // Extract common phrases (simplified)
    const phrases = [
      'I came across',
      'I was impressed',
      "I'd love to",
      'Would you be open',
      'quick call',
      'schedule a meeting',
      'partnership opportunity',
      'following up',
      'reaching out',
    ];
    for (const phrase of phrases) {
      if (body.toLowerCase().includes(phrase.toLowerCase())) {
        allPhrases.push(phrase);
      }
    }
  }

  // Find most common greeting and sign-off
  const topGreeting = Object.entries(greetings).sort((a, b) => b[1] - a[1])[0];
  const topSignOff = Object.entries(signOffs).sort((a, b) => b[1] - a[1])[0];
  const avgLength = lengths.reduce((a, b) => a + b, 0) / lengths.length;

  // Determine tone based on patterns
  let tone = 'professional';
  if (topGreeting?.[0]?.toLowerCase().includes('hey')) tone = 'casual';
  if (topGreeting?.[0]?.toLowerCase().includes('dear')) tone = 'formal';

  return {
    greeting: topGreeting?.[0] || 'Hi',
    signOff: topSignOff?.[0] || 'Best regards',
    avgLength: Math.round(avgLength),
    tone,
    commonPhrases: [...new Set(allPhrases)].slice(0, 5),
    sampleEmail: emails[0]?.body?.slice(0, 500),
  };
}

// ============= Email Composition =============

const GEMINI_API_KEY = Deno.env.get('GEMINI_API_KEY');
const OPENAI_API_KEY = Deno.env.get('OPENAI_API_KEY');

async function composePersonalizedEmail(
  recipient: Person,
  company: string,
  purpose: string,
  tone: string,
  style: EmailStyle | null,
  customMessage?: string
): Promise<{ subject: string; body: string }> {
  // Build context for AI
  const recipientInfo = [
    recipient.name ? `Name: ${recipient.name}` : '',
    recipient.title ? `Title: ${recipient.title}` : '',
    recipient.company ? `Company: ${recipient.company}` : `Company: ${company}`,
  ].filter(Boolean).join('\n');

  const styleContext = style
    ? `
Style from past emails:
- Typical greeting: "${style.greeting}"
- Sign-off: "${style.signOff}"
- Tone: ${style.tone}
- Common phrases: ${style.commonPhrases.join(', ')}
${style.sampleEmail ? `\nSample email for reference:\n${style.sampleEmail}` : ''}`
    : '';

  const prompt = `Draft a ${tone} ${purpose} email to someone at ${company}.

Recipient:
${recipientInfo}

${styleContext}

${customMessage ? `Additional context/message: ${customMessage}` : ''}

Requirements:
1. Be concise (under 150 words)
2. Personalize based on their role/title if available
3. Include a clear call-to-action
4. Match the style from past emails if provided
5. No placeholder text like [YOUR NAME]

Format exactly as:
Subject: [subject line]

[email body]`;

  // Try Gemini first, then OpenAI
  if (GEMINI_API_KEY) {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${GEMINI_API_KEY}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.7, maxOutputTokens: 500 },
          }),
        }
      );

      if (response.ok) {
        const data = await response.json();
        const content = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
        return parseEmailContent(content, recipient.name, company);
      }
    } catch (e) {
      console.error('Gemini email composition failed:', e);
    }
  }

  if (OPENAI_API_KEY) {
    try {
      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${OPENAI_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'gpt-4-turbo-preview',
          messages: [{ role: 'user', content: prompt }],
          max_tokens: 500,
          temperature: 0.7,
        }),
      });

      if (response.ok) {
        const data = await response.json();
        const content = data.choices?.[0]?.message?.content || '';
        return parseEmailContent(content, recipient.name, company);
      }
    } catch (e) {
      console.error('OpenAI email composition failed:', e);
    }
  }

  // Fallback to template
  return createTemplateEmail(recipient, company, purpose, style);
}

function parseEmailContent(
  content: string,
  recipientName: string,
  company: string
): { subject: string; body: string } {
  const subjectMatch = content.match(/Subject:\s*(.+?)(?:\n|$)/i);
  const subject = subjectMatch?.[1]?.trim() || `Introduction - Partnership with ${company}`;
  const body = content.replace(/Subject:\s*.+?\n/i, '').trim();

  return { subject, body };
}

function createTemplateEmail(
  recipient: Person,
  company: string,
  purpose: string,
  style: EmailStyle | null
): { subject: string; body: string } {
  const greeting = style?.greeting || 'Hi';
  const signOff = style?.signOff || 'Best regards';
  const name = recipient.name?.split(' ')[0] || 'there';

  const subjects: Record<string, string> = {
    intro: `Introduction - Potential Partnership with ${company}`,
    'follow-up': `Following up on ${company}`,
    'meeting-request': `Quick call request - ${company}`,
    partnership: `Partnership opportunity for ${company}`,
  };

  const bodies: Record<string, string> = {
    intro: `${greeting} ${name},

I came across ${company} and was impressed by your work${recipient.title ? ` as ${recipient.title}` : ''}.

I'd love to explore how we might collaborate. Would you be open to a quick 15-minute call this week?

${signOff}`,
    'follow-up': `${greeting} ${name},

I wanted to follow up on my previous message about ${company}.

I believe there's a great opportunity for us to work together. Would you have a few minutes to chat?

${signOff}`,
    'meeting-request': `${greeting} ${name},

I've been researching ${company} and think there could be valuable synergies between our teams.

Would you be available for a brief call this week? I'm flexible on timing.

${signOff}`,
    partnership: `${greeting} ${name},

I have a partnership opportunity that I think would be perfect for ${company}${recipient.title ? `, particularly for someone in your role as ${recipient.title}` : ''}.

Can we schedule a brief call to discuss?

${signOff}`,
  };

  return {
    subject: subjects[purpose] || subjects.intro,
    body: bodies[purpose] || bodies.intro,
  };
}

// ============= Main Handler =============

export async function handleBulkEmail(request: BulkEmailRequest): Promise<BulkEmailResult> {
  const result: BulkEmailResult = {
    success: false,
    company: request.company,
    recipientsFound: 0,
    emailsSent: 0,
    emailsDrafted: [],
    errors: [],
  };

  // Step 1: Check if Hunter.io is available
  if (!isHunterAvailable()) {
    result.errors.push({
      recipient: 'system',
      error: 'Hunter.io API key not configured. Set HUNTER_API_KEY to find company emails.',
    });
    return result;
  }

  // Step 2: Check if email sending is available
  const emailStatus = getEmailStatus();
  if (!emailStatus.canSend && !request.dryRun) {
    result.errors.push({
      recipient: 'system',
      error: 'Email sending not configured. Set RESEND_API_KEY, SENDGRID_API_KEY, or NYLAS credentials.',
    });
    return result;
  }

  // Step 3: Find emails at the company
  console.log(`Searching for emails at ${request.company}...`);
  const hunterResult = await searchCompanyEmails(request.company, {
    limit: request.maxRecipients || 20,
    type: 'personal',
    seniority: request.filters?.seniority?.[0],
    department: request.filters?.departments?.[0],
  });

  if (!hunterResult.success || !hunterResult.emails) {
    result.errors.push({
      recipient: 'system',
      error: hunterResult.error || `No emails found for ${request.company}`,
    });
    return result;
  }

  // Filter emails based on criteria
  let emails = hunterResult.emails.filter(e => e.type === 'personal' && e.value);
  
  // Filter by roles if specified
  if (request.filters?.roles && request.filters.roles.length > 0) {
    const roles = request.filters.roles.map(r => r.toLowerCase());
    emails = emails.filter(e => 
      e.position && roles.some(r => e.position!.toLowerCase().includes(r))
    );
  }

  if (emails.length === 0) {
    result.errors.push({
      recipient: 'system',
      error: `No matching personal emails found at ${request.company}`,
    });
    return result;
  }

  result.recipientsFound = emails.length;

  // Step 4: Extract email style from past outreach
  const style = await extractEmailStyle();
  result.styleReference = {
    foundPastEmails: style !== null,
    samplesUsed: style ? 1 : 0,
  };

  // Step 5: Convert to Person objects
  const people = hunterEmailsToPeople(emails, hunterResult.company?.organization || request.company);

  // Step 6: Compose and send emails
  const purpose = request.purpose || 'intro';
  const tone = request.tone || 'professional';
  const maxRecipients = Math.min(request.maxRecipients || 20, people.length);

  for (let i = 0; i < maxRecipients; i++) {
    const person = people[i];
    
    try {
      // Compose email
      const { subject, body } = await composePersonalizedEmail(
        person,
        request.company,
        purpose,
        tone,
        style,
        request.customMessage
      );

      const draft: EmailDraft = {
        to: person.email!,
        name: person.name,
        title: person.title,
        subject: request.subject || subject,
        body,
        sent: false,
      };

      // Send email (unless dry run)
      if (!request.dryRun && person.email) {
        const sendResult = await sendEmail({
          to: person.email,
          subject: draft.subject,
          body: draft.body,
        });

        if (sendResult.success) {
          draft.sent = true;
          result.emailsSent++;
        } else {
          draft.error = sendResult.error;
          result.errors.push({
            recipient: person.email,
            error: sendResult.error || 'Send failed',
          });
        }

        // Rate limit: wait between sends
        if (i < maxRecipients - 1) {
          await new Promise(resolve => setTimeout(resolve, 1000));
        }
      }

      result.emailsDrafted.push(draft);
    } catch (error) {
      result.errors.push({
        recipient: person.email || person.name,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  result.success = result.emailsDrafted.length > 0;
  return result;
}

// ============= Parse Email Command =============

export interface ParsedEmailCommand {
  isEmailCommand: boolean;
  company?: string;
  customMessage?: string;
  purpose?: 'intro' | 'follow-up' | 'meeting-request' | 'partnership';
  dryRun?: boolean;
  maxRecipients?: number;
  roles?: string[];
}

export function parseEmailAllCommand(message: string): ParsedEmailCommand {
  const lower = message.toLowerCase().trim();

  // Check for bulk email patterns
  const patterns = [
    // "email all people at Notion"
    /^(?:email|send\s+emails?\s+to|reach\s+out\s+to|contact)\s+(?:all\s+)?(?:people|employees?|folks|staff|team)?\s*(?:at|from|@)\s+(.+?)(?:\s+(?:about|regarding|with)\s+(.+))?$/i,
    // "email everyone at Notion"
    /^email\s+everyone\s+(?:at|from|@)\s+(.+?)(?:\s+(?:about|regarding|with)\s+(.+))?$/i,
    // "send outreach to Notion"
    /^send\s+(?:outreach|cold\s+emails?)\s+to\s+(.+?)(?:\s+(?:about|regarding|with)\s+(.+))?$/i,
    // "reach out to all CTOs at Notion"
    /^reach\s+out\s+to\s+(?:all\s+)?(.+?)\s+(?:at|from|@)\s+(.+?)(?:\s+(?:about|regarding|with)\s+(.+))?$/i,
    // "cold email Notion team"
    /^cold\s+email\s+(.+?)(?:\s+team)?(?:\s+(?:about|regarding|with)\s+(.+))?$/i,
  ];

  for (const pattern of patterns) {
    const match = message.match(pattern);
    if (match) {
      const result: ParsedEmailCommand = {
        isEmailCommand: true,
        company: match[1]?.trim(),
        customMessage: match[2]?.trim() || match[3]?.trim(),
      };

      // Detect purpose
      if (lower.includes('follow up') || lower.includes('following up')) {
        result.purpose = 'follow-up';
      } else if (lower.includes('meeting') || lower.includes('call') || lower.includes('schedule')) {
        result.purpose = 'meeting-request';
      } else if (lower.includes('partner')) {
        result.purpose = 'partnership';
      } else {
        result.purpose = 'intro';
      }

      // Check for dry run
      if (lower.includes('draft') || lower.includes('preview') || lower.includes("don't send")) {
        result.dryRun = true;
      }

      // Extract max recipients
      const countMatch = lower.match(/(?:first|top|max)\s+(\d+)/);
      if (countMatch) {
        result.maxRecipients = parseInt(countMatch[1], 10);
      }

      // Extract roles
      const rolePatterns = [
        /(?:all\s+)?(\w+s?)\s+(?:at|from)/i, // "email all CTOs at..."
        /reach\s+out\s+to\s+(?:all\s+)?(\w+s?)/i, // "reach out to all managers"
      ];
      for (const rp of rolePatterns) {
        const roleMatch = message.match(rp);
        if (roleMatch) {
          const role = roleMatch[1].toLowerCase();
          if (['ceo', 'cto', 'cfo', 'coo', 'cmo', 'founder', 'manager', 'director', 'vp', 'engineer', 'developer', 'designer'].some(r => role.includes(r))) {
            result.roles = [role];
            break;
          }
        }
      }

      return result;
    }
  }

  return { isEmailCommand: false };
}

export default {
  handleBulkEmail,
  parseEmailAllCommand,
};
