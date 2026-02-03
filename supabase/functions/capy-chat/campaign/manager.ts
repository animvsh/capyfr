/**
 * Campaign Manager
 * 
 * Manages campaign lifecycle, execution, and automation.
 * Integrates with the existing CapyBrain for lead discovery.
 */

import type {
  Campaign,
  CampaignStatus,
  CampaignLead,
  CreateCampaignInput,
  UpdateCampaignInput,
  ICP,
  CampaignRunRecord,
} from './types.ts';

import { getCampaignStore, type ICampaignStore } from './store.ts';
import { CapyBrain } from '../brain/reasoning-loop.ts';
import type { Business, Person, StatusCallback } from '../types.ts';

// ============= Campaign Runner State =============

interface RunningCampaign {
  campaignId: string;
  abortController: AbortController;
  currentRunId: string;
  promise: Promise<void>;
}

// ============= Campaign Manager =============

export class CampaignManager {
  private store: ICampaignStore;
  private runningCampaigns: Map<string, RunningCampaign> = new Map();
  private schedulerInterval: ReturnType<typeof setInterval> | null = null;

  constructor(store?: ICampaignStore) {
    this.store = store || getCampaignStore();
  }

  // ============= Campaign CRUD =============

  async createCampaign(userId: string, input: CreateCampaignInput): Promise<Campaign> {
    // Validate input
    if (!input.name?.trim()) {
      throw new Error('Campaign name is required');
    }
    if (!input.targeting?.query?.trim()) {
      throw new Error('Search query is required');
    }

    // Check for duplicate name
    const existing = await this.store.getCampaignByName(userId, input.name);
    if (existing) {
      throw new Error(`Campaign "${input.name}" already exists`);
    }

    const campaign = await this.store.createCampaign(userId, input);

    // If start immediately, begin execution
    if (input.startImmediately) {
      this.startCampaignExecution(campaign.id).catch(err => {
        console.error(`Failed to start campaign ${campaign.id}:`, err);
      });
    }

    return campaign;
  }

  async getCampaign(campaignId: string): Promise<Campaign | null> {
    return this.store.getCampaign(campaignId);
  }

  async getCampaignByName(userId: string, name: string): Promise<Campaign | null> {
    return this.store.getCampaignByName(userId, name);
  }

  async listCampaigns(userId: string, status?: CampaignStatus): Promise<Campaign[]> {
    return this.store.listCampaigns(userId, status);
  }

  async updateCampaign(campaignId: string, input: UpdateCampaignInput): Promise<Campaign> {
    const campaign = await this.store.getCampaign(campaignId);
    if (!campaign) {
      throw new Error(`Campaign ${campaignId} not found`);
    }

    // Don't allow updating certain fields while running
    if (campaign.status === 'running') {
      if (input.targeting?.query || input.targeting?.locations) {
        throw new Error('Cannot change query or locations while campaign is running');
      }
    }

    const updated = await this.store.updateCampaign(campaignId, input);
    await this.store.addEvent(campaignId, 'targeting_changed', 'Campaign settings updated');
    
    return updated;
  }

  async deleteCampaign(campaignId: string): Promise<boolean> {
    const campaign = await this.store.getCampaign(campaignId);
    if (!campaign) return false;

    // Stop if running
    if (campaign.status === 'running') {
      await this.stopCampaign(campaignId);
    }

    return this.store.deleteCampaign(campaignId);
  }

  // ============= Campaign Control =============

  async startCampaign(campaignId: string): Promise<Campaign> {
    const campaign = await this.store.getCampaign(campaignId);
    if (!campaign) {
      throw new Error(`Campaign ${campaignId} not found`);
    }

    if (campaign.status === 'running') {
      throw new Error('Campaign is already running');
    }

    if (campaign.status === 'completed') {
      throw new Error('Campaign is already completed. Create a new campaign or update goals.');
    }

    // Update status
    const updated = await this.store.updateCampaignStatus(campaignId, 'running');

    // Start execution
    this.startCampaignExecution(campaignId).catch(err => {
      console.error(`Campaign ${campaignId} execution error:`, err);
    });

    return updated;
  }

  async pauseCampaign(campaignId: string): Promise<Campaign> {
    const campaign = await this.store.getCampaign(campaignId);
    if (!campaign) {
      throw new Error(`Campaign ${campaignId} not found`);
    }

    if (campaign.status !== 'running') {
      throw new Error('Can only pause a running campaign');
    }

    // Abort the current execution
    const running = this.runningCampaigns.get(campaignId);
    if (running) {
      running.abortController.abort('Campaign paused by user');
      this.runningCampaigns.delete(campaignId);
    }

    return this.store.updateCampaignStatus(campaignId, 'paused');
  }

