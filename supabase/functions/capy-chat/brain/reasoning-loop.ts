/**
 * CAPY BRAIN - The Reasoning Loop
 * 
 * A ReAct-style agent that investigates like a human researcher on Adderall.
 * Think → Act → Observe → Reflect → Repeat until confident.
 */

import type {
  Business,
  Person,
  StatusCallback,
  Action,
  Thought,
  Observation,
  Reflection,
  InvestigationState,
  InvestigationResult,
  ParsedQuery,
  SourceType,
  BrainConfig,
} from '../types.ts';

import { DEFAULT_BRAIN_CONFIG } from '../types.ts';

import { SourceRegistry } from './sources/index.ts';
import { parseQuery } from '../intents.ts';

// ============= The Brain =============

export class CapyBrain {
  private userId: string;
  private sessionId: string;
  private emit: StatusCallback;
  private config: BrainConfig;
  private state: InvestigationState | null = null;
  private sources: SourceRegistry;
  private geminiKey: string;

  constructor(
    userId: string,
    sessionId: string,
    emit: StatusCallback,
    config: Partial<BrainConfig> = {}
  ) {
    this.userId = userId;
    this.sessionId = sessionId;
    this.emit = emit;
    this.config = { ...DEFAULT_BRAIN_CONFIG, ...config };
    this.sources = new SourceRegistry();
    this.geminiKey = Deno.env.get('GEMINI_API_KEY') || '';
  }

  /**
   * Main investigation loop - the heart of the beast
   */
  async investigate(query: string): Promise<InvestigationResult> {
    const startTime = Date.now();
    const reasoning: string[] = [];

    // Parse the query
    const parsedQuery = parseQuery(query);
    
    // Initialize state
    this.state = {
      originalQuery: query,
      parsedIntent: parsedQuery.intent,
      sourcesTried: [],
      observations: [],
      leads: [],
      currentConfidence: 0,
      iterations: 0,
      startTime: new Date(),
    };

    this.emit('thinking', `Understanding query: "${query}"`, {
      intent: parsedQuery.intent,
      location: parsedQuery.location,
      businessType: parsedQuery.businessType,
    });

    try {
      // The main ReAct loop
      while (!this.shouldStop()) {
        this.state.iterations++;

        // 1. THINK - Decide what to do next
        const thought = await this.think(parsedQuery);
        this.emit('thinking', thought.summary, { 
          reasoning: thought.reasoning,
          confidence: thought.confidence,
        });
        reasoning.push(`💭 ${thought.summary}`);

        // Check for clarification
        if (thought.clarificationQuestion) {
          return {
            success: true,
            query,
            leads: [],
            totalFound: 0,
            sourcesTried: this.state.sourcesTried,
            reasoning,
            duration: Date.now() - startTime,
            confidence: 0,
            clarificationQuestion: thought.clarificationQuestion,
          };
        }

        if (thought.shouldStop || !thought.nextAction) {
          break;
        }

        // 2. ACT - Execute the action
        const action = thought.nextAction;
        this.emit('acting', `Checking ${action.source}...`, {
          source: action.source,
          query: action.query,
        });
        reasoning.push(`🔍 Checking ${action.source}: ${action.reason}`);

        const observation = await this.act(action);
        this.state.sourcesTried.push(action.source);
        this.state.observations.push(observation);

        // 3. OBSERVE - Process results
        this.emit('observing', 
          observation.success 
            ? `Found ${observation.results.length} results from ${action.source}`
            : `${action.source} returned no results`,
          { count: observation.results.length, source: action.source }
        );
        reasoning.push(`👁 Found ${observation.results.length} results from ${action.source}`);

        // Add new leads (deduplicated) - filter out Filing and Speaker types
        if (observation.success) {
          const leads = observation.results.filter(
            (r): r is Business | Person => 'id' in r && 'confidence' in r && 'extractedAt' in r
          );
          this.mergeLeads(leads);
        }

        // 4. REFLECT - Evaluate progress
        const reflection = await this.reflect();
        this.emit('reflecting', reflection.summary, {
          confidence: reflection.confidenceLevel,
          leadsFound: reflection.leadsFound,
          quality: reflection.qualityAssessment,
        });
        reasoning.push(`🤔 ${reflection.summary}`);

        // Update confidence
        this.state.currentConfidence = reflection.confidenceLevel;

        // Check if we should pivot strategy
        if (reflection.shouldPivot && reflection.newStrategy) {
          reasoning.push(`🔄 Pivoting: ${reflection.newStrategy}`);
        }

        // Check if we should stop
        if (reflection.shouldStop) {
          break;
        }

        // Safety check: don't loop forever
        if (this.state.iterations >= this.config.maxIterations) {
          reasoning.push('⏰ Reached maximum iterations, stopping');
          break;
        }
      }

      const duration = Date.now() - startTime;

      this.emit('complete', `Found ${this.state.leads.length} leads`, {
        totalLeads: this.state.leads.length,
        sourcesTried: this.state.sourcesTried,
        duration,
      });

      // Check if we had to fall back due to unavailable sources
      const availableSources = this.sources.getAvailableSources();
      const peopleSourcesNeeded = ['discover_people', 'find_by_role', 'find_owners'].includes(parsedQuery.intent);
      const peopleSourcesAvailable = ['linkedin', 'apollo', 'crunchbase'].some(s => availableSources.includes(s as SourceType));
      
      const warnings: string[] = [];
      if (peopleSourcesNeeded && !peopleSourcesAvailable) {
        warnings.push('People search sources (LinkedIn, Apollo, Crunchbase) are unavailable. Results may be limited to businesses. Configure GEMINI_API_KEY, SERPER_API_KEY, or APOLLO_API_KEY for better results.');
      }
      
      return {
        success: true,
        query,
        leads: this.state.leads,
        totalFound: this.state.leads.length,
        sourcesTried: this.state.sourcesTried,
        reasoning,
        duration,
        confidence: this.state.currentConfidence,
        warnings: warnings.length > 0 ? warnings : undefined,
      };

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      this.emit('error', `Investigation failed: ${errorMessage}`);
      reasoning.push(`❌ Error: ${errorMessage}`);

      return {
        success: false,
        query,
        leads: this.state?.leads || [],
        totalFound: this.state?.leads.length || 0,
        sourcesTried: this.state?.sourcesTried || [],
        reasoning,
        duration: Date.now() - startTime,
        confidence: 0,
      };
    }
  }

