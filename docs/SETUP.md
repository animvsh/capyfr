# CapyWeb Setup Guide

## Current Status ✅

The system is fully built and operational:
- ✅ Frontend (Next.js) - Beautiful dark UI with search, progress, and results
- ✅ Backend (Deno) - API with streaming support
- ✅ Query Parser - Extracts industry, location, intent
- ✅ Source Discovery - Finds relevant business directories
- ✅ Source Ranker - Scores and prioritizes sources
- ✅ Parallel Executor - Concurrent scraping with timeouts
- ✅ Result Aggregator - Deduplication and merging

## What's Needed for Full Functionality

### 1. API Keys (Recommended)

The scrapers are getting blocked (403/400) by websites. To get real results, add API keys:

```bash
# Create .env file in supabase/functions/capyweb/
export BRAVE_API_KEY=your_brave_api_key        # For source discovery
export YELP_API_KEY=your_yelp_api_key          # For Yelp data
export GOOGLE_PLACES_API_KEY=your_key          # For Google Places
```

Get API keys:
- **Brave Search**: https://brave.com/search/api/
- **Yelp Fusion**: https://www.yelp.com/developers
- **Google Places**: https://console.cloud.google.com/apis

### 2. Alternative: Proxy Support

For scraping without APIs, add proxy support to avoid blocks:

```typescript
// In agents/base-agent.ts
const proxyUrl = Deno.env.get('PROXY_URL');
const fetchOptions = proxyUrl ? { proxy: proxyUrl } : {};
```

Services:
- ScraperAPI
- Bright Data
- Oxylabs

### 3. Running Locally

```bash
# Terminal 1: Start backend
cd supabase/functions/capyweb
deno run --allow-net --allow-env --allow-read index.ts

# Terminal 2: Start frontend
cd web
npm install
npm run dev
```

- Backend: http://localhost:8000
- Frontend: http://localhost:3001

### 4. Production Deployment

```bash
# Deploy to Supabase
npx supabase functions deploy capyweb --no-verify-jwt

# Deploy frontend to Vercel
cd web && vercel
```

## Architecture

```
┌─────────────────┐     ┌──────────────────┐
│   Next.js UI    │────▶│   Deno Backend   │
│  (localhost:3001)│     │  (localhost:8000)│
└─────────────────┘     └────────┬─────────┘
                                 │
                    ┌────────────┼────────────┐
                    │            │            │
               ┌────▼───┐  ┌────▼───┐  ┌────▼───┐
               │  Yelp  │  │  BBB   │  │ Google │
               │ Agent  │  │ Agent  │  │ Agent  │
               └────────┘  └────────┘  └────────┘
```

## Agents

| Agent | Status | Notes |
|-------|--------|-------|
| Google | ⚠️ | Needs GOOGLE_PLACES_API_KEY |
| Yelp | ⚠️ | Needs YELP_API_KEY or gets blocked |
| BBB | ✅ | Works but limited results |
| Chamber | ✅ | Works but limited results |
| Manta | ❌ | 403 Forbidden |
| Yellow Pages | ❌ | 400 Bad Request |

## Testing

```bash
# Test API
curl -X POST http://localhost:8000 \
  -H "Content-Type: application/json" \
  -d '{"query": "plumbers in Miami", "maxResults": 10}'

# Test streaming
curl -X POST http://localhost:8000 \
  -H "Content-Type: application/json" \
  -H "Accept: text/event-stream" \
  -d '{"query": "plumbers in Miami"}'
```