  async resumeCampaign(campaignId: string): Promise<Campaign> {
    const campaign = await this.store.getCampaign(campaignId);
    if (!campaign) {
      throw new Error(`Campaign ${campaignId} not found`);
    }

    if (campaign.status !== 'paused') {
      throw new Error('Can only resume a paused campaign');
    }

    const updated = await this.store.updateCampaignStatus(campaignId, 'running');
    
    // Restart execution
    this.startCampaignExecution(campaignId).catch(err => {
      console.error(`Campaign ${campaignId} execution error:`, err);
    });

    return updated;
  }

  async stopCampaign(campaignId: string): Promise<Campaign> {
    const campaign = await this.store.getCampaign(campaignId);
    if (!campaign) {
      throw new Error(`Campaign ${campaignId} not found`);
    }

    // Abort if running
    const running = this.runningCampaigns.get(campaignId);
    if (running) {
      running.abortController.abort('Campaign stopped by user');
      this.runningCampaigns.delete(campaignId);
    }

    return this.store.updateCampaignStatus(campaignId, 'stopped');
  }

  // ============= Campaign Execution =============

  private async startCampaignExecution(campaignId: string): Promise<void> {
    const campaign = await this.store.getCampaign(campaignId);
    if (!campaign) return;

    // Check if already running
    if (this.runningCampaigns.has(campaignId)) {
      console.warn(`Campaign ${campaignId} is already being executed`);
      return;
    }

    const abortController = new AbortController();
    const runId = `run_${Date.now()}`;

    // Create run record
    const runRecord: CampaignRunRecord = {
      id: runId,
      startedAt: new Date(),
      leadsFound: 0,
      searchesRun: 0,
      errors: [],
      status: 'running',
    };

    // Add to campaign history
    campaign.runHistory.push(runRecord);
    await this.store.updateCampaign(campaignId, {});

    // Start execution
    const promise = this.executeCampaign(campaign, abortController.signal, runRecord);

    this.runningCampaigns.set(campaignId, {
      campaignId,
      abortController,
      currentRunId: runId,
      promise,
    });

    // Handle completion
    promise.finally(() => {
      this.runningCampaigns.delete(campaignId);
    });
  }

  private async executeCampaign(
    campaign: Campaign,
    signal: AbortSignal,
    runRecord: CampaignRunRecord
  ): Promise<void> {
    const { targeting, goals, schedule } = campaign;
    
    // Get ICP if configured
    let icp: ICP | null = null;
    if (campaign.icpId) {
      icp = await this.store.getICP(campaign.icpId);
    }

    // Build search queries from targeting and ICP
    const queries = this.buildSearchQueries(targeting, icp);

    try {
      for (const query of queries) {
        if (signal.aborted) break;

        // Check if we've reached our goal
        const currentCampaign = await this.store.getCampaign(campaign.id);
        if (!currentCampaign) break;
        
        if (currentCampaign.metrics.leadsFound >= goals.targetLeadCount) {
          await this.store.updateCampaignStatus(campaign.id, 'completed');
          runRecord.status = 'completed';
          break;
        }

        // Natural delay between searches
        const delay = this.calculateDelay(schedule);
        await this.sleep(delay, signal);
        if (signal.aborted) break;

        // Check rate limits
        if (!this.checkRateLimits(currentCampaign)) {
          // Wait until next hour
          await this.store.addEvent(campaign.id, 'search_started', 
            'Rate limit reached, waiting...');
          await this.sleep(60000, signal); // Wait 1 minute
          continue;
        }

        // Run the search
        await this.runSearch(campaign.id, query, icp, runRecord);
        runRecord.searchesRun++;
      }

      // Update final run record
      runRecord.completedAt = new Date();
      if (!signal.aborted && runRecord.status === 'running') {
        runRecord.status = 'completed';
        
        // Check if campaign is complete
        const finalCampaign = await this.store.getCampaign(campaign.id);
        if (finalCampaign && finalCampaign.metrics.leadsFound >= goals.targetLeadCount) {
          await this.store.updateCampaignStatus(campaign.id, 'completed');
        } else if (finalCampaign && !schedule.runContinuously) {
          await this.store.updateCampaignStatus(campaign.id, 'completed');
        }
      }

    } catch (error) {
      if ((error as Error).name === 'AbortError' || signal.aborted) {
        runRecord.status = 'stopped';
      } else {
        runRecord.status = 'failed';
        runRecord.errors.push((error as Error).message);
        await this.store.updateCampaignStatus(
          campaign.id, 
          'failed', 
          (error as Error).message
        );
      }
      runRecord.completedAt = new Date();
    }

    // Update run record in campaign
    const updatedCampaign = await this.store.getCampaign(campaign.id);
    if (updatedCampaign) {
      const runIndex = updatedCampaign.runHistory.findIndex(r => r.id === runRecord.id);
      if (runIndex >= 0) {
        updatedCampaign.runHistory[runIndex] = runRecord;
      }
    }
  }

