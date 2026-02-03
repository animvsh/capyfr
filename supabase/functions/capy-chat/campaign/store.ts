/**
 * Campaign Store
 * 
 * In-memory store for campaigns and ICPs.
 * Designed with interface that can easily be swapped for database implementation.
 */

import type {
  Campaign,
  CampaignLead,
  CampaignEvent,
  CampaignStatus,
  ICP,
  CreateCampaignInput,
  UpdateCampaignInput,
  CreateICPInput,
} from './types.ts';

import {
  DEFAULT_SCHEDULE,
  DEFAULT_GOALS,
  DEFAULT_TARGETING,
} from './types.ts';

// Re-export defaults for use in store
export { DEFAULT_SCHEDULE, DEFAULT_GOALS, DEFAULT_TARGETING } from './types.ts';

// ============= Store Interface =============

export interface ICampaignStore {
  // Campaign CRUD
  createCampaign(userId: string, input: CreateCampaignInput): Promise<Campaign>;
  getCampaign(campaignId: string): Promise<Campaign | null>;
  getCampaignByName(userId: string, name: string): Promise<Campaign | null>;
  listCampaigns(userId: string, status?: CampaignStatus): Promise<Campaign[]>;
  updateCampaign(campaignId: string, input: UpdateCampaignInput): Promise<Campaign>;
  deleteCampaign(campaignId: string): Promise<boolean>;
  
  // Campaign state
  updateCampaignStatus(campaignId: string, status: CampaignStatus, error?: string): Promise<Campaign>;
  updateCampaignMetrics(campaignId: string, metrics: Partial<Campaign['metrics']>): Promise<Campaign>;
  
  // Leads
  addLead(campaignId: string, lead: Omit<CampaignLead, 'id' | 'campaignId' | 'foundAt'>): Promise<CampaignLead>;
  getLeads(campaignId: string, limit?: number, offset?: number): Promise<CampaignLead[]>;
  getLeadCount(campaignId: string): Promise<number>;
  
  // Events
  addEvent(campaignId: string, type: CampaignEvent['type'], message: string, data?: Record<string, unknown>): Promise<CampaignEvent>;
  getEvents(campaignId: string, limit?: number): Promise<CampaignEvent[]>;
  
  // ICP CRUD
  createICP(userId: string, input: CreateICPInput): Promise<ICP>;
  getICP(icpId: string): Promise<ICP | null>;
  listICPs(userId: string): Promise<ICP[]>;
  updateICP(icpId: string, input: Partial<CreateICPInput>): Promise<ICP>;
  deleteICP(icpId: string): Promise<boolean>;
  getDefaultICP(userId: string): Promise<ICP | null>;
  
  // Utility
  getActiveCampaigns(): Promise<Campaign[]>;
  getScheduledCampaigns(): Promise<Campaign[]>;
}

// ============= In-Memory Implementation =============

export class InMemoryCampaignStore implements ICampaignStore {
  private campaigns: Map<string, Campaign> = new Map();
  private icps: Map<string, ICP> = new Map();
  private events: Map<string, CampaignEvent[]> = new Map();
  private idCounter = 0;

  private generateId(prefix: string): string {
    return `${prefix}_${Date.now()}_${++this.idCounter}`;
  }

  // ============= Campaign CRUD =============

