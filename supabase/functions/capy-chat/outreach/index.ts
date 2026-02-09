/**
 * Outreach Module - Email campaigns and communication
 * 
 * Handles:
 * - Bulk email campaigns to companies
 * - Email template management
 * - Style extraction from past emails
 */

export {
  handleBulkEmail,
  parseEmailAllCommand,
  type BulkEmailRequest,
  type BulkEmailResult,
  type EmailDraft,
  type ParsedEmailCommand,
} from './bulk-email.ts';

export default {
  handleBulkEmail: async (request: import('./bulk-email.ts').BulkEmailRequest) => {
    const { handleBulkEmail } = await import('./bulk-email.ts');
    return handleBulkEmail(request);
  },
  parseEmailAllCommand: (message: string) => {
    const { parseEmailAllCommand } = require('./bulk-email.ts');
    return parseEmailAllCommand(message);
  },
};
