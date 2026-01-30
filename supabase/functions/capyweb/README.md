# CapyWeb - Intelligent Business Lead Discovery

CapyWeb is an intelligent business lead discovery system that dynamically finds and scrapes relevant sources for any query, rather than relying on a hardcoded list of sites.

## Features

### 🔍 Intelligent Source Discovery
- **Meta-search**: Uses search engines to find relevant directories, associations, and review sites
- **Dynamic categorization**: Classifies discovered sources (trade associations, local directories, review sites, etc.)
- **Adaptive ranking**: Scores sources by trust, relevance, data richness, and historical performance

### 🤖 Smart Scraping
- **Dynamic scraper**: Handles unknown sites using heuristics and pattern matching
- **Resilient**: Circuit breakers, retries with exponential backoff, timeout handling
- **Parallel execution**: Scrapes multiple sources concurrently with configurable limits

### 🎯 Lead Processing
- **Fuzzy deduplication**: Merges duplicate leads using name, phone, and address matching
- **Smart merging**: Combines data from multiple sources using confidence-based selection
- **Filtering**: Supports filtering by rating, contact info availability, and categories

### 📊 Production-Ready
- **Observability**: Structured logging, metrics collection, error tracking
- **Resilience**: Circuit breakers prevent cascading failures
- **Caching**: Smart caching reduces redundant work
- **Health checks**: Built-in health endpoints for monitoring

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                        Orchestrator                              │
│  ┌──────────┐   ┌──────────────┐   ┌────────────┐   ┌────────┐ │
│  │  Query   │ → │    Source    │ → │   Source   │ → │Dynamic │ │
│  │  Parser  │   │  Discovery   │   │   Ranker   │   │Scraper │ │
│  └──────────┘   └──────────────┘   └────────────┘   └────────┘ │
│                                                          ↓      │
│                                                    ┌────────────┐│
│                                                    │Deduplicator││
│                                                    └────────────┘│
└─────────────────────────────────────────────────────────────────┘
```

## API Usage

### Search Endpoint

**POST** `/capyweb/search`

```json
{
  "query": "plumbers in Austin, TX",
  "maxResults": 50,
  "filters": {
    "minRating": 4.0,
    "hasEmail": true,
    "hasPhone": true
  },
  "options": {
    "skipCache": false,
    "maxSources": 8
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
    "location": {
      "city": "Austin",
      "state": "TX",
      "country": "US"
    },
    "intent": "local_service"
  },
  "leads": [
    {
      "id": "abc123",
      "name": "Austin Plumbing Pros",
      "phone": "512-555-1234",
      "email": "contact@austinplumbing.com",
      "address": "123 Main St, Austin, TX 78701",
      "rating": 4.8,
      "sources": ["yelp.com", "bbb.org"],
      "confidence": 0.95
    }
  ],
  "metrics": {
    "totalFound": 127,
    "afterDedup": 89,
    "sourcesUsed": ["yelp.com", "bbb.org", "yellowpages.com"],
    "processingTimeMs": 3421
  }
}
```

### Health Check

**GET** `/capyweb/health`

Returns system health status and metrics.

### Metrics

**GET** `/capyweb/metrics`

Returns detailed metrics about queries, sources, and performance.

## Configuration

Environment variables:

| Variable | Description | Default |
|----------|-------------|---------|
| `BRAVE_API_KEY` | Brave Search API key for source discovery | (mock mode) |
| `LOG_LEVEL` | Logging level (debug/info/warn/error) | info |
| `MAX_SOURCES` | Maximum sources to scrape | 8 |
| `SCRAPE_TIMEOUT` | Timeout per source (ms) | 30000 |
| `SCRAPE_CONCURRENCY` | Parallel scrape limit | 3 |

## Components

### Engines

- **query-parser.ts**: Extracts structured data from natural language queries
- **source-discovery.ts**: Discovers relevant sources using meta-search
- **source-ranker.ts**: Scores and ranks sources for optimal scraping

### Agents

- **dynamic-scraper.ts**: Generic scraper with heuristics for unknown sites
- **deduplicator.ts**: Fuzzy matching and merging of duplicate leads

### Utils

- **logger.ts**: Structured JSON logging with trace IDs
- **circuit-breaker.ts**: Prevents cascading failures
- **retry.ts**: Exponential backoff with jitter
- **cache.ts**: LRU cache with TTL support
- **metrics.ts**: Metrics collection and reporting

## Testing

Run the test suite:

```bash
cd supabase/functions/capyweb

# Unit tests
deno test --allow-net --allow-env tests/capyweb.test.ts

# Stress tests
deno test --allow-net --allow-env tests/stress.test.ts

# All tests
deno test --allow-net --allow-env tests/
```

## Deployment

Deploy as a Supabase Edge Function:

```bash
supabase functions deploy capyweb
```

## Query Examples

| Query | Parsed Intent |
|-------|---------------|
| "plumbers in Austin, TX" | local_service |
| "best restaurants in San Francisco" | restaurant |
| "lawyers near Los Angeles" | professional |
| "wholesale suppliers in Chicago" | b2b |
| "dentist in Miami FL" | professional |

## Source Categories

| Category | Description | Examples |
|----------|-------------|----------|
| `review_site` | User review platforms | Yelp, Google Reviews |
| `business_directory` | General directories | BBB, Yellow Pages |
| `trade_association` | Industry organizations | Local plumber associations |
| `local_directory` | Regional directories | City business directories |
| `government_registry` | Official registrations | State license databases |
| `industry_directory` | Niche directories | HomeAdvisor, Thumbtack |

## Resilience Features

### Circuit Breaker States

```
CLOSED → [failures exceed threshold] → OPEN
OPEN → [timeout expires] → HALF-OPEN
HALF-OPEN → [success] → CLOSED
HALF-OPEN → [failure] → OPEN
```

### Retry Strategy

- Exponential backoff: `baseDelay * 2^attempt`
- Jitter: ±30% randomness to prevent thundering herd
- Retryable errors: Network timeouts, 5xx status codes, rate limits (429)

## License

MIT
