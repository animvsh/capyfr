# CapyWeb Deployment Guide

Step-by-step guide to deploying CapyWeb to Supabase.

## Prerequisites

- [Supabase CLI](https://supabase.com/docs/guides/cli) installed
- [Deno](https://deno.land/) >= 1.37
- Node.js >= 18 (for npm scripts)
- Supabase account and project

---

## 1. Supabase Project Setup

### Create a New Project

1. Go to [supabase.com/dashboard](https://supabase.com/dashboard)
2. Click "New Project"
3. Choose organization and name (e.g., `capyweb`)
4. Select region closest to your users
5. Set a strong database password
6. Wait for project to initialize (~2 minutes)

### Get Your Credentials

From your project dashboard:

1. **Project URL**: Settings → API → Project URL
   - Example: `https://lnfkmfjlbisdikwmjxdy.supabase.co`

2. **Anon Key**: Settings → API → `anon` `public`
   - This is safe for client-side use

3. **Service Role Key**: Settings → API → `service_role` `secret`
   - ⚠️ Keep this secret! Server-side only

---

## 2. Environment Configuration

### Local Development

Create a `.env` file in the project root:

```bash
# Supabase
SUPABASE_URL=http://localhost:54321
SUPABASE_ANON_KEY=your-local-anon-key

# Optional: API Keys for enhanced scraping
BRAVE_API_KEY=your-brave-api-key
GOOGLE_PLACES_API_KEY=your-google-api-key
YELP_API_KEY=your-yelp-api-key

# Logging
LOG_LEVEL=debug
```

### Production

Set secrets via Supabase CLI or dashboard:

```bash
# Link to your project first
npx supabase link --project-ref lnfkmfjlbisdikwmjxdy

# Set secrets
npx supabase secrets set BRAVE_API_KEY=your-key
npx supabase secrets set GOOGLE_PLACES_API_KEY=your-key
npx supabase secrets set YELP_API_KEY=your-key
npx supabase secrets set LOG_LEVEL=info
```

Or via Dashboard: Settings → Edge Functions → Secrets

---

## 3. Database Setup

CapyWeb currently operates statelessly and doesn't require database tables. However, if you want to persist leads or add caching:

### Optional: Create Tables

```sql
-- Lead cache table
CREATE TABLE IF NOT EXISTS lead_cache (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  query_hash TEXT NOT NULL,
  leads JSONB NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  UNIQUE(query_hash)
);

-- Index for fast lookups
CREATE INDEX idx_lead_cache_query ON lead_cache(query_hash);
CREATE INDEX idx_lead_cache_expires ON lead_cache(expires_at);

-- Cleanup old entries (run periodically)
DELETE FROM lead_cache WHERE expires_at < NOW();

-- Source discovery cache
CREATE TABLE IF NOT EXISTS source_cache (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  industry TEXT NOT NULL,
  location TEXT NOT NULL,
  sources JSONB NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  UNIQUE(industry, location)
);
```

### Run Migrations

If you have migrations in `supabase/migrations/`:

```bash
# Local
npx supabase db reset

# Production
npx supabase db push
```

---

## 4. Deploy Edge Functions

### Build & Verify

```bash
# Check for type errors
npm run build

# Run tests
npm test

# Format code
npm run fmt
```

### Deploy to Supabase

```bash
# Deploy all functions
npx supabase functions deploy --no-verify-jwt

# Or deploy individually
npx supabase functions deploy capyweb --no-verify-jwt
npx supabase functions deploy unified-lead-discovery --no-verify-jwt
```

The `--no-verify-jwt` flag is required since these are public APIs.

### Verify Deployment

```bash
# Check function status
npx supabase functions list

# View logs
npx supabase functions logs capyweb --follow
```

---

## 5. Test Deployment

### Quick Test

```bash
# Replace with your project URL
curl -X POST "https://lnfkmfjlbisdikwmjxdy.supabase.co/functions/v1/capyweb" \
  -H "Content-Type: application/json" \
  -d '{"query": "plumbers in Santa Cruz, CA", "maxResults": 5}'
```

### Expected Response

```json
{
  "success": true,
  "query": {
    "industry": "plumbing",
    "businessType": "plumber",
    "location": { "city": "Santa Cruz", "state": "CA", "country": "US" }
  },
  "leads": [...],
  "metrics": {
    "totalFound": 15,
    "afterDedup": 12,
    "sourcesUsed": ["yelp.com", "bbb.org"],
    "processingTimeMs": 2500
  }
}
```

### Test Simple API

```bash
curl "https://lnfkmfjlbisdikwmjxdy.supabase.co/functions/v1/unified-lead-discovery?q=electricians&location=San%20Jose,%20CA&limit=10"
```

---

## 6. Monitoring Setup

### View Logs

```bash
# Real-time logs
npx supabase functions logs capyweb --follow

# Filter by level
npx supabase functions logs capyweb --level error
```

### Log Format

Logs are structured JSON:
```json
{
  "timestamp": "2025-01-29T21:30:00.000Z",
  "level": "info",
  "component": "capyweb",
  "message": "Request completed",
  "data": {
    "query": "plumbers in Santa Cruz, CA",
    "leads": 15,
    "processingTimeMs": 2500
  },
  "traceId": "abc12345"
}
```

### Health Check Endpoint

Add a health check route (optional):

```bash
curl "https://lnfkmfjlbisdikwmjxdy.supabase.co/functions/v1/capyweb/health"
```

---

## 7. CI/CD Setup

### GitHub Actions

Create `.github/workflows/deploy.yml`:

```yaml
name: Deploy to Supabase

on:
  push:
    branches: [main]
  workflow_dispatch:

jobs:
  deploy:
    runs-on: ubuntu-latest
    
    steps:
      - uses: actions/checkout@v4
      
      - uses: denoland/setup-deno@v1
        with:
          deno-version: v1.x
      
      - name: Install Supabase CLI
        run: npm install -g supabase
      
      - name: Link project
        run: supabase link --project-ref ${{ secrets.SUPABASE_PROJECT_REF }}
        env:
          SUPABASE_ACCESS_TOKEN: ${{ secrets.SUPABASE_ACCESS_TOKEN }}
      
      - name: Run tests
        run: npm test
      
      - name: Deploy functions
        run: supabase functions deploy --no-verify-jwt
        env:
          SUPABASE_ACCESS_TOKEN: ${{ secrets.SUPABASE_ACCESS_TOKEN }}
```

### Required Secrets

Add to GitHub repo settings (Settings → Secrets):
- `SUPABASE_ACCESS_TOKEN`: From supabase.com/dashboard/account/tokens
- `SUPABASE_PROJECT_REF`: Your project ID (e.g., `lnfkmfjlbisdikwmjxdy`)

---

## 8. Production Checklist

Before going live:

- [ ] All secrets configured (`npx supabase secrets list`)
- [ ] Functions deployed and responding
- [ ] Logs showing no errors
- [ ] Test queries return expected results
- [ ] CORS headers working (test from browser)
- [ ] Rate limiting configured (optional)
- [ ] Monitoring/alerting set up (optional)
- [ ] Backup strategy for any persisted data

---

## 9. Scaling Considerations

### Current Limits

- Edge Functions: 150 concurrent executions per project
- Execution time: 60 seconds max
- Memory: 1GB per function
- Payload: 6MB request/response

### Performance Tuning

1. **Reduce timeout**: Lower `timeout` param for faster failures
2. **Limit sources**: Use `maxSources: 5` instead of 10
3. **Use caching**: Enable source discovery cache
4. **Filter early**: Use `hasEmail`/`hasPhone` to reduce data

### High Volume

For high-traffic production:
1. Consider caching results in Redis/KV
2. Implement rate limiting at edge
3. Use connection pooling for any DB operations
4. Monitor circuit breaker states

---

## Troubleshooting

### Function won't deploy

```bash
# Check for syntax errors
deno check supabase/functions/capyweb/index.ts

# Verify deno.json is valid
deno fmt --check supabase/functions/capyweb/
```

### No response from function

1. Check logs: `npx supabase functions logs capyweb`
2. Verify project is linked: `npx supabase projects list`
3. Test locally first: `npm run serve`

### CORS errors

Functions include CORS headers for all origins. If issues persist:
1. Check browser console for actual error
2. Verify preflight OPTIONS request succeeds
3. Check function isn't throwing before headers are set

### Timeout errors

- Reduce `maxSources` to 3-5
- Increase `timeout` param
- Check if specific sources are slow (view logs)