  async createCampaign(userId: string, input: CreateCampaignInput): Promise<Campaign> {
    const id = this.generateId('camp');
    const now = new Date();

    const campaign: Campaign = {
      id,
      userId,
      name: input.name,
      description: input.description,
      targeting: {
        query: input.targeting.query,
        locations: input.targeting.locations || [],
        businessTypes: input.targeting.businessTypes,
        roles: input.targeting.roles,
        industries: input.targeting.industries,
        minRating: input.targeting.minRating,
        requireEmail: input.targeting.requireEmail ?? false,
        requirePhone: input.targeting.requirePhone ?? false,
        excludeCompanies: input.targeting.excludeCompanies,
        excludeDomains: input.targeting.excludeDomains,
      },
      schedule: {
        ...DEFAULT_SCHEDULE,
        ...input.schedule,
      },
      goals: {
        ...DEFAULT_GOALS,
        ...input.goals,
      },
      icpId: input.icpId,
      priority: input.priority || 'normal',
      status: input.startImmediately ? 'running' : 'draft',
      metrics: {
        leadsFound: 0,
        leadsWithEmail: 0,
        leadsWithPhone: 0,
        searchesRun: 0,
        sourcesUsed: [],
        averageConfidence: 0,
        duplicatesRemoved: 0,
        errorsEncountered: 0,
      },
      leads: [],
      createdAt: now,
      updatedAt: now,
      startedAt: input.startImmediately ? now : undefined,
      errorCount: 0,
      runHistory: [],
    };

    this.campaigns.set(id, campaign);
    this.events.set(id, []);
    
    await this.addEvent(id, 'created', `Campaign "${input.name}" created`);
    
    if (input.startImmediately) {
      await this.addEvent(id, 'started', 'Campaign started immediately');
    }

    return campaign;
  }

  async getCampaign(campaignId: string): Promise<Campaign | null> {
    return this.campaigns.get(campaignId) || null;
  }

  async getCampaignByName(userId: string, name: string): Promise<Campaign | null> {
    const normalizedName = name.toLowerCase().trim();
    for (const campaign of this.campaigns.values()) {
      if (campaign.userId === userId && 
          campaign.name.toLowerCase().trim() === normalizedName) {
        return campaign;
      }
    }
    return null;
  }

  async listCampaigns(userId: string, status?: CampaignStatus): Promise<Campaign[]> {
    const campaigns: Campaign[] = [];
    for (const campaign of this.campaigns.values()) {
      if (campaign.userId === userId) {
        if (!status || campaign.status === status) {
          campaigns.push(campaign);
        }
      }
    }
    return campaigns.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  }

  async updateCampaign(campaignId: string, input: UpdateCampaignInput): Promise<Campaign> {
    const campaign = this.campaigns.get(campaignId);
    if (!campaign) {
      throw new Error(`Campaign ${campaignId} not found`);
    }

    const updated: Campaign = {
      ...campaign,
      name: input.name ?? campaign.name,
      description: input.description ?? campaign.description,
      targeting: input.targeting 
        ? { ...campaign.targeting, ...input.targeting }
        : campaign.targeting,
      schedule: input.schedule
        ? { ...campaign.schedule, ...input.schedule }
        : campaign.schedule,
      goals: input.goals
        ? { ...campaign.goals, ...input.goals }
        : campaign.goals,
      icpId: input.icpId ?? campaign.icpId,
      priority: input.priority ?? campaign.priority,
      updatedAt: new Date(),
    };

    this.campaigns.set(campaignId, updated);
    return updated;
  }

  async deleteCampaign(campaignId: string): Promise<boolean> {
    const campaign = this.campaigns.get(campaignId);
    if (!campaign) return false;
    
    // Don't delete running campaigns
    if (campaign.status === 'running') {
      throw new Error('Cannot delete a running campaign. Stop it first.');
    }
    
    this.campaigns.delete(campaignId);
    this.events.delete(campaignId);
    return true;
  }

  // ============= Campaign State =============