  private buildSearchQueries(
    targeting: Campaign['targeting'], 
    icp: ICP | null
  ): string[] {
    const queries: string[] = [];
    
    // Base query
    let baseQuery = targeting.query;

    // Enhance with ICP if available
    if (icp) {
      // Add industry context
      if (icp.company.industries.length > 0 && !targeting.industries?.length) {
        baseQuery += ` ${icp.company.industries[0]}`;
      }
      // Add role context
      if (icp.person.titles.length > 0 && !targeting.roles?.length) {
        baseQuery += ` ${icp.person.titles[0]}`;
      }
    }

    // Generate queries for each location
    if (targeting.locations.length > 0) {
      for (const location of targeting.locations) {
        queries.push(`${baseQuery} in ${location}`);
      }
    } else {
      queries.push(baseQuery);
    }

    // Add business type variations
    if (targeting.businessTypes?.length) {
      const expandedQueries: string[] = [];
      for (const query of queries) {
        for (const type of targeting.businessTypes) {
          expandedQueries.push(query.replace(targeting.query, `${type} ${targeting.query}`));
        }
      }
      if (expandedQueries.length > 0) {
        queries.push(...expandedQueries);
      }
    }

    return queries;
  }

  private async runSearch(
    campaignId: string,
    query: string,
    icp: ICP | null,
    runRecord: CampaignRunRecord
  ): Promise<void> {
    const campaign = await this.store.getCampaign(campaignId);
    if (!campaign) return;

    await this.store.addEvent(campaignId, 'search_started', `Searching: "${query}"`);

    // Create status callback
    const emit: StatusCallback = async (type, message, data) => {
      // Log to events for important status changes
      if (type === 'complete' || type === 'error') {
        await this.store.addEvent(campaignId, 
          type === 'error' ? 'error' : 'search_completed', 
          message, 
          data
        );
      }
    };

    // Run the brain
    const brain = new CapyBrain(campaign.userId, campaignId, emit);
    
    try {
      const results = await brain.investigate(query);

      if (results.success) {
        // Add leads that match our targeting criteria
        for (const lead of results.leads) {
          if (this.leadMatchesCriteria(lead, campaign.targeting, icp)) {
            await this.addLeadFromResult(campaignId, lead);
            runRecord.leadsFound++;
          }
        }

        // Update metrics
        await this.store.updateCampaignMetrics(campaignId, {
          searchesRun: campaign.metrics.searchesRun + 1,
          sourcesUsed: [...new Set([...campaign.metrics.sourcesUsed, ...results.sourcesTried])],
        });
      } else {
        runRecord.errors.push(results.reasoning.join('; '));
        await this.store.updateCampaignMetrics(campaignId, {
          errorsEncountered: campaign.metrics.errorsEncountered + 1,
        });
      }

    } catch (error) {
      runRecord.errors.push((error as Error).message);
      await this.store.addEvent(campaignId, 'error', (error as Error).message);
    }
  }