  /**
   * THINK - Use LLM to reason about what to do next
   */
  private async think(parsedQuery: ParsedQuery): Promise<Thought> {
    const prompt = this.buildThinkingPrompt(parsedQuery);
    
    try {
      const response = await this.callLLM(prompt, 0.3);
      return this.parseThoughtResponse(response, parsedQuery);
    } catch (error) {
      // Fallback to heuristic thinking
      return this.heuristicThink(parsedQuery);
    }
  }

  /**
   * ACT - Execute an action against a data source
   */
  private async act(action: Action): Promise<Observation> {
    const startTime = Date.now();

    try {
      const results = await this.sources.execute(action);
      
      return {
        source: action.source,
        results,
        success: results.length > 0,
        duration: Date.now() - startTime,
      };
    } catch (error) {
      return {
        source: action.source,
        results: [],
        success: false,
        error: error instanceof Error ? error.message : String(error),
        duration: Date.now() - startTime,
      };
    }
  }

  /**
   * REFLECT - Evaluate results and decide next steps
   */
  private async reflect(): Promise<Reflection> {
    if (!this.state) throw new Error('No state to reflect on');

    const prompt = this.buildReflectionPrompt();
    
    try {
      const response = await this.callLLM(prompt, 0.2);
      return this.parseReflectionResponse(response);
    } catch {
      // Fallback to heuristic reflection
      return this.heuristicReflect();
    }
  }