  async updateCampaignStatus(
    campaignId: string, 
    status: CampaignStatus, 
    error?: string
  ): Promise<Campaign> {
    const campaign = this.campaigns.get(campaignId);
    if (!campaign) {
      throw new Error(`Campaign ${campaignId} not found`);
    }

    const now = new Date();
    const updated: Campaign = {
      ...campaign,
      status,
      updatedAt: now,
      lastError: error || campaign.lastError,
      errorCount: error ? campaign.errorCount + 1 : campaign.errorCount,
    };

    // Update timestamps based on status
    if (status === 'running' && !campaign.startedAt) {
      updated.startedAt = now;
    }
    if (status === 'completed' || status === 'stopped' || status === 'failed') {
      updated.completedAt = now;
    }

    this.campaigns.set(campaignId, updated);

    // Log event
    const eventType = status === 'running' ? 'started' :
                     status === 'paused' ? 'paused' :
                     status === 'stopped' ? 'stopped' :
                     status === 'completed' ? 'completed' :
                     status === 'failed' ? 'failed' : 'created';
    
    await this.addEvent(campaignId, eventType, 
      error ? `Status changed to ${status}: ${error}` : `Status changed to ${status}`
    );

    return updated;
  }

  async updateCampaignMetrics(
    campaignId: string, 
    metrics: Partial<Campaign['metrics']>
  ): Promise<Campaign> {
    const campaign = this.campaigns.get(campaignId);
    if (!campaign) {
      throw new Error(`Campaign ${campaignId} not found`);
    }

    const updated: Campaign = {
      ...campaign,
      metrics: { ...campaign.metrics, ...metrics },
      updatedAt: new Date(),
    };

    this.campaigns.set(campaignId, updated);
    return updated;
  }

  // ============= Leads =============

  async addLead(
    campaignId: string, 
    leadData: Omit<CampaignLead, 'id' | 'campaignId' | 'foundAt'>
  ): Promise<CampaignLead> {
    const campaign = this.campaigns.get(campaignId);
    if (!campaign) {
      throw new Error(`Campaign ${campaignId} not found`);
    }

    const lead: CampaignLead = {
      ...leadData,
      id: this.generateId('lead'),
      campaignId,
      foundAt: new Date(),
    };

    campaign.leads.push(lead);
    
    // Update metrics
    campaign.metrics.leadsFound++;
    if (lead.email) campaign.metrics.leadsWithEmail++;
    if (lead.phone) campaign.metrics.leadsWithPhone++;
    campaign.metrics.lastSearchAt = new Date();
    
    // Recalculate average confidence
    const totalConfidence = campaign.leads.reduce((sum, l) => sum + l.confidence, 0);
    campaign.metrics.averageConfidence = totalConfidence / campaign.leads.length;
    
    campaign.updatedAt = new Date();
    this.campaigns.set(campaignId, campaign);

    return lead;
  }

  async getLeads(campaignId: string, limit = 100, offset = 0): Promise<CampaignLead[]> {
    const campaign = this.campaigns.get(campaignId);
    if (!campaign) return [];
    return campaign.leads.slice(offset, offset + limit);
  }

  async getLeadCount(campaignId: string): Promise<number> {
    const campaign = this.campaigns.get(campaignId);
    return campaign?.leads.length || 0;
  }

  // ============= Events =============

  async addEvent(
    campaignId: string, 
    type: CampaignEvent['type'], 
    message: string, 
    data?: Record<string, unknown>
  ): Promise<CampaignEvent> {
    const event: CampaignEvent = {
      id: this.generateId('evt'),
      campaignId,
      type,
      message,
      data,
      timestamp: new Date(),
    };

    const events = this.events.get(campaignId) || [];
    events.push(event);
    this.events.set(campaignId, events);

    return event;
  }

  async getEvents(campaignId: string, limit = 50): Promise<CampaignEvent[]> {
    const events = this.events.get(campaignId) || [];
    return events.slice(-limit).reverse();
  }

  // ============= ICP CRUD =============

