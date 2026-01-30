# CapyWeb - Intelligent Lead Discovery Platform 🦫

CapyWeb is a production-ready lead discovery system that intelligently finds, scrapes, and aggregates business leads from multiple sources across the web.

## Quick Start

```bash
# Install dependencies
cd web && npm install && cd ..

# Start everything (demo mode)
./start.sh

# Open http://localhost:3001
```

## Demo Mode

The system includes a demo mode with realistic mock data for testing. To use with real data, configure API keys (see docs/SETUP.md).

## Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│                           CapyWeb API                                │
│                    (Supabase Edge Function)                         │
└─────────────────────────────────────────────────────────────────────┘
                                  │
                    ┌─────────────┴─────────────┐
                    ▼                           ▼
         ┌──────────────────┐        ┌──────────────────┐
         │   Query Parser   │        │ Response Quality │
         │                  │        │   Controller     │
         └────────┬─────────┘        └──────────────────┘
                  │
                  ▼
         ┌──────────────────┐
         │ Source Discovery │──────────────────┐
         │     Engine       │                  │
         └────────┬─────────┘                  │
                  │                            │
                  ▼                            ▼
         ┌──────────────────┐        ┌──────────────────┐
         │  Source Ranker   │        │   Discovery      │
         │                  │        │     Cache        │
         └────────┬─────────┘        └──────────────────┘
                  │
                  ▼
    ┌─────────────────────────────────────────────┐
    │           Parallel Executor                  │
    │  ┌─────┐  ┌─────┐  ┌─────┐  ┌─────┐        │
    │  │Agent│  │Agent│  │Agent│  │Agent│  ...   │
    │  └─────┘  └─────┘  └─────┘  └─────┘        │
    └─────────────────────────────────────────────┘
                  │
                  ▼
         ┌──────────────────┐
         │Result Aggregator │
         │  (Deduplication) │
         └────────┬─────────┘
                  │
                  ▼
         ┌──────────────────┐
         │ Streaming Output │
         │   (SSE / JSON)   │
         └──────────────────┘
```

## Features

### 🔍 Intelligent Source Discovery
- Dynamically discovers relevant business directories based on query
- No hardcoded site lists - adapts to any industry/location
- Uses meta-search to find the best sources for each query
- Caches discovered sources for 24 hours

### 📊 Smart Source Ranking
- Multi-factor scoring algorithm:
  - **Relevance** (30%) - How well does it match the query?
  - **Trust** (25%) - Domain authority and reputation
  - **Richness** (25%) - Does it have email, phone, website?
  - **Scrapability** (15%) - Can we actually scrape it?
  - **Historical** (5%) - Past success rate
- Filters blocked/difficult sources automatically

### 🤖 Modular Agent System
- **Google Agent** - Google Places API or Maps scraping
- **Yelp Agent** - Yelp API or HTML scraping
- **BBB Agent** - Better Business Bureau listings
- **Chamber Agent** - Chamber of Commerce directories
- **Dynamic Scraper** - Fallback agent that adapts to any site

### ⚡ Parallel Execution
- Configurable concurrency (default: 5 parallel requests)
- Per-source timeouts
- Real-time streaming of results
- Circuit breaker pattern for fault tolerance

### 🔄 Result Aggregation
- Fuzzy deduplication by phone, email, website, or name
- Multi-source data merging (fills in missing fields)
- Confidence scoring boosted by multiple source confirmations
- Filtering by rating, email requirement, phone requirement

### 📝 Response Quality
- Query intent classification (discovery, lookup, action, etc.)
- Automatic filler phrase removal
- Response length optimization
- Format hints (list, prose, table)

## API Endpoints

### CapyWeb (Full API)

**POST** `/functions/v1/capyweb`

```json
{
  "query": "plumbers in Santa Cruz, CA",
  "maxResults": 20,
  "timeout": 30000,
  "filters": {
    "minRating": 4.0,
    "hasEmail": true,
    "hasPhone": false,
    "categories": ["plumbing", "emergency"]
  },
  "options": {
    "skipCache": false,
    "includeRawData": false,
    "maxSources": 10
  }
}
```

**Response:**
```json
{
  "success": true,
  "query": {
    "industry": "plumbing",
    "businessType": "plumber",
    "location": { "city": "Santa Cruz", "state": "CA", "country": "US" },
    "intent": "local_service"
  },
  "leads": [
    {
      "id": "yelp:abc-plumbing",
      "name": "ABC Plumbing",
      "phone": "(831) 555-1234",
      "email": "info@abcplumbing.com",
      "website": "https://abcplumbing.com",
      "address": "123 Main St",
      "city": "Santa Cruz",
      "state": "CA",
      "rating": 4.8,
      "reviewCount": 127,
      "sources": ["Yelp", "BBB"],
      "confidence": 0.95
    }
  ],
  "metrics": {
    "totalFound": 45,
    "afterDedup": 32,
    "sourcesUsed": ["Yelp", "BBB", "Yellow Pages"],
    "processingTimeMs": 2847
  }
}
```

#### Streaming Mode

Add header `Accept: text/event-stream` to receive Server-Sent Events:

```
data: {"type":"start","data":{"traceId":"abc123"}}