  /**
   * Merge new leads with existing, deduplicating by name similarity
   */
  private mergeLeads(newResults: Array<Business | Person>): void {
    if (!this.state) return;

    for (const result of newResults) {
      // Check for duplicates by normalized name
      const normalizedName = this.normalizeName(result.name);
      const isDuplicate = this.state.leads.some(
        lead => this.normalizeName(lead.name) === normalizedName
      );

      if (!isDuplicate) {
        this.state.leads.push(result);
      } else {
        // Merge data from duplicate (prefer non-null values)
        const existingIdx = this.state.leads.findIndex(
          lead => this.normalizeName(lead.name) === normalizedName
        );
        if (existingIdx >= 0) {
          this.state.leads[existingIdx] = this.mergeLead(
            this.state.leads[existingIdx],
            result
          );
        }
      }
    }
  }

  private normalizeName(name: string): string {
    return name.toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  private mergeLead(existing: Business | Person, newData: Business | Person): Business | Person {
    return {
      ...existing,
      ...Object.fromEntries(
        Object.entries(newData).filter(([_, v]) => v !== undefined && v !== null)
      ),
      // Keep higher confidence
      confidence: Math.max(existing.confidence, newData.confidence),
      // Prefer email if new one exists
      email: newData.email || existing.email,
      phone: newData.phone || existing.phone,
    } as Business | Person;
  }

  /**
   * Check if we should stop investigating
   */
  private shouldStop(): boolean {
    if (!this.state) return true;

    // Stop if we have enough leads with high confidence
    if (
      this.state.leads.length >= this.config.maxLeads &&
      this.state.currentConfidence >= this.config.confidenceThreshold
    ) {
      return true;
    }

    // Stop if we've tried too many sources
    if (this.state.iterations >= this.config.maxIterations) {
      return true;
    }

    // Stop if we've exceeded timeout
    if (Date.now() - this.state.startTime.getTime() >= this.config.timeoutMs) {
      return true;
    }

    return false;
  }

  // ============= Prompt Builders =============

  private buildThinkingPrompt(parsedQuery: ParsedQuery): string {
    const state = this.state!;
    const availableSources = this.sources.getAvailableSources()
      .filter(s => !state.sourcesTried.includes(s));

    return `You are an expert lead researcher. Decide the SINGLE best next action.

QUERY: "${state.originalQuery}"
INTENT: ${parsedQuery.intent}
BUSINESS TYPE: ${parsedQuery.businessType || 'any'}
LOCATION: ${JSON.stringify(parsedQuery.location)}
ROLE/TITLE: ${parsedQuery.role || 'owner/decision-maker'}

SOURCES ALREADY TRIED: ${state.sourcesTried.join(', ') || 'none'}
LEADS FOUND SO FAR: ${state.leads.length}
CURRENT CONFIDENCE: ${state.currentConfidence.toFixed(2)}

AVAILABLE SOURCES: ${availableSources.join(', ')}

Each source is good for different things:
- yelp: Great for local businesses (restaurants, services), has ratings/reviews
- google_maps: Authoritative local business data, phone numbers
- yellow_pages: Traditional directory, good phone/address coverage
- linkedin: People search, job titles, company connections
- apollo: B2B contacts with verified emails
- crunchbase: Startups, founders, funding info
- business_registry: LLC/Corp filings, owner names
- website: Scrape specific company sites for contacts
- conference: Find speakers at industry events
- web_search: General web search for niche/obscure queries

RESPOND IN THIS EXACT JSON FORMAT:
{
  "summary": "Brief 1-line summary of your decision",
  "reasoning": "2-3 sentences explaining why this is the best next step",
  "nextAction": {
    "source": "<source_name>",
    "query": "<search query for this source>",
    "reason": "why this source for this query"
  },
  "confidence": <0.0-1.0>,
  "shouldStop": <true if we should stop, false to continue>,
  "clarificationQuestion": "<only if query is too vague/ambiguous>"
}

CRITICAL: If the user provides a vague or ambiguous request (e.g., "Look into Stripe", "Check the payment", "Who is dealing with it"), DO NOT GUESS. Ask for specific clarification regarding what aspect they are interested in (e.g., "Are you looking for integration docs, transaction history, or pricing?"). Set "clarificationQuestion" to your question and "shouldStop" to true.

If we have enough good leads or all good sources are exhausted, set shouldStop=true and nextAction=null.`;
  }

  private buildReflectionPrompt(): string {
    const state = this.state!;
    const recentObs = state.observations.slice(-3);

    return `You are evaluating the progress of a lead research investigation.

ORIGINAL QUERY: "${state.originalQuery}"

RECENT OBSERVATIONS:
${recentObs.map(o => `- ${o.source}: ${o.success ? `Found ${o.results.length} results` : `Failed: ${o.error}`}`).join('\n')}

TOTAL LEADS SO FAR: ${state.leads.length}
SOURCES TRIED: ${state.sourcesTried.join(', ')}
ITERATIONS: ${state.iterations}

Sample leads:
${state.leads.slice(0, 3).map(l => `- ${l.name} (${l.email || 'no email'}, ${(l as Business).phone || 'no phone'})`).join('\n')}

RESPOND IN THIS EXACT JSON FORMAT:
{
  "summary": "1-2 sentences evaluating progress",
  "shouldStop": <true if we have enough quality data>,
  "shouldPivot": <true if we should change strategy>,
  "newStrategy": "<only if shouldPivot is true>",
  "confidenceLevel": <0.0-1.0>,
  "leadsFound": <number>,
  "qualityAssessment": "<low|medium|high>"
}`;
  }

  // ============= Response Parsers =============

  private parseThoughtResponse(response: string, parsedQuery: ParsedQuery): Thought {
    try {
      // Extract JSON from response
      const jsonMatch = response.match(/\{[\s\S]*\}/);
      if (!jsonMatch) throw new Error('No JSON found');
      
      const parsed = JSON.parse(jsonMatch[0]);
      
      return {
        summary: parsed.summary || 'Deciding next action',
        reasoning: parsed.reasoning || '',
        nextAction: parsed.nextAction ? {
          source: parsed.nextAction.source as SourceType,
          query: parsed.nextAction.query,
          reason: parsed.nextAction.reason || '',
        } : null,
        confidence: parsed.confidence || 0.5,
        shouldStop: parsed.shouldStop || false,
        clarificationQuestion: parsed.clarificationQuestion,
      };
    } catch {
      // Fallback to heuristic
      return this.heuristicThink(parsedQuery);
    }
  }

  private parseReflectionResponse(response: string): Reflection {
    try {
      const jsonMatch = response.match(/\{[\s\S]*\}/);
      if (!jsonMatch) throw new Error('No JSON found');
      
      const parsed = JSON.parse(jsonMatch[0]);
      
      return {
        summary: parsed.summary || 'Evaluating progress',
        shouldStop: parsed.shouldStop || false,
        shouldPivot: parsed.shouldPivot || false,
        newStrategy: parsed.newStrategy,
        confidenceLevel: parsed.confidenceLevel || 0.5,
        leadsFound: parsed.leadsFound || this.state?.leads.length || 0,
        qualityAssessment: parsed.qualityAssessment || 'medium',
      };
    } catch {
      return this.heuristicReflect();
    }
  }

  // ============= Heuristic Fallbacks =============

  private heuristicThink(parsedQuery: ParsedQuery): Thought {
    const state = this.state!;
    const availableSources = this.sources.getAvailableSources();
    
    // Prioritize sources based on query type
    let priorities: SourceType[] = [];

    if (parsedQuery.intent === 'discover_businesses') {
      priorities = ['yelp', 'google_maps', 'yellow_pages', 'web_search'];
    } else if (parsedQuery.intent === 'discover_people' || parsedQuery.intent === 'find_by_role') {
      priorities = ['linkedin', 'apollo', 'crunchbase', 'web_search'];
    } else if (parsedQuery.intent === 'find_owners') {
      priorities = ['business_registry', 'linkedin', 'website', 'web_search'];
    } else {
      priorities = ['google_maps', 'yellow_pages', 'linkedin', 'web_search'];
    }

    // Filter to only available sources that haven't been tried
    const availablePriorities = priorities.filter(s => 
      availableSources.includes(s) && !state.sourcesTried.includes(s)
    );

    // If no priority sources available, try any untried available source
    const nextSource = availablePriorities.length > 0 
      ? availablePriorities[0]
      : availableSources.find(s => !state.sourcesTried.includes(s));

    if (!nextSource) {
      const unavailableSources = priorities.filter(s => !availableSources.includes(s));
      return {
        summary: 'All available sources exhausted',
        reasoning: unavailableSources.length > 0 
          ? `Tried all available sources. Additional sources (${unavailableSources.join(', ')}) require API keys.`
          : 'We have tried all sources for this query type.',
        nextAction: null,
        confidence: state.currentConfidence,
        shouldStop: true,
      };
    }

    const query = this.buildSourceQuery(nextSource, parsedQuery);

    return {
      summary: `Checking ${nextSource} for ${parsedQuery.businessType || 'leads'}`,
      reasoning: `${nextSource} is available and good for ${parsedQuery.intent}`,
      nextAction: {
        source: nextSource,
        query,
        reason: `Best available source for ${parsedQuery.intent}`,
      },
      confidence: 0.5,
      shouldStop: false,
    };
  }

  private heuristicReflect(): Reflection {
    const state = this.state!;
    const leadCount = state.leads.length;
    const leadsWithEmail = state.leads.filter(l => l.email).length;
    const leadsWithPhone = state.leads.filter(l => (l as Business).phone).length;

    let quality: 'low' | 'medium' | 'high' = 'low';
    if (leadsWithEmail > leadCount * 0.5 || leadsWithPhone > leadCount * 0.5) {
      quality = 'high';
    } else if (leadsWithEmail > 0 || leadsWithPhone > 0) {
      quality = 'medium';
    }

    const confidence = Math.min(
      0.3 + (leadCount * 0.02) + (leadsWithEmail * 0.05) + (leadsWithPhone * 0.03),
      1.0
    );

    const shouldStop = 
      leadCount >= this.config.maxLeads ||
      (leadCount >= 10 && confidence >= this.config.confidenceThreshold) ||
      state.sourcesTried.length >= 5;

    return {
      summary: `Found ${leadCount} leads (${leadsWithEmail} with email, ${leadsWithPhone} with phone)`,
      shouldStop,
      shouldPivot: false,
      confidenceLevel: confidence,
      leadsFound: leadCount,
      qualityAssessment: quality,
    };
  }

  private buildSourceQuery(source: SourceType, parsedQuery: ParsedQuery): string {
    const location = parsedQuery.location?.city && parsedQuery.location?.state
      ? `${parsedQuery.location.city}, ${parsedQuery.location.state}`
      : parsedQuery.location?.state || '';

    switch (source) {
      case 'yelp':
      case 'google_maps':
      case 'yellow_pages':
        return `${parsedQuery.businessType || parsedQuery.industry || 'businesses'} ${location}`;
      
      case 'linkedin':
        return `${parsedQuery.role || 'owner'} ${parsedQuery.businessType || ''} ${location}`;
      
      case 'apollo':
        return `${parsedQuery.role || ''} ${parsedQuery.industry || parsedQuery.businessType || ''} ${location}`;
      
      case 'business_registry':
        return location;
      
      default:
        return parsedQuery.rawQuery;
    }
  }

  // ============= LLM Helpers =============

  private async callLLM(prompt: string, temperature: number): Promise<string> {
    if (!this.geminiKey) {
      throw new Error('No Gemini API key configured');
    }

    // Use Gemini API
    const model = 'gemini-1.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${this.geminiKey}`;

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                text: `You are a precise lead research assistant. Always respond in valid JSON.\n\n${prompt}`,
              },
            ],
          },
        ],
        generationConfig: {
          temperature,
          maxOutputTokens: 500,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Gemini API error: ${error}`);
    }

    const data = await response.json();
    
    // Extract text from Gemini response structure
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
    return text;
  }
}

export default CapyBrain;