  async createICP(userId: string, input: CreateICPInput): Promise<ICP> {
    const id = this.generateId('icp');
    const now = new Date();

    // If this is set as default, unset other defaults
    if (input.isDefault) {
      for (const icp of this.icps.values()) {
        if (icp.userId === userId && icp.isDefault) {
          icp.isDefault = false;
          this.icps.set(icp.id, icp);
        }
      }
    }

    const icp: ICP = {
      id,
      userId,
      name: input.name,
      description: input.description,
      product: input.product,
      company: {
        industries: input.company?.industries || [],
        companySize: input.company?.companySize,
        revenue: input.company?.revenue,
        fundingStage: input.company?.fundingStage,
        techStack: input.company?.techStack,
        locations: input.company?.locations,
        keywords: input.company?.keywords,
      },
      person: {
        titles: input.person?.titles || [],
        seniority: input.person?.seniority || [],
        departments: input.person?.departments || [],
      },
      messaging: input.messaging,
      createdAt: now,
      updatedAt: now,
      isDefault: input.isDefault || false,
    };

    this.icps.set(id, icp);
    return icp;
  }

  async getICP(icpId: string): Promise<ICP | null> {
    return this.icps.get(icpId) || null;
  }

  async listICPs(userId: string): Promise<ICP[]> {
    const icps: ICP[] = [];
    for (const icp of this.icps.values()) {
      if (icp.userId === userId) {
        icps.push(icp);
      }
    }
    return icps.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  }

  async updateICP(icpId: string, input: Partial<CreateICPInput>): Promise<ICP> {
    const icp = this.icps.get(icpId);
    if (!icp) {
      throw new Error(`ICP ${icpId} not found`);
    }

    const updated: ICP = {
      ...icp,
      name: input.name ?? icp.name,
      description: input.description ?? icp.description,
      product: input.product ?? icp.product,
      company: input.company ? { ...icp.company, ...input.company } : icp.company,
      person: input.person ? { ...icp.person, ...input.person } : icp.person,
      messaging: input.messaging ?? icp.messaging,
      isDefault: input.isDefault ?? icp.isDefault,
      updatedAt: new Date(),
    };

    this.icps.set(icpId, updated);
    return updated;
  }

  async deleteICP(icpId: string): Promise<boolean> {
    return this.icps.delete(icpId);
  }

  async getDefaultICP(userId: string): Promise<ICP | null> {
    for (const icp of this.icps.values()) {
      if (icp.userId === userId && icp.isDefault) {
        return icp;
      }
    }
    return null;
  }

  // ============= Utility =============

  async getActiveCampaigns(): Promise<Campaign[]> {
    const campaigns: Campaign[] = [];
    for (const campaign of this.campaigns.values()) {
      if (campaign.status === 'running') {
        campaigns.push(campaign);
      }
    }
    return campaigns;
  }

  async getScheduledCampaigns(): Promise<Campaign[]> {
    const now = new Date();
    const campaigns: Campaign[] = [];
    for (const campaign of this.campaigns.values()) {
      if (campaign.status === 'scheduled' && 
          campaign.schedule.startTime && 
          campaign.schedule.startTime <= now) {
        campaigns.push(campaign);
      }
    }
    return campaigns;
  }

  // For testing - clear all data
  clear(): void {
    this.campaigns.clear();
    this.icps.clear();
    this.events.clear();
    this.idCounter = 0;
  }

  // For debugging
  getStats(): { campaigns: number; icps: number; totalLeads: number } {
    let totalLeads = 0;
    for (const campaign of this.campaigns.values()) {
      totalLeads += campaign.leads.length;
    }
    return {
      campaigns: this.campaigns.size,
      icps: this.icps.size,
      totalLeads,
    };
  }
}

// ============= Singleton Instance =============

let storeInstance: ICampaignStore | null = null;

export function getCampaignStore(): ICampaignStore {
  if (!storeInstance) {
    storeInstance = new InMemoryCampaignStore();
  }
  return storeInstance;
}

// For testing - allows injecting mock store
export function setCampaignStore(store: ICampaignStore): void {
  storeInstance = store;
}

export function resetCampaignStore(): void {
  if (storeInstance instanceof InMemoryCampaignStore) {
    storeInstance.clear();
  }
  storeInstance = null;
}