data: {"type":"sources","data":{"count":5,"sources":["yelp.com","bbb.org"]}}

data: {"type":"lead","data":{"name":"ABC Plumbing","phone":"..."}}

data: {"type":"progress","data":{"completed":3,"total":5}}

data: {"type":"complete","data":{"leads":[...],"processingTimeMs":2500}}

data: [DONE]
```

### Unified Lead Discovery (Simple API)

**GET** `/functions/v1/unified-lead-discovery?q=plumbers&location=Santa+Cruz,+CA`

**POST** `/functions/v1/unified-lead-discovery`
```json
{
  "query": "plumbers",
  "location": "Santa Cruz, CA",
  "maxResults": 20,
  "requireEmail": true
}
```

Simplified response format.

## Project Structure

```
capyfr/
├── supabase/
│   ├── functions/
│   │   ├── capyweb/
│   │   │   ├── index.ts              # Main orchestrator
│   │   │   ├── types/
│   │   │   │   └── index.ts          # TypeScript type definitions
│   │   │   ├── engines/
│   │   │   │   ├── query-parser.ts   # Natural language query parsing
│   │   │   │   ├── source-discovery.ts # Dynamic source discovery
│   │   │   │   ├── source-ranker.ts  # Multi-factor source ranking
│   │   │   │   └── result-aggregator.ts # Deduplication & merging
│   │   │   ├── agents/
│   │   │   │   ├── base-agent.ts     # Abstract agent class
│   │   │   │   ├── google-agent.ts   # Google Places/Maps
│   │   │   │   ├── yelp-agent.ts     # Yelp
│   │   │   │   ├── bbb-agent.ts      # Better Business Bureau
│   │   │   │   ├── chamber-agent.ts  # Chamber of Commerce
│   │   │   │   └── dynamic-scraper.ts # Fallback adaptive scraper
│   │   │   ├── executor/
│   │   │   │   └── parallel-executor.ts # Concurrent execution
│   │   │   ├── utils/
│   │   │   │   ├── cache.ts          # LRU cache with TTL
│   │   │   │   ├── circuit-breaker.ts # Fault tolerance
│   │   │   │   ├── retry.ts          # Exponential backoff
│   │   │   │   ├── logger.ts         # Structured logging
│   │   │   │   └── metrics.ts        # Performance tracking
│   │   │   └── tests/
│   │   │       └── integration.test.ts
│   │   └── unified-lead-discovery/
│   │       └── index.ts              # Simple wrapper API
│   └── config.toml
├── src/
│   └── lib/
│       └── response-controller.ts    # Response quality
├── package.json
└── README.md
```

## Development

### Prerequisites
- [Deno](https://deno.land/) >= 1.37
- [Supabase CLI](https://supabase.com/docs/guides/cli)

### Build
```bash
npm run build
```

### Test
```bash
npm test
# or
cd supabase/functions && deno test --allow-all capyweb/tests/
```

### Local Development
```bash
npm run serve
# or
npx supabase functions serve capyweb --no-verify-jwt
```

### Deploy
```bash
npm run deploy
# or
npx supabase functions deploy capyweb --no-verify-jwt
npx supabase functions deploy unified-lead-discovery --no-verify-jwt
```

## Environment Variables

| Variable | Description | Required |
|----------|-------------|----------|
| `BRAVE_API_KEY` | Brave Search API key for source discovery | Optional (uses mock data if not set) |
| `GOOGLE_PLACES_API_KEY` | Google Places API key | Optional (falls back to scraping) |
| `YELP_API_KEY` | Yelp Fusion API key | Optional (falls back to scraping) |
| `LOG_LEVEL` | Logging level (debug/info/warn/error) | Optional (default: info) |

## Performance

- **Streaming**: First results typically returned within 2-3 seconds
- **Concurrency**: 5 parallel requests by default
- **Caching**: 24-hour cache for discovered sources, 1-hour for leads
- **Circuit Breaker**: Fails fast on problematic sources

## License

Private - All rights reserved
