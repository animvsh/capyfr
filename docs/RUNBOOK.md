# CapyWeb Operations Runbook

Practical guide for operating, debugging, and extending CapyWeb.

---

## Common Issues & Fixes

### 1. No Leads Returned

**Symptoms:** Response has `success: true` but `leads: []`

**Causes & Fixes:**

| Cause | Diagnosis | Fix |
|-------|-----------|-----|
| Query not parsed correctly | Check `query` in response | Use format: `"type in city, state"` |
| No sources found | `sourcesUsed: []` | Try broader industry term |
| All sources blocked | Check `errors` array | Wait for circuit breaker reset |
| Filters too strict | Remove filters temporarily | Relax `minRating`, `hasEmail`, etc. |

**Debug Command:**
```bash
curl -X POST "$SUPABASE_URL/functions/v1/capyweb" \
  -H "Content-Type: application/json" \
  -d '{"query": "plumbers in Los Angeles, CA", "options": {"maxSources": 3}}'
```

### 2. Slow Response Times

**Symptoms:** Requests taking >30 seconds

**Fixes:**

1. **Reduce sources:**
   ```json
   { "query": "...", "options": { "maxSources": 5 } }
   ```

2. **Lower timeout:**
   ```json
   { "query": "...", "timeout": 15000 }
   ```

3. **Use streaming:** Add `Accept: text/event-stream` header

4. **Check logs for slow source:**
   ```bash
   npx supabase functions logs capyweb | grep "durationMs"
   ```

### 3. Circuit Breaker Open

**Symptoms:** Errors like `Circuit yelp.com is open`

**Causes:**
- Source is down or blocking requests
- Rate limited by source
- Network issues

**Fixes:**

1. **Wait:** Circuit auto-resets after 30 seconds
2. **Skip source:** Use different query that uses other sources
3. **Manual reset:** (requires code change) Add `circuitRegistry.resetAll()` endpoint

### 4. Duplicate Leads

**Symptoms:** Same business appears multiple times

**Diagnosis:** Deduplication may not match if data differs

**Check in response:**
- `lead.sources` should list multiple sources if properly deduped
- `lead.mergedFrom` shows original IDs

**Causes:**
- Phone numbers in different formats
- Business name variations
- No email/phone to match on

### 5. Missing Contact Info

**Symptoms:** Leads found but no email/phone

**Reality check:** Many businesses don't list emails publicly

**Options:**
1. Use filters: `"filters": { "hasEmail": true }` to only get leads with email
2. Accept lower volume for higher quality
3. Cross-reference with multiple sources (happens automatically)

---

## Debugging

### Enable Debug Logging

Set environment variable:
```bash
npx supabase secrets set LOG_LEVEL=debug
```

### View Real-time Logs

```bash
# All logs
npx supabase functions logs capyweb --follow

# Errors only
npx supabase functions logs capyweb --level error

# With timestamp filter
npx supabase functions logs capyweb --since 1h
```

### Log Analysis

Look for these log entries:

```
# Query parsing
{"component":"query-parser","message":"Query parsed","data":{"industry":"plumbing"}}

# Source discovery
{"component":"source-discovery","message":"Discovered sources","data":{"count":8}}

# Source ranking
{"component":"source-ranker","message":"Ranked sources","data":{"selected":5}}

# Scraping
{"component":"agent:yelp","message":"Scrape completed","data":{"leadsFound":15}}

# Deduplication
{"component":"deduplicator","message":"Deduplication complete","data":{"before":45,"after":32}}
```

### Trace a Request

Every request has a `traceId`. Use it to filter logs:

```bash
npx supabase functions logs capyweb | grep "abc12345"
```

### Local Debugging

```bash
# Start local server
npm run serve

# Test request
curl -X POST "http://localhost:54321/functions/v1/capyweb" \
  -H "Content-Type: application/json" \
  -d '{"query": "plumbers in Santa Cruz, CA"}'

# Logs appear in terminal
```

---

## Adding New Data Sources

### Step 1: Create Agent File

Create `supabase/functions/capyweb/agents/newsite-agent.ts`:

