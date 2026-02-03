/**
 * Campaign Module Index
 * 
 * Exports all campaign-related functionality.
 */

// Types
export type {
  Campaign,
  CampaignStatus,
  CampaignPriority,
  CampaignSchedule,
  CampaignTargeting,
  CampaignGoals,
  CampaignMetrics,
  CampaignLead,
  CampaignEvent,
  CampaignEventType,
  CampaignRunRecord,
  CampaignCommand,
  ParsedCampaignCommand,
  CreateCampaignInput,
  UpdateCampaignInput,
  ICP,
  ICPCompanyProfile,
  ICPPersonProfile,
  ICPProduct,
  CreateICPInput,
} from './types.ts';

export {
  DEFAULT_SCHEDULE,
  DEFAULT_GOALS,
  DEFAULT_TARGETING,
} from './types.ts';

// Store
export type { ICampaignStore } from './store.ts';
export {
  InMemoryCampaignStore,
  getCampaignStore,
  setCampaignStore,
  resetCampaignStore,
} from './store.ts';

// Manager
export {
  CampaignManager,
  getCampaignManager,
  resetCampaignManager,
} from './manager.ts';

// Chat Handler
export {
  CampaignChatHandler,
  getCampaignChatHandler,
  resetCampaignChatHandler,
  parseCampaignCommand,
  parseCampaignCreation,
  parseICPCreation,
  isICPCommand,
} from './chat-handler.ts';
