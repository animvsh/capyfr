/**
 * Campaign Chat Handler
 * 
 * Handles natural language campaign commands from chat interface.
 * Integrates with CampaignManager and provides conversational responses.
 */

import type {
  Campaign,
  CampaignStatus,
  ICP,
  ParsedCampaignCommand,
  CampaignCommand,
  CreateCampaignInput,
  CreateICPInput,
} from './types.ts';

import { getCampaignManager, CampaignManager } from './manager.ts';
import { parseQuery } from '../intents.ts';

// ============= Command Patterns =============

// Note: Order matters! More specific commands (with campaign names) should be checked before generic ones
const CAMPAIGN_COMMAND_PATTERNS: Record<CampaignCommand, RegExp[]> = {
  // Commands WITH campaign names (more specific - check first)
  start: [
    /^(?:start|run|begin|launch|activate)\s+campaign\s+["']?([^"']+?)["']?$/i,
    /^(?:start|run|begin|launch|activate)\s+campaign\s+["']?([^"']+)["']?\b/i,
    /^campaign\s+["']?([^"']+)["']?\s+(?:start|run|begin)\b/i,
  ],
  pause: [
    /^(?:pause|suspend|hold)\s+campaign\s+["']?([^"']+?)["']?$/i,
    /^(?:pause|suspend|hold)\s+campaign\s+["']?([^"']+)["']?\b/i,
    /^campaign\s+["']?([^"']+)["']?\s+pause\b/i,
  ],
  resume: [
    /^(?:resume|continue|unpause)\s+campaign\s+["']?([^"']+?)["']?$/i,
    /^(?:resume|continue|unpause)\s+campaign\s+["']?([^"']+)["']?\b/i,
    /^campaign\s+["']?([^"']+)["']?\s+resume\b/i,
  ],
  stop: [
    /^(?:stop|end|halt|terminate|cancel)\s+campaign\s+["']?([^"']+?)["']?$/i,
    /^(?:stop|end|halt|terminate|cancel)\s+campaign\s+["']?([^"']+)["']?\b/i,
    /^campaign\s+["']?([^"']+)["']?\s+stop\b/i,
  ],
  delete: [
    /^(?:delete|remove|destroy)\s+campaign\s+["']?([^"']+?)["']?$/i,
    /^(?:delete|remove|destroy)\s+campaign\s+["']?([^"']+)["']?\b/i,
    /^campaign\s+["']?([^"']+)["']?\s+delete\b/i,
  ],
  get: [
    /^(?:show|get|view|check)\s+campaign\s+["']?([^"']+?)["']?$/i,
    /^(?:show|get|view|check)\s+campaign\s+["']?([^"']+)["']?\b/i,
    /^campaign\s+["']?([^"']+)["']?\s+(?:status|details?|info)\b/i,
    /^(?:what's|whats|what\s+is)\s+(?:the\s+)?(?:status\s+of\s+)?campaign\s+["']?([^"']+)["']?\b/i,
  ],
  update: [
    /^(?:update|edit|modify|change)\s+campaign\s+["']?([^"']+?)["']?$/i,
    /^(?:update|edit|modify|change)\s+campaign\s+["']?([^"']+)["']?\b/i,
    /^campaign\s+["']?([^"']+)["']?\s+(?:update|edit)\b/i,
  ],
  leads: [
    /^(?:show|get|view|export)\s+leads?\s+(?:from|for)\s+(?:campaign\s+)?["']?([^"'\s]+)["']?$/i,
    /^campaign\s+["']?([^"'\s]+)["']?\s+leads?\b/i,
    /^leads?\s+(?:from|for)\s+(?:campaign\s+)?["']?([^"'\s]+)["']?$/i,
  ],
  export: [
    /^export\s+(?:campaign\s+)?["']?([^"'\s]+)["']?(?:\s+to\s+(csv|json))?$/i,
    /^(?:download|save)\s+leads?\s+(?:from\s+)?(?:campaign\s+)?["']?([^"'\s]+)["']?$/i,
  ],
  // Generic commands (no campaign name - check last)
  create: [
    // "create campaign", "create a campaign", "create new campaign"
    /^(?:create|new|make|setup|set up)\s+(?:a\s+)?(?:new\s+)?campaign\b/i,
    // "start a campaign" = create (not start existing)
    /^start\s+(?:a\s+)?(?:new\s+)?campaign\b/i,
    // "campaign create"
    /^campaign\s+(?:create|new)\b/i,
    // "let's create a campaign"
    /^(?:let's|lets)\s+(?:create|start)\s+(?:a\s+)?campaign\b/i,
    // "I want to create a campaign", "I need a campaign"
    /^(?:i\s+)?(?:want|need)\s+(?:to\s+)?(?:create|start|make)\s+(?:a\s+)?campaign\b/i,
  ],
  list: [
    // "list campaigns", "list my campaigns", "list all campaigns", "list all my campaigns"
    /^(?:list|show|get|view)\s+(?:all\s+)?(?:my\s+)?(?:all\s+)?campaigns?\b/i,
    // "show me my campaigns", "get me campaigns"
    /^(?:list|show|get|view)\s+(?:me\s+)?(?:my\s+)?campaigns?\b/i,
    // "campaigns list", "campaigns all"
    /^campaigns?\s+(?:list|all)\b/i,
    // "what campaigns do I have"
    /^what\s+campaigns?\s+(?:do\s+i\s+have|are\s+there|exist)\b/i,
    // "my campaigns"
    /^my\s+campaigns?\b/i,
    // "all campaigns"
    /^all\s+(?:my\s+)?campaigns?\b/i,
  ],
  status: [
    /^(?:campaign\s+)?status\b/i,
    /^(?:how\s+(?:are|is)\s+)?(?:my\s+)?campaigns?\s+(?:doing|going|progressing)\b/i,
  ],
};

// ICP command patterns
const ICP_COMMAND_PATTERNS = {
  create: [
    /^(?:create|setup|set up|define)\s+(?:an?\s+)?(?:new\s+)?(?:icp|ideal\s+customer\s+profile)\b/i,
    /^(?:my\s+)?(?:icp|ideal\s+customer)\s+(?:is|are)\b/i,
  ],
  list: [
    /^(?:list|show|get|view)\s+(?:my\s+)?(?:all\s+)?(?:icps?|ideal\s+customer\s+profiles?)\b/i,
  ],
  get: [
    /^(?:show|get|view)\s+(?:icp|ideal\s+customer\s+profile)\s+["']?([^"']+)["']?\b/i,
  ],
};

// ============= Command Parser =============

// Define command checking order - specific commands (with names) before generic ones
const COMMAND_CHECK_ORDER: CampaignCommand[] = [
  'start', 'pause', 'resume', 'stop', 'delete',  // Control commands with names
  'get', 'update', 'leads', 'export',             // Other commands with names
  'create', 'list', 'status',                     // Generic commands
];

export function parseCampaignCommand(message: string): ParsedCampaignCommand | null {
  const trimmed = message.trim();

  // Check commands in specific order
  for (const command of COMMAND_CHECK_ORDER) {
    const patterns = CAMPAIGN_COMMAND_PATTERNS[command];
    for (const pattern of patterns) {
      const match = trimmed.match(pattern);
      if (match) {
        return {
          command,
          campaignName: match[1]?.trim(),
          params: extractParams(trimmed, command),
        };
      }
    }
  }

  return null;
}

export function isICPCommand(message: string): boolean {
  const trimmed = message.trim().toLowerCase();
  return trimmed.includes('icp') || 
         trimmed.includes('ideal customer') ||
         trimmed.includes('target customer') ||
         trimmed.includes('customer profile');
}

function extractParams(message: string, command: CampaignCommand): Record<string, unknown> {
  const params: Record<string, unknown> = {};
  const lower = message.toLowerCase();

  // Extract format for export
  if (command === 'export') {
    if (lower.includes('csv')) params.format = 'csv';
    else if (lower.includes('json')) params.format = 'json';
  }

  // Extract status filter for list
  if (command === 'list' || command === 'status') {
    if (lower.includes('running') || lower.includes('active')) params.status = 'running';
    else if (lower.includes('paused')) params.status = 'paused';
    else if (lower.includes('completed') || lower.includes('finished')) params.status = 'completed';
    else if (lower.includes('failed')) params.status = 'failed';
  }

  return params;
}

// ============= Campaign Creation Parser =============

interface ParsedCampaignCreation {
  name?: string;
  query: string;
  locations: string[];
  roles?: string[];
  businessTypes?: string[];
  requireEmail: boolean;
  requirePhone: boolean;
  targetLeadCount: number;
  startImmediately: boolean;
}

export function parseCampaignCreation(message: string): ParsedCampaignCreation {
  const lower = message.toLowerCase();
  
  // Extract campaign name (in quotes or after "called/named")
  let name: string | undefined;
  const nameMatch = message.match(/(?:called|named)\s+["']([^"']+)["']/i) ||
                    message.match(/campaign\s+["']([^"']+)["']/i);
  if (nameMatch) {
    name = nameMatch[1];
  }

  // Parse the search portion using existing intent parser
  const parsed = parseQuery(message);

  // Extract target count
  let targetLeadCount = 100;
  const countMatch = message.match(/(\d+)\s*(?:leads?|results?|contacts?)/i);
  if (countMatch) {
    targetLeadCount = parseInt(countMatch[1], 10);
  }

  // Check for requirements
  const requireEmail = lower.includes('with email') || 
                       lower.includes('must have email') ||
                       lower.includes('email required');
  const requirePhone = lower.includes('with phone') || 
                       lower.includes('must have phone') ||
                       lower.includes('phone required');

  // Check if start immediately
  const startImmediately = lower.includes('start now') ||
                           lower.includes('start immediately') ||
                           lower.includes('run now') ||
                           lower.includes('begin now');

  // Build locations
  const locations: string[] = [];
  if (parsed.location?.city && parsed.location?.state) {
    locations.push(`${parsed.location.city}, ${parsed.location.state}`);
  } else if (parsed.location?.state) {
    locations.push(parsed.location.state);
  } else if (parsed.location?.region) {
    locations.push(parsed.location.region);
  }

  return {
    name,
    query: parsed.rawQuery,
    locations,
    roles: parsed.role ? [parsed.role] : undefined,
    businessTypes: parsed.businessType ? [parsed.businessType] : undefined,
    requireEmail,
    requirePhone,
    targetLeadCount,
    startImmediately,
  };
}

// ============= ICP Creation Parser =============

export function parseICPCreation(message: string): Partial<CreateICPInput> {
  const lower = message.toLowerCase();
  
  // Extract product info
  const productMatch = message.match(/(?:sell|selling|offer|product\s+is)\s+(.+?)(?:\.|,|to|for)/i);
  
  // Extract target titles
  const titlesMatch = message.match(/(?:target|reach|find)\s+(.+?)(?:at|in|who|that)/i);
  
  // Extract industries
  const industryMatch = message.match(/(?:in\s+(?:the\s+)?|industry:\s*)(\w+(?:\s+\w+)?)\s+(?:industry|sector|space)/i);

  const titles: string[] = [];
  if (titlesMatch) {
    // Parse comma-separated or "and" separated titles
    const titlesStr = titlesMatch[1];
    titles.push(...titlesStr.split(/,|\s+and\s+/).map(t => t.trim()).filter(Boolean));
  }

  return {
    name: 'Default ICP',
    product: {
      name: productMatch?.[1] || 'Product',
      description: '',
      category: '',
      valueProps: [],
      useCases: [],
    },
    person: {
      titles,
      seniority: [],
      departments: [],
    },
    company: {
      industries: industryMatch ? [industryMatch[1]] : [],
    },
  };
}

// ============= Chat Handler =============

export class CampaignChatHandler {
  private manager: CampaignManager;

  constructor(manager?: CampaignManager) {
    this.manager = manager || getCampaignManager();
  }

  async handleMessage(
    userId: string,
    sessionId: string,
    message: string
  ): Promise<{ handled: boolean; response?: string; data?: unknown }> {
    // Check if this is a campaign command
    const command = parseCampaignCommand(message);
    
    if (!command) {
      // Check for ICP commands
      if (isICPCommand(message)) {
        return this.handleICPCommand(userId, message);
      }
      return { handled: false };
    }

    try {
      switch (command.command) {
        case 'create':
          return this.handleCreate(userId, message);
        case 'list':
          return this.handleList(userId, command.params?.status as CampaignStatus | undefined);
        case 'get':
          return this.handleGet(userId, command.campaignName!);
        case 'start':
          return this.handleStart(userId, command.campaignName!);
        case 'pause':
          return this.handlePause(userId, command.campaignName!);
        case 'resume':
          return this.handleResume(userId, command.campaignName!);
        case 'stop':
          return this.handleStop(userId, command.campaignName!);
        case 'delete':
          return this.handleDelete(userId, command.campaignName!);
        case 'status':
          return this.handleStatus(userId);
        case 'leads':
          return this.handleLeads(userId, command.campaignName!);
        case 'export':
          return this.handleExport(userId, command.campaignName!, 
            command.params?.format as 'json' | 'csv');
        case 'update':
          return this.handleUpdate(userId, command.campaignName!, message);
        default:
          return { handled: false };
      }
    } catch (error) {
      return {
        handled: true,
        response: `❌ Error: ${(error as Error).message}`,
      };
    }
  }

  // ============= Command Handlers =============

  private async handleCreate(userId: string, message: string): Promise<{
    handled: boolean;
    response: string;
    data?: Campaign;
  }> {
    const parsed = parseCampaignCreation(message);
    
    // Generate a name if not provided
    const name = parsed.name || this.generateCampaignName(parsed);
    
    const input: CreateCampaignInput = {
      name,
      targeting: {
        query: parsed.query,
        locations: parsed.locations,
        roles: parsed.roles,
        businessTypes: parsed.businessTypes,
        requireEmail: parsed.requireEmail,
        requirePhone: parsed.requirePhone,
      },
      goals: {
        targetLeadCount: parsed.targetLeadCount,
        minConfidence: 0.6,
        maxDuplicateRatio: 0.3,
      },
      startImmediately: parsed.startImmediately,
    };

    const campaign = await this.manager.createCampaign(userId, input);

    let response = `✅ Campaign "${campaign.name}" created!\n\n`;
    response += `📋 **Details:**\n`;
    response += `• Query: "${campaign.targeting.query}"\n`;
    if (campaign.targeting.locations.length > 0) {
      response += `• Locations: ${campaign.targeting.locations.join(', ')}\n`;
    }
    response += `• Target: ${campaign.goals.targetLeadCount} leads\n`;
    response += `• Status: ${campaign.status}\n`;

    if (campaign.status === 'running') {
      response += `\n🚀 Campaign started automatically. Use "pause campaign ${campaign.name}" to pause.`;
    } else {
      response += `\n💡 Use "start campaign ${campaign.name}" to begin.`;
    }

    return { handled: true, response, data: campaign };
  }

  private async handleList(userId: string, status?: CampaignStatus): Promise<{
    handled: boolean;
    response: string;
    data?: Campaign[];
  }> {
    const campaigns = await this.manager.listCampaigns(userId, status);

    if (campaigns.length === 0) {
      const statusStr = status ? ` with status "${status}"` : '';
      return {
        handled: true,
        response: `📭 No campaigns found${statusStr}. Use "create campaign" to start one!`,
      };
    }

    let response = `📊 **Your Campaigns** (${campaigns.length}):\n\n`;
    
    for (const campaign of campaigns) {
      const statusEmoji = this.getStatusEmoji(campaign.status);
      response += `${statusEmoji} **${campaign.name}**\n`;
      response += `   Status: ${campaign.status} | Leads: ${campaign.metrics.leadsFound}/${campaign.goals.targetLeadCount}\n`;
      if (campaign.targeting.locations.length > 0) {
        response += `   Locations: ${campaign.targeting.locations.slice(0, 2).join(', ')}${campaign.targeting.locations.length > 2 ? '...' : ''}\n`;
      }
      response += '\n';
    }

    return { handled: true, response, data: campaigns };
  }

  private async handleGet(userId: string, campaignName: string): Promise<{
    handled: boolean;
    response: string;
    data?: Campaign;
  }> {
    const campaign = await this.findCampaign(userId, campaignName);
    if (!campaign) {
      return {
        handled: true,
        response: `❌ Campaign "${campaignName}" not found.`,
      };
    }

    const status = await this.manager.getCampaignStatus(campaign.id);
    
    let response = `📊 **Campaign: ${campaign.name}**\n\n`;
    response += `**Status:** ${this.getStatusEmoji(campaign.status)} ${campaign.status}`;
    if (status?.isExecuting) {
      response += ' (actively running)';
    }
    response += '\n\n';

    response += `**Progress:**\n`;
    response += `• Leads found: ${campaign.metrics.leadsFound}/${campaign.goals.targetLeadCount}\n`;
    response += `• With email: ${campaign.metrics.leadsWithEmail}\n`;
    response += `• With phone: ${campaign.metrics.leadsWithPhone}\n`;
    response += `• Searches run: ${campaign.metrics.searchesRun}\n`;
    response += `• Avg confidence: ${(campaign.metrics.averageConfidence * 100).toFixed(1)}%\n\n`;

    response += `**Targeting:**\n`;
    response += `• Query: "${campaign.targeting.query}"\n`;
    if (campaign.targeting.locations.length > 0) {
      response += `• Locations: ${campaign.targeting.locations.join(', ')}\n`;
    }
    if (campaign.targeting.requireEmail) response += `• Requires email ✓\n`;
    if (campaign.targeting.requirePhone) response += `• Requires phone ✓\n`;

    if (status?.events && status.events.length > 0) {
      response += `\n**Recent Activity:**\n`;
      for (const event of status.events.slice(0, 3)) {
        const time = new Date(event.timestamp).toLocaleTimeString();
        response += `• [${time}] ${event.message}\n`;
      }
    }

    return { handled: true, response, data: campaign };
  }

  private async handleStart(userId: string, campaignName: string): Promise<{
    handled: boolean;
    response: string;
    data?: Campaign;
  }> {
    const campaign = await this.findCampaign(userId, campaignName);
    if (!campaign) {
      return { handled: true, response: `❌ Campaign "${campaignName}" not found.` };
    }

    const updated = await this.manager.startCampaign(campaign.id);
    return {
      handled: true,
      response: `🚀 Campaign "${updated.name}" started! I'll begin finding leads for "${updated.targeting.query}".`,
      data: updated,
    };
  }

  private async handlePause(userId: string, campaignName: string): Promise<{
    handled: boolean;
    response: string;
    data?: Campaign;
  }> {
    const campaign = await this.findCampaign(userId, campaignName);
    if (!campaign) {
      return { handled: true, response: `❌ Campaign "${campaignName}" not found.` };
    }

    const updated = await this.manager.pauseCampaign(campaign.id);
    return {
      handled: true,
      response: `⏸️ Campaign "${updated.name}" paused. ${updated.metrics.leadsFound} leads collected so far. Use "resume campaign ${campaignName}" to continue.`,
      data: updated,
    };
  }

  private async handleResume(userId: string, campaignName: string): Promise<{
    handled: boolean;
    response: string;
    data?: Campaign;
  }> {
    const campaign = await this.findCampaign(userId, campaignName);
    if (!campaign) {
      return { handled: true, response: `❌ Campaign "${campaignName}" not found.` };
    }

    const updated = await this.manager.resumeCampaign(campaign.id);
    return {
      handled: true,
      response: `▶️ Campaign "${updated.name}" resumed! Continuing to find leads...`,
      data: updated,
    };
  }

  private async handleStop(userId: string, campaignName: string): Promise<{
    handled: boolean;
    response: string;
    data?: Campaign;
  }> {
    const campaign = await this.findCampaign(userId, campaignName);
    if (!campaign) {
      return { handled: true, response: `❌ Campaign "${campaignName}" not found.` };
    }

    const updated = await this.manager.stopCampaign(campaign.id);
    return {
      handled: true,
      response: `⏹️ Campaign "${updated.name}" stopped. Collected ${updated.metrics.leadsFound} leads total. Use "export ${campaignName}" to get them.`,
      data: updated,
    };
  }

  private async handleDelete(userId: string, campaignName: string): Promise<{
    handled: boolean;
    response: string;
  }> {
    const campaign = await this.findCampaign(userId, campaignName);
    if (!campaign) {
      return { handled: true, response: `❌ Campaign "${campaignName}" not found.` };
    }

    await this.manager.deleteCampaign(campaign.id);
    return {
      handled: true,
      response: `🗑️ Campaign "${campaignName}" deleted.`,
    };
  }

  private async handleStatus(userId: string): Promise<{
    handled: boolean;
    response: string;
    data?: Campaign[];
  }> {
    const campaigns = await this.manager.listCampaigns(userId);
    const running = campaigns.filter(c => c.status === 'running');
    const paused = campaigns.filter(c => c.status === 'paused');
    const completed = campaigns.filter(c => c.status === 'completed');

    let response = `📊 **Campaign Overview**\n\n`;
    response += `Total campaigns: ${campaigns.length}\n`;
    response += `• 🟢 Running: ${running.length}\n`;
    response += `• ⏸️ Paused: ${paused.length}\n`;
    response += `• ✅ Completed: ${completed.length}\n\n`;

    if (running.length > 0) {
      response += `**Active Campaigns:**\n`;
      for (const c of running) {
        const progress = Math.round((c.metrics.leadsFound / c.goals.targetLeadCount) * 100);
        response += `• ${c.name}: ${c.metrics.leadsFound} leads (${progress}% complete)\n`;
      }
    }

    const totalLeads = campaigns.reduce((sum, c) => sum + c.metrics.leadsFound, 0);
    response += `\n📈 **Total leads collected:** ${totalLeads}`;

    return { handled: true, response, data: campaigns };
  }

  private async handleLeads(userId: string, campaignName: string): Promise<{
    handled: boolean;
    response: string;
    data?: import('./types.ts').CampaignLead[];
  }> {
    const campaign = await this.findCampaign(userId, campaignName);
    if (!campaign) {
      return { handled: true, response: `❌ Campaign "${campaignName}" not found.` };
    }

    const leads = await this.manager.getLeads(campaign.id, 10);
    
    if (leads.length === 0) {
      return {
        handled: true,
        response: `📭 No leads collected yet for "${campaignName}".`,
      };
    }

    let response = `👥 **Leads from "${campaignName}"** (showing ${leads.length} of ${campaign.metrics.leadsFound}):\n\n`;
    
    for (const lead of leads) {
      response += `**${lead.name}**\n`;
      if (lead.title) response += `  ${lead.title}`;
      if (lead.company) response += ` at ${lead.company}`;
      response += '\n';
      if (lead.email) response += `  📧 ${lead.email}\n`;
      if (lead.phone) response += `  📞 ${lead.phone}\n`;
      response += '\n';
    }

    if (campaign.metrics.leadsFound > 10) {
      response += `💡 Use "export ${campaignName}" to get all ${campaign.metrics.leadsFound} leads.`;
    }

    return { handled: true, response, data: leads };
  }

  private async handleExport(
    userId: string, 
    campaignName: string,
    format: 'json' | 'csv' = 'csv'
  ): Promise<{
    handled: boolean;
    response: string;
    data?: string;
  }> {
    const campaign = await this.findCampaign(userId, campaignName);
    if (!campaign) {
      return { handled: true, response: `❌ Campaign "${campaignName}" not found.` };
    }

    const exported = await this.manager.exportLeads(campaign.id, format);
    
    return {
      handled: true,
      response: `📤 Exported ${campaign.metrics.leadsFound} leads from "${campaignName}" in ${format.toUpperCase()} format.`,
      data: exported,
    };
  }

  private async handleUpdate(userId: string, campaignName: string, message: string): Promise<{
    handled: boolean;
    response: string;
    data?: Campaign;
  }> {
    const campaign = await this.findCampaign(userId, campaignName);
    if (!campaign) {
      return { handled: true, response: `❌ Campaign "${campaignName}" not found.` };
    }

    // Parse update parameters from message
    const lower = message.toLowerCase();
    const updates: import('./types.ts').UpdateCampaignInput = {};

    // Parse target lead count update
    const countMatch = message.match(/target\s+(\d+)\s*leads?/i);
    if (countMatch) {
      updates.goals = { targetLeadCount: parseInt(countMatch[1], 10) };
    }

    // Parse name update
    const nameMatch = message.match(/rename\s+to\s+["']([^"']+)["']/i);
    if (nameMatch) {
      updates.name = nameMatch[1];
    }

    if (Object.keys(updates).length === 0) {
      return {
        handled: true,
        response: `❌ Couldn't understand what to update. Try: "update campaign ${campaignName} target 200 leads"`,
      };
    }

    const updated = await this.manager.updateCampaign(campaign.id, updates);
    return {
      handled: true,
      response: `✅ Campaign "${updated.name}" updated!`,
      data: updated,
    };
  }

  // ============= ICP Handlers =============

  private async handleICPCommand(userId: string, message: string): Promise<{
    handled: boolean;
    response?: string;
    data?: unknown;
  }> {
    const lower = message.toLowerCase();

    // List ICPs
    if (lower.includes('list') || lower.includes('show') || lower.match(/what\s+(are|is)\s+my/)) {
      const icps = await this.manager.listICPs(userId);
      if (icps.length === 0) {
        return {
          handled: true,
          response: `📭 No ICP profiles found. Tell me about your ideal customer to create one!`,
        };
      }

      let response = `🎯 **Your ICP Profiles:**\n\n`;
      for (const icp of icps) {
        response += `**${icp.name}**${icp.isDefault ? ' ⭐ (default)' : ''}\n`;
        response += `• Product: ${icp.product.name}\n`;
        response += `• Target: ${icp.person.titles.join(', ') || 'Any role'}\n`;
        if (icp.company.industries.length > 0) {
          response += `• Industries: ${icp.company.industries.join(', ')}\n`;
        }
        response += '\n';
      }

      return { handled: true, response, data: icps };
    }

    // Create/Update ICP
    if (lower.includes('create') || lower.includes('setup') || 
        lower.includes('define') || lower.includes('my icp is') ||
        lower.includes('my ideal customer')) {
      const parsed = parseICPCreation(message);
      const icp = await this.manager.createICP(userId, parsed as CreateICPInput);
      
      return {
        handled: true,
        response: `🎯 ICP profile "${icp.name}" created! I'll use this context when creating campaigns.`,
        data: icp,
      };
    }

    return { handled: false };
  }

  // ============= Helpers =============

  private async findCampaign(userId: string, nameOrId: string): Promise<Campaign | null> {
    // Try by ID first
    const byId = await this.manager.getCampaign(nameOrId);
    if (byId && byId.userId === userId) return byId;

    // Try by name
    return this.manager.getCampaignByName(userId, nameOrId);
  }

  private generateCampaignName(parsed: ParsedCampaignCreation): string {
    const parts: string[] = [];
    
    if (parsed.businessTypes?.[0]) {
      parts.push(parsed.businessTypes[0]);
    } else if (parsed.roles?.[0]) {
      parts.push(parsed.roles[0]);
    } else {
      parts.push('leads');
    }

    if (parsed.locations?.[0]) {
      const loc = parsed.locations[0].split(',')[0];
      parts.push(loc);
    }

    const base = parts.join('-').toLowerCase().replace(/\s+/g, '-');
    const timestamp = Date.now().toString(36).slice(-4);
    
    return `${base}-${timestamp}`;
  }

  private getStatusEmoji(status: CampaignStatus): string {
    switch (status) {
      case 'draft': return '📝';
      case 'scheduled': return '📅';
      case 'running': return '🟢';
      case 'paused': return '⏸️';
      case 'completed': return '✅';
      case 'stopped': return '⏹️';
      case 'failed': return '❌';
      default: return '❓';
    }
  }
}

// ============= Singleton Instance =============

let handlerInstance: CampaignChatHandler | null = null;

export function getCampaignChatHandler(): CampaignChatHandler {
  if (!handlerInstance) {
    handlerInstance = new CampaignChatHandler();
  }
  return handlerInstance;
}

export function resetCampaignChatHandler(): void {
  handlerInstance = null;
}
