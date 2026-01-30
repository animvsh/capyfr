/**
 * Agents Index - Export all agents and the registry
 */

export { BaseAgent, agentRegistry, type FetchOptions } from './base-agent.ts';

// Import demo agent first (activates with DEMO_MODE=true)
import './demo-agent.ts';

// Import agents to register them
import './google-agent.ts';
import './yelp-agent.ts';
import './bbb-agent.ts';
import './chamber-agent.ts';
import './dynamic-scraper.ts';  // Fallback, registered last

// Re-export for direct use
export { GoogleAgent } from './google-agent.ts';
export { YelpAgent } from './yelp-agent.ts';
export { BBBAgent } from './bbb-agent.ts';
export { ChamberAgent } from './chamber-agent.ts';
export { DynamicScraper } from './dynamic-scraper.ts';

// Export deduplication functions
export { deduplicateLeads, findPotentialDuplicates } from './deduplicator.ts';
