# CAPY BRAIN 🦫🧠

An AI agent that investigates like a **human researcher on Adderall**. Not a pipeline. A THINKING MACHINE.

## Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│                        CAPY BRAIN                                    │
│                   ReAct Reasoning Loop                               │
│                                                                      │
│   ┌──────────┐    ┌──────────┐    ┌──────────┐    ┌──────────┐     │
│   │  THINK   │───▶│   ACT    │───▶│ OBSERVE  │───▶│ REFLECT  │──┐  │
│   │ (LLM)    │    │ (Source) │    │ (Parse)  │    │ (Eval)   │  │  │
│   └──────────┘    └──────────┘    └──────────┘    └──────────┘  │  │
│        ▲                                                         │  │
│        └─────────────────────────────────────────────────────────┘  │
│                         (Loop until confident)                       │
└─────────────────────────────────────────────────────────────────────┘
```

## Data Sources

| Source | API Key | Description |
|--------|---------|-------------|
| Yelp | `YELP_API_KEY` | Business listings, ratings, reviews |
| Google Maps | `GOOGLE_PLACES_API_KEY` | Authoritative local business data |
| Yellow Pages | - | Scraping (no API needed) |
| LinkedIn | `CLADO_API_KEY` | People search via Clado |
| Apollo | `APOLLO_API_KEY` | B2B contacts with verified emails |
| Crunchbase | `CRUNCHBASE_API_KEY` | Startups, founders, funding |
| Business Registry | - | State SOS filings (scraping) |
| Website Scraper | - | Company websites for contacts |
| Conference Speakers | - | Industry event speakers |
| Web Search | `BRAVE_API_KEY` or `SERPER_API_KEY` | General web search |

## API Usage

### POST /

Send a chat message and receive lead discovery results.

**Request:**
```json
{
  "message": "Find restaurant owners in Santa Cruz",
  "userId": "user123",
  "sessionId": "session456",
  "stream": false
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "leads": [
      {
        "id": "yelp:biz123",
        "name": "Mario's Pizza",
        "phone": "(831) 555-1234",
        "email": "mario@mariospizza.com",
        "website": "https://mariospizza.com",
        "address": "123 Pacific Ave",
        "city": "Santa Cruz",
        "state": "CA",
        "rating": 4.5,
        "source": "Yelp",
        "confidence": 0.9
      }
    ],
    "totalFound": 15,
    "sourcesTried": ["yelp", "google_maps", "yellow_pages"],
    "reasoning": [
      "💭 Starting with Yelp for restaurant data",
      "🔍 Checking yelp: Best source for restaurants",
      "👁 Found 12 results from yelp",
      "🤔 Good results but need more contacts, checking Google Maps"
    ],
    "duration": 8500,
    "confidence": 0.85
  }
}
```

### Streaming Mode

Add `Accept: text/event-stream` header or set `"stream": true` for SSE streaming.

```bash
curl -X POST 'https://your-project.supabase.co/functions/v1/capy-chat' \
  -H 'Content-Type: application/json' \
  -H 'Accept: text/event-stream' \
  -H 'Authorization: Bearer YOUR_ANON_KEY' \
  -d '{"message": "Find CTOs at AI startups"}'
```

Response stream:
```
data: {"type":"thinking","data":{"message":"Understanding query..."},"timestamp":1234567890}

data: {"type":"acting","data":{"message":"Checking linkedin..."},"timestamp":1234567891}

data: {"type":"observing","data":{"message":"Found 8 results","count":8},"timestamp":1234567892}

data: {"type":"reflecting","data":{"message":"Good quality results"},"timestamp":1234567893}

data: {"type":"complete","data":{"leads":[...],"totalFound":25},"timestamp":1234567894}

data: [DONE]
```

### GET /health

Health check endpoint.

```bash
curl 'https://your-project.supabase.co/functions/v1/capy-chat/health'
```

## Query Examples

The brain understands natural language:

- "Find restaurant owners in Austin, TX"
- "Find CTOs at AI startups in San Francisco"
- "Find dentists in Miami who need a website"
- "Find indie hackers building productivity tools"
- "Find plumbers in Seattle"
- "Find conference speakers who talk about machine learning"

## Files

```
capy-chat/
├── index.ts              # Main entry point, HTTP handler
├── router.ts             # Routes requests to brain
├── intents.ts            # Query parsing & intent classification
├── types.ts              # TypeScript types
├── README.md             # This file
└── brain/
    ├── index.ts          # Brain exports
    ├── reasoning-loop.ts # The ReAct agent core
    ├── sources/
    │   ├── index.ts      # Source registry
    │   ├── yelp.ts       # Yelp API/scraping
    │   ├── google-maps.ts
    │   ├── yellow-pages.ts
    │   ├── linkedin.ts
    │   ├── apollo.ts
    │   ├── crunchbase.ts
    │   ├── business-registry.ts
    │   ├── website.ts
    │   ├── conference-speakers.ts
    │   └── web-search.ts
    └── extraction/
        ├── index.ts
        └── contact-finder.ts  # Email/phone extraction
```

## Configuration

Set these environment variables in Supabase dashboard:

```bash
# Required for LLM reasoning (already configured ✅)
GEMINI_API_KEY=...

# Optional - enable more sources
YELP_API_KEY=...
GOOGLE_PLACES_API_KEY=...
CLADO_API_KEY=...        # ✅ configured
APOLLO_API_KEY=...       # ✅ configured
CRUNCHBASE_API_KEY=...
BRAVE_API_KEY=...
SERPER_API_KEY=...
```

## Deploy

```bash
SUPABASE_ACCESS_TOKEN="your_token" \
npx supabase functions deploy capy-chat --project-ref your_project_ref
```

## The Philosophy

This isn't a dumb pipeline that runs the same searches every time. It's an **intelligent agent** that:

1. **THINKS** - Uses LLM to reason about the best approach
2. **ACTS** - Calls the most promising data source
3. **OBSERVES** - Evaluates what came back
4. **REFLECTS** - Decides if it has enough, or needs to try something else
5. **REPEATS** - Until confident it has good results

It adapts its strategy based on:
- What kind of leads you're looking for
- What sources are available
- What results came back
- Whether the data quality is good enough

**Success = User says "holy shit this is smart"** 🦫🧠
