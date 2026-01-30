/**
 * Base Agent - Abstract base class for all scraping agents
 * 
 * Provides common functionality:
 * - HTTP fetching with retry and circuit breaker
 * - Rate limiting
 * - Metrics collection
 * - Error handling
 */

import type { BusinessLead, RankedSource, ParsedQuery, ScrapeResult, ScrapeMetrics } from '../types/index.ts';
import { createLogger, circuitRegistry, withRetry, metrics } from '../utils/index.ts';

const logger = createLogger('base-agent');

export interface FetchOptions {
  headers?: Record<string, string>;
  timeout?: number;
  followRedirects?: boolean;
}

const DEFAULT_HEADERS: Record<string, string> = {
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.5',
  'Accept-Encoding': 'gzip, deflate, br',
  'DNT': '1',
  'Connection': 'keep-alive',
  'Upgrade-Insecure-Requests': '1',
};

export abstract class BaseAgent {
  protected name: string;
  protected domain: string;
  protected logger: ReturnType<typeof createLogger>;

  constructor(name: string, domain: string) {
    this.name = name;
    this.domain = domain;
    this.logger = createLogger(`agent:${name}`);
  }

  /**
   * Check if this agent can handle a given source
   */
  abstract canHandle(source: RankedSource): boolean;

  /**
   * Scrape a source for leads
   */
  abstract scrape(source: RankedSource, query: ParsedQuery): Promise<BusinessLead[]>;

  /**
   * Fetch a URL with retry and circuit breaker
   */
  protected async fetch(url: string, options: FetchOptions = {}): Promise<Response> {
    const circuit = circuitRegistry.get(this.domain);
    
    return circuit.execute(async () => {
      return withRetry(async () => {
        const controller = new AbortController();
        const timeout = setTimeout(
          () => controller.abort(), 
          options.timeout || 30000
        );

        try {
          const response = await fetch(url, {
            headers: { ...DEFAULT_HEADERS, ...options.headers },
            signal: controller.signal,
            redirect: options.followRedirects !== false ? 'follow' : 'manual',
          });

          if (!response.ok) {
            throw new Error(`HTTP ${response.status}: ${response.statusText}`);
          }

          return response;
        } finally {
          clearTimeout(timeout);
        }
      }, { maxAttempts: 2 }, `fetch:${this.domain}`);
    });
  }

  /**
   * Fetch and parse HTML
   */
  protected async fetchHTML(url: string, options: FetchOptions = {}): Promise<string> {
    const response = await this.fetch(url, options);
    return response.text();
  }

  /**
   * Fetch and parse JSON
   */
  protected async fetchJSON<T>(url: string, options: FetchOptions = {}): Promise<T> {
    const response = await this.fetch(url, {
      ...options,
      headers: {
        ...options.headers,
        'Accept': 'application/json',
      },
    });
    return response.json();
  }

  /**
   * Execute scrape with metrics collection
   */
  async execute(source: RankedSource, query: ParsedQuery): Promise<ScrapeResult> {
    const startTime = new Date();
    const start = performance.now();

    try {
      this.logger.info('Starting scrape', {
        source: source.domain,
        url: source.url,
        query: query.rawQuery,
      });

      const leads = await this.scrape(source, query);
      const endTime = new Date();
      const durationMs = performance.now() - start;

      // Record metrics
      metrics.recordSourceRequest(source.domain, true, durationMs, leads.length);

      const result: ScrapeResult = {
        source: source.name,
        url: source.url,
        success: true,
        leads,
        metrics: {
          startTime,
          endTime,
          durationMs: Math.round(durationMs),
          requestCount: 1, // Simplified for now
          bytesDownloaded: 0, // Would need response tracking
          leadsFound: leads.length,
          pagesScraped: 1,
        },
      };

      this.logger.info('Scrape completed', {
        source: source.domain,
        leadsFound: leads.length,
        durationMs: Math.round(durationMs),
      });

      return result;

    } catch (error) {
      const endTime = new Date();
      const durationMs = performance.now() - start;
      const errorMessage = error instanceof Error ? error.message : String(error);

      // Record failure
      metrics.recordSourceRequest(source.domain, false, durationMs, 0);

      this.logger.error('Scrape failed', {
        source: source.domain,
        error: errorMessage,
        durationMs: Math.round(durationMs),
      });

      return {
        source: source.name,
        url: source.url,
        success: false,
        leads: [],
        error: errorMessage,
        metrics: {
          startTime,
          endTime,
          durationMs: Math.round(durationMs),
          requestCount: 1,
          bytesDownloaded: 0,
          leadsFound: 0,
          pagesScraped: 0,
        },
      };
    }
  }

  /**
   * Helper to generate a unique ID for a lead
   */
  protected generateLeadId(source: string, identifier: string): string {
    return `${source}:${identifier}`.replace(/[^a-zA-Z0-9:_-]/g, '_');
  }

  /**
   * Helper to normalize phone numbers
   */
  protected normalizePhone(phone: string): string {
    const digits = phone.replace(/\D/g, '');
    if (digits.length === 10) {
      return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
    }
    if (digits.length === 11 && digits[0] === '1') {
      return `(${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7)}`;
    }
    return phone;
  }

  /**
   * Helper to clean business names
   */
  protected cleanBusinessName(name: string): string {
    return name
      .replace(/\s+/g, ' ')
      .replace(/&amp;/g, '&')
      .trim();
  }

  /**
   * Parse simple patterns from HTML (for agents without full DOM parsing)
   */
  protected extractPattern(html: string, pattern: RegExp): string[] {
    const matches: string[] = [];
    let match;
    while ((match = pattern.exec(html)) !== null) {
      if (match[1]) matches.push(match[1]);
    }
    return matches;
  }

  /**
   * Extract email addresses from text
   */
  protected extractEmails(text: string): string[] {
    const pattern = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
    const matches = text.match(pattern) || [];
    // Filter out common false positives
    return matches.filter(email => 
      !email.includes('example.com') &&
      !email.includes('domain.com') &&
      !email.startsWith('no-reply') &&
      !email.startsWith('noreply')
    );
  }

  /**
   * Extract phone numbers from text
   */
  protected extractPhones(text: string): string[] {
    const patterns = [
      /\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/g,
      /\d{3}[-.\s]\d{3}[-.\s]\d{4}/g,
    ];
    
    const phones = new Set<string>();
    for (const pattern of patterns) {
      const matches = text.match(pattern) || [];
      for (const match of matches) {
        const digits = match.replace(/\D/g, '');
        if (digits.length >= 10) {
          phones.add(this.normalizePhone(match));
        }
      }
    }
    return Array.from(phones);
  }
}

/**
 * Registry to store all available agents
 */
class AgentRegistry {
  private agents: BaseAgent[] = [];

  register(agent: BaseAgent): void {
    this.agents.push(agent);
    logger.debug(`Registered agent: ${agent['name']}`);
  }

  findAgent(source: RankedSource): BaseAgent | undefined {
    return this.agents.find(agent => agent.canHandle(source));
  }

  getAll(): BaseAgent[] {
    return [...this.agents];
  }
}

export const agentRegistry = new AgentRegistry();