  private leadMatchesCriteria(
    lead: Business | Person,
    targeting: Campaign['targeting'],
    icp: ICP | null
  ): boolean {
    // Check email requirement
    if (targeting.requireEmail && !lead.email) {
      return false;
    }

    // Check phone requirement  
    if (targeting.requirePhone && !(lead as Business).phone) {
      return false;
    }

    // Check minimum rating
    if (targeting.minRating && (lead as Business).rating) {
      if ((lead as Business).rating! < targeting.minRating) {
        return false;
      }
    }

    // Check exclusions
    if (targeting.excludeCompanies?.length) {
      const company = (lead as Person).company || lead.name;
      if (targeting.excludeCompanies.some(exc => 
        company.toLowerCase().includes(exc.toLowerCase())
      )) {
        return false;
      }
    }

    if (targeting.excludeDomains?.length && lead.email) {
      const domain = lead.email.split('@')[1];
      if (targeting.excludeDomains.some(exc => domain?.includes(exc))) {
        return false;
      }
    }

    // Check ICP fit if available
    if (icp) {
      // Check title match for people
      if ('title' in lead && lead.title && icp.person.titles.length > 0) {
        const titleMatch = icp.person.titles.some(t => 
          lead.title!.toLowerCase().includes(t.toLowerCase())
        );
        // Don't reject, just note - ICP is guidance, not strict filter
      }
    }

    return true;
  }

  private async addLeadFromResult(
    campaignId: string, 
    result: Business | Person
  ): Promise<void> {
    const campaign = await this.store.getCampaign(campaignId);
    if (!campaign) return;

    // Check for duplicates
    const isDuplicate = campaign.leads.some(existing => 
      this.isDuplicateLead(existing, result)
    );

    if (isDuplicate) {
      await this.store.updateCampaignMetrics(campaignId, {
        duplicatesRemoved: campaign.metrics.duplicatesRemoved + 1,
      });
      return;
    }

    // Convert to CampaignLead
    const lead = await this.store.addLead(campaignId, {
      name: result.name,
      email: result.email,
      phone: (result as Business).phone,
      title: (result as Person).title,
      company: (result as Person).company,
      website: (result as Business).website,
      address: (result as Business).address,
      city: (result as Business).city,
      state: (result as Business).state,
      rating: (result as Business).rating,
      reviewCount: (result as Business).reviewCount,
      linkedinUrl: (result as Person).linkedinUrl,
      source: result.source,
      confidence: result.confidence,
    });

    await this.store.addEvent(campaignId, 'lead_found', 
      `Found lead: ${result.name}`,
      { leadId: lead.id, source: result.source }
    );
  }

  private isDuplicateLead(existing: CampaignLead, newLead: Business | Person): boolean {
    // Check by email
    if (existing.email && newLead.email && 
        existing.email.toLowerCase() === newLead.email.toLowerCase()) {
      return true;
    }

    // Check by phone
    const existingPhone = existing.phone?.replace(/\D/g, '');
    const newPhone = (newLead as Business).phone?.replace(/\D/g, '');
    if (existingPhone && newPhone && existingPhone === newPhone) {
      return true;
    }

    // Check by name similarity
    const existingName = existing.name.toLowerCase().replace(/[^a-z0-9]/g, '');
    const newName = newLead.name.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (existingName === newName) {
      return true;
    }

    return false;
  }

  private calculateDelay(schedule: Campaign['schedule']): number {
    const { minDelayBetweenSearchesMs, maxDelayBetweenSearchesMs } = schedule;
    return minDelayBetweenSearchesMs + 
      Math.random() * (maxDelayBetweenSearchesMs - minDelayBetweenSearchesMs);
  }

  private checkRateLimits(campaign: Campaign): boolean {
    const { schedule, metrics } = campaign;
    
    // Check hourly limit
    // (simplified - in production, track timestamps of recent searches)
    if (metrics.searchesRun > 0) {
      const runDurationHours = (Date.now() - campaign.startedAt!.getTime()) / (1000 * 60 * 60);
      const searchesPerHour = metrics.searchesRun / Math.max(runDurationHours, 0.1);
      if (searchesPerHour > schedule.maxSearchesPerHour) {
        return false;
      }
    }

    // Check daily limit
    if (metrics.searchesRun >= schedule.maxSearchesPerDay) {
      return false;
    }

    return true;
  }