```typescript
import { BaseAgent, agentRegistry } from './base-agent.ts';
import type { BusinessLead, RankedSource, ParsedQuery } from '../types/index.ts';

export class NewSiteAgent extends BaseAgent {
  constructor() {
    super('newsite', 'newsite.com');
  }

  canHandle(source: RankedSource): boolean {
    return source.domain.includes('newsite.com');
  }

  async scrape(source: RankedSource, query: ParsedQuery): Promise<BusinessLead[]> {
    const leads: BusinessLead[] = [];
    
    // 1. Build search URL
    const searchUrl = `https://newsite.com/search?q=${encodeURIComponent(query.businessType)}&loc=${query.location.city}`;
    
    // 2. Fetch HTML
    const html = await this.fetchHTML(searchUrl);
    
    // 3. Parse results (example regex - adjust for actual site)
    const businessPattern = /<div class="business"[^>]*>([\s\S]*?)<\/div>/g;
    let match;
    
    while ((match = businessPattern.exec(html)) !== null) {
      const block = match[1];
      
      // Extract data
      const nameMatch = block.match(/<h2[^>]*>([^<]+)<\/h2>/);
      const phoneMatch = block.match(/tel:([^"]+)/);
      const emailMatch = block.match(/mailto:([^"]+)/);
      
      if (nameMatch) {
        leads.push({
          id: this.generateLeadId('newsite', nameMatch[1]),
          name: this.cleanBusinessName(nameMatch[1]),
          phone: phoneMatch ? this.normalizePhone(phoneMatch[1]) : undefined,
          email: emailMatch ? emailMatch[1] : undefined,
          source: 'NewSite',
          sourceUrl: searchUrl,
          confidence: 0.7,
          extractedAt: new Date(),
        });
      }
    }
    
    return leads;
  }
}

// Register the agent
agentRegistry.register(new NewSiteAgent());
```

### Step 2: Register Agent

Add to `supabase/functions/capyweb/agents/index.ts`:

```typescript
// ... existing exports ...
export * from './newsite-agent.ts';
```

### Step 3: Add to Source Discovery

If the source should be auto-discovered, update `engines/source-discovery.ts`:

```typescript
const KNOWN_SOURCES: Record<string, SourceInfo> = {
  // ... existing sources ...
  'newsite.com': {
    category: 'business_directory',
    name: 'NewSite',
    richness: { hasEmail: true, hasPhone: true, ... },
  },
};
```

### Step 4: Test

```bash
# Run tests
deno test supabase/functions/capyweb/tests/

# Test manually
npm run serve
curl -X POST "http://localhost:54321/functions/v1/capyweb" \
  -H "Content-Type: application/json" \
  -d '{"query": "restaurants in Seattle, WA"}'
```

---

## Updating Scraping Logic

### When Sites Change

1. **Check logs** for scrape failures on that source
2. **Inspect the site** in browser to see new structure
3. **Update agent** with new selectors/patterns
4. **Test locally** before deploying

### Common Changes

**Selector changes:**
```typescript
// Old
const nameMatch = html.match(/<h2 class="name">([^<]+)<\/h2>/);
// New
const nameMatch = html.match(/<h2 class="business-name">([^<]+)<\/h2>/);
```

**API changes:**
```typescript
// Check if API version changed
const apiUrl = 'https://api.example.com/v2/search'; // was v1
```

**Anti-bot measures:**
- Add delays between requests
- Rotate user agents
- Use headless browser for JS-heavy sites (not supported in Edge Functions)

---

## Performance Tuning

### Metrics to Monitor

Check `response.metrics`:
- `processingTimeMs` - total request time
- `sourcesUsed` - which sources responded
- `totalFound` vs `afterDedup` - dedup effectiveness

### Optimization Strategies

1. **Cache tuning:**
   - Source discovery: cached 24 hours
   - Query results: cached 1 hour
   - Increase/decrease in `utils/cache.ts`

2. **Concurrency tuning:**
   ```typescript
   // In orchestrator.ts
   const DEFAULT_CONFIG = {
     scrapeConcurrency: 3,  // Increase for faster, decrease for stability
   };
   ```

3. **Source selection:**
   - High-quality sources first (Yelp, Google)
   - Skip slow/unreliable sources
   - Adjust weights in `source-ranker.ts`

4. **Early termination:**
   - Stop scraping once `maxResults` reached
   - Implement in `parallel-executor.ts`

---

## Incident Response

### High Error Rate

1. **Check dashboard:** Supabase project status
2. **Check logs:** Look for patterns in errors
3. **Identify source:** Usually one source causing issues
4. **Mitigate:** Circuit breaker should auto-handle
5. **Root cause:** Site changed? Rate limited? Down?

### Function Crashes

1. **Check logs** for stack trace
2. **Common causes:**
   - Memory exceeded (processing too much data)
   - Timeout exceeded
   - Uncaught exception

3. **Fix:**
   - Reduce `maxResults`
   - Add try/catch
   - Stream results instead of buffering

### Data Quality Issues

1. **Validate** sample of leads manually
2. **Check** if source data changed
3. **Update** parsing logic if needed
4. **Add** data validation in deduplicator

---

## Maintenance Tasks

### Regular (Weekly)

- [ ] Review error logs for new patterns
- [ ] Check circuit breaker states
- [ ] Verify sample queries return good data

### Monthly

- [ ] Test all agents manually
- [ ] Check for site structure changes
- [ ] Review and update blocked sources list
- [ ] Clear stale cache entries (if using DB cache)

### Quarterly

- [ ] Audit data quality across sources
- [ ] Review and update industry mappings
- [ ] Performance benchmark
- [ ] Dependency updates (`deno upgrade`)

---

## Quick Reference

### Useful Commands

```bash
# Deploy
npx supabase functions deploy capyweb --no-verify-jwt

# Logs
npx supabase functions logs capyweb --follow

# Local dev
npm run serve

# Test
npm test

# Format
npm run fmt

# Check types
npm run build
```

### Environment Variables

| Variable | Purpose | Default |
|----------|---------|---------|
| `BRAVE_API_KEY` | Source discovery | Mock data |
| `GOOGLE_PLACES_API_KEY` | Google agent | Scraping fallback |
| `YELP_API_KEY` | Yelp agent | Scraping fallback |
| `LOG_LEVEL` | Logging verbosity | `info` |

### Circuit Breaker Config

```typescript
{
  failureThreshold: 5,    // Failures to open
  successThreshold: 2,    // Successes to close
  timeout: 30000,         // Open duration (ms)
}
```

### Key Files

| File | Purpose |
|------|---------|
| `index.ts` | Main entry, request handling |
| `orchestrator.ts` | Coordinates pipeline |
| `engines/query-parser.ts` | NL query parsing |
| `engines/source-discovery.ts` | Find relevant sources |
| `engines/source-ranker.ts` | Rank & filter sources |
| `agents/*.ts` | Site-specific scrapers |
| `agents/deduplicator.ts` | Merge duplicate leads |
| `utils/circuit-breaker.ts` | Fault tolerance |