  private sleep(ms: number, signal?: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(resolve, ms);
      if (signal) {
        signal.addEventListener('abort', () => {
          clearTimeout(timeout);
          reject(new DOMException('Aborted', 'AbortError'));
        });
      }
    });
  }

  // ============= Scheduler =============

  startScheduler(intervalMs = 60000): void {
    if (this.schedulerInterval) {
      return; // Already running
    }

    this.schedulerInterval = setInterval(() => {
      this.runSchedulerTick().catch(err => {
        console.error('Scheduler tick error:', err);
      });
    }, intervalMs);

    // Run immediately
    this.runSchedulerTick().catch(err => {
      console.error('Initial scheduler tick error:', err);
    });
  }

  stopScheduler(): void {
    if (this.schedulerInterval) {
      clearInterval(this.schedulerInterval);
      this.schedulerInterval = null;
    }
  }

  private async runSchedulerTick(): Promise<void> {
    // Start scheduled campaigns
    const scheduled = await this.store.getScheduledCampaigns();
    for (const campaign of scheduled) {
      try {
        await this.startCampaign(campaign.id);
      } catch (err) {
        console.error(`Failed to start scheduled campaign ${campaign.id}:`, err);
      }
    }

    // Handle continuous campaigns that need refresh
    const active = await this.store.getActiveCampaigns();
    for (const campaign of active) {
      // Check if within active hours
      if (campaign.schedule.activeHours) {
        const now = new Date();
        const hour = now.getHours(); // TODO: Handle timezone
        const { start, end } = campaign.schedule.activeHours;
        
        if (hour < start || hour >= end) {
          // Outside active hours, pause if running
          if (!this.runningCampaigns.has(campaign.id)) {
            continue;
          }
          // Let it finish current task, just don't start new ones
        }
      }
    }
  }

  // ============= Leads & Export =============

  async getLeads(campaignId: string, limit = 100, offset = 0): Promise<CampaignLead[]> {
    return this.store.getLeads(campaignId, limit, offset);
  }

  async exportLeads(campaignId: string, format: 'json' | 'csv' = 'json'): Promise<string> {
    const campaign = await this.store.getCampaign(campaignId);
    if (!campaign) {
      throw new Error(`Campaign ${campaignId} not found`);
    }

    if (format === 'json') {
      return JSON.stringify(campaign.leads, null, 2);
    }

    // CSV format
    const headers = ['name', 'email', 'phone', 'title', 'company', 'website', 
                     'address', 'city', 'state', 'rating', 'source', 'confidence'];
    const rows = campaign.leads.map(lead => 
      headers.map(h => {
        const value = lead[h as keyof CampaignLead];
        if (value === undefined || value === null) return '';
        const str = String(value);
        // Escape CSV
        if (str.includes(',') || str.includes('"') || str.includes('\n')) {
          return `"${str.replace(/"/g, '""')}"`;
        }
        return str;
      }).join(',')
    );

    return [headers.join(','), ...rows].join('\n');
  }

  // ============= Status & Monitoring =============

  async getCampaignStatus(campaignId: string): Promise<{
    campaign: Campaign;
    isExecuting: boolean;
    events: import('./types.ts').CampaignEvent[];
  } | null> {
    const campaign = await this.store.getCampaign(campaignId);
    if (!campaign) return null;

    const events = await this.store.getEvents(campaignId, 20);
    const isExecuting = this.runningCampaigns.has(campaignId);

    return { campaign, isExecuting, events };
  }

  getRunningCampaignIds(): string[] {
    return Array.from(this.runningCampaigns.keys());
  }

  // ============= ICP Management =============

  async createICP(userId: string, input: import('./types.ts').CreateICPInput): Promise<ICP> {
    return this.store.createICP(userId, input);
  }

  async getICP(icpId: string): Promise<ICP | null> {
    return this.store.getICP(icpId);
  }

  async listICPs(userId: string): Promise<ICP[]> {
    return this.store.listICPs(userId);
  }

  async updateICP(icpId: string, input: Partial<import('./types.ts').CreateICPInput>): Promise<ICP> {
    return this.store.updateICP(icpId, input);
  }

  async deleteICP(icpId: string): Promise<boolean> {
    return this.store.deleteICP(icpId);
  }

  async getDefaultICP(userId: string): Promise<ICP | null> {
    return this.store.getDefaultICP(userId);
  }

  // ============= Cleanup =============

  async stopAll(): Promise<void> {
    const promises: Promise<void>[] = [];
    for (const [campaignId, running] of this.runningCampaigns) {
      running.abortController.abort('System shutdown');
      promises.push(running.promise.catch(() => {}));
    }
    await Promise.all(promises);
    this.runningCampaigns.clear();
    this.stopScheduler();
  }
}

// ============= Singleton Instance =============

let managerInstance: CampaignManager | null = null;

export function getCampaignManager(): CampaignManager {
  if (!managerInstance) {
    managerInstance = new CampaignManager();
  }
  return managerInstance;
}

export function resetCampaignManager(): void {
  if (managerInstance) {
    managerInstance.stopAll().catch(() => {});
  }
  managerInstance = null;
}
