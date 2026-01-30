# CapyWeb API Documentation

Complete API reference for the CapyWeb lead discovery platform.

## Base URL

```
Production: https://lnfkmfjlbisdikwmjxdy.supabase.co/functions/v1
Local:      http://localhost:54321/functions/v1
```

---

## Endpoints

### 1. CapyWeb (Full API)

**POST** `/capyweb`

The main lead discovery endpoint with full configuration options.

#### Request Headers

| Header | Value | Required |
|--------|-------|----------|
| `Content-Type` | `application/json` | Yes |
| `Authorization` | `Bearer <SUPABASE_ANON_KEY>` | Production only |
| `Accept` | `application/json` or `text/event-stream` | Optional |

#### Request Body

```typescript
interface CapyWebRequest {
  query: string;           // Natural language query (required)
  maxResults?: number;     // Max leads to return (default: 100)
  timeout?: number;        // Request timeout in ms (default: 30000)
  filters?: {
    minRating?: number;    // Minimum star rating (0-5)
    hasEmail?: boolean;    // Only leads with email
    hasPhone?: boolean;    // Only leads with phone
    categories?: string[]; // Filter by business categories
  };
  options?: {
    skipCache?: boolean;   // Bypass discovery cache
    includeRawData?: boolean; // Include raw scraped data
    maxSources?: number;   // Max sources to scrape (default: 10)
  };
}
```

#### Example Request

```bash
curl -X POST "https://lnfkmfjlbisdikwmjxdy.supabase.co/functions/v1/capyweb" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_ANON_KEY" \
  -d '{
    "query": "plumbers in Santa Cruz, CA",
    "maxResults": 20,
    "timeout": 30000,
    "filters": {
      "minRating": 4.0,
      "hasEmail": true
    },
    "options": {
      "maxSources": 5
    }
  }'
```

#### Response (JSON)

```typescript
interface CapyWebResponse {
  success: boolean;
  query: {
    industry: string;
    businessType: string;
    location: {
      city?: string;
      state?: string;
      country: string;
    };
    modifiers: string[];
    intent: 'local_service' | 'b2b' | 'professional' | 'restaurant' | 'retail' | 'general';
    rawQuery: string;
  };
  leads: Array<{
    id: string;
    name: string;
    phone?: string;
    email?: string;
    website?: string;
    address?: string;
    city?: string;
    state?: string;
    zip?: string;
    rating?: number;
    reviewCount?: number;
    categories?: string[];
    sources: string[];       // All sources that found this lead
    confidence: number;      // 0-1 data quality score
    extractedAt: string;     // ISO timestamp
  }>;
  metrics: {
    totalFound: number;      // Leads before dedup
    afterDedup: number;      // Leads after dedup
    sourcesUsed: string[];   // Domains scraped
    processingTimeMs: number;
  };
  errors?: Array<{
    source: string;
    error: string;
  }>;
}
```

#### Example Response

```json
{
  "success": true,
  "query": {
    "industry": "plumbing",
    "businessType": "plumber",
    "location": {
      "city": "Santa Cruz",
      "state": "CA",
      "country": "US"
    },
    "modifiers": [],
    "intent": "local_service",
    "rawQuery": "plumbers in Santa Cruz, CA"
  },
  "leads": [
    {
      "id": "yelp:abc-plumbing-santa-cruz",
      "name": "ABC Plumbing",
      "phone": "(831) 555-1234",
      "email": "info@abcplumbing.com",
      "website": "https://abcplumbing.com",
      "address": "123 Main St",
      "city": "Santa Cruz",
      "state": "CA",
      "zip": "95060",
      "rating": 4.8,
      "reviewCount": 127,
      "categories": ["Plumbing", "Water Heater Installation"],
      "sources": ["Yelp", "BBB"],
      "confidence": 0.95,
      "extractedAt": "2025-01-29T21:30:00.000Z"
    }
  ],
  "metrics": {
    "totalFound": 45,
    "afterDedup": 32,
    "sourcesUsed": ["yelp.com", "bbb.org", "yellowpages.com"],
    "processingTimeMs": 2847
  }
}
```

---

### 2. Streaming Mode (SSE)

Request Server-Sent Events for real-time results as they're discovered.

#### Request

Same as above, but add header:
```
Accept: text/event-stream
```

#### Response Stream

```
data: {"type":"start","data":{"traceId":"abc12345"}}

data: {"type":"parsed","data":{"industry":"plumbing","businessType":"plumber",...}}

data: {"type":"sources","data":{"count":5,"sources":["yelp.com","bbb.org","yellowpages.com"]}}

data: {"type":"lead","data":{"name":"ABC Plumbing","phone":"(831) 555-1234",...}}

data: {"type":"lead","data":{"name":"XYZ Plumbing","phone":"(831) 555-5678",...}}

data: {"type":"progress","data":{"completed":3,"total":5,"source":"bbb.org"}}

data: {"type":"complete","data":{"leads":[...],"stats":{...},"processingTimeMs":2500}}

data: [DONE]
```

#### Event Types

| Type | Description | Data |
|------|-------------|------|
| `start` | Processing started | `{ traceId: string }` |
| `parsed` | Query parsed | `ParsedQuery` object |
| `sources` | Sources selected | `{ count, sources[] }` |
| `lead` | New lead found | `BusinessLead` object |
| `progress` | Scrape progress | `{ completed, total, source }` |
| `complete` | All done | Final results + stats |
| `error` | Error occurred | `{ message: string }` |

---

### 3. Unified Lead Discovery (Simple API)

**GET/POST** `/unified-lead-discovery`

Simplified interface for common use cases.

#### GET Request

```bash
curl "https://lnfkmfjlbisdikwmjxdy.supabase.co/functions/v1/unified-lead-discovery?q=plumbers&location=Santa+Cruz,+CA&limit=20&email=true"
```

#### Query Parameters

| Param | Description | Default |
|-------|-------------|---------|
| `q` or `query` | Search query | Required |
| `location` or `loc` | Location filter | Optional |
| `industry` or `type` | Industry filter | Optional |
| `limit` | Max results | 20 |
| `email` | Require email (`true`/`false`) | false |
| `phone` | Require phone (`true`/`false`) | false |
| `rating` | Minimum rating (0-5) | 0 |

#### POST Request

```bash
curl -X POST "https://lnfkmfjlbisdikwmjxdy.supabase.co/functions/v1/unified-lead-discovery" \
  -H "Content-Type: application/json" \
  -d '{
    "query": "plumbers",
    "location": "Santa Cruz, CA",
    "maxResults": 20,
    "requireEmail": true,
    "requirePhone": false,
    "minRating": 4.0
  }'
```

#### Response

```json
{
  "success": true,
  "query": "plumbers in Santa Cruz, CA",
  "leads": [
    {
      "name": "ABC Plumbing",
      "phone": "(831) 555-1234",
      "email": "info@abcplumbing.com",
      "website": "https://abcplumbing.com",
      "address": "123 Main St",
      "city": "Santa Cruz",
      "state": "CA",
      "rating": 4.8,
      "source": "Yelp, BBB"
    }
  ],
  "count": 15,
  "processingTimeMs": 2500
}
```

---

## Error Handling

### HTTP Status Codes

| Code | Description |
|------|-------------|
| 200 | Success |
| 400 | Bad request (missing/invalid parameters) |
| 405 | Method not allowed |
| 500 | Server error |

### Error Response Format

```json
{
  "success": false,
  "error": "Missing query parameter",
  "leads": [],
  "metrics": {
    "totalFound": 0,
    "afterDedup": 0,
    "sourcesUsed": [],
    "processingTimeMs": 150
  }
}
```

### Common Errors

| Error | Cause | Solution |
|-------|-------|----------|
| `Missing query parameter` | No query provided | Add `query` field |
| `Circuit X is open` | Source failing repeatedly | Wait for circuit to reset (30s) |
| `Timeout exceeded` | Request took too long | Reduce `maxSources` or increase `timeout` |
| `No scrapable sources found` | Can't find relevant directories | Try broader query |

---

## Rate Limits

### Built-in Limits

- **Concurrent requests**: 5 sources scraped in parallel
- **Per-source timeout**: 30 seconds default
- **Circuit breaker**: Opens after 5 consecutive failures per source
- **Cache**: Source discovery cached 24 hours, leads cached 1 hour

### Recommendations

- Keep `maxResults` ≤ 100 for best performance
- Use `maxSources` ≤ 10 for faster responses
- Enable streaming for requests > 20 seconds
- Use filters to reduce processing time

---

## Authentication

### Local Development
No authentication required when using `--no-verify-jwt`.

### Production
Include the Supabase anon key in the Authorization header:

```bash
Authorization: Bearer YOUR_SUPABASE_ANON_KEY
```

---

## Query Language

The system parses natural language queries. Supported patterns:

### Location Formats
- `plumbers in Santa Cruz, CA`
- `plumbers Santa Cruz California`
- `plumbers near San Francisco`

### Business Types
- Home services: plumber, electrician, HVAC, roofer, painter, contractor
- Professional: lawyer, accountant, doctor, dentist, realtor
- Food: restaurant, cafe, bakery, caterer
- Automotive: mechanic, auto repair, car wash
- And many more...

### Modifiers (optional)
- `best plumbers` - recognized but doesn't affect results
- `licensed contractors` - recognized modifier
- `24/7 emergency plumber` - emergency modifier

---

## Code Examples

### JavaScript/TypeScript

```typescript
async function findLeads(query: string, location: string) {
  const response = await fetch(
    'https://lnfkmfjlbisdikwmjxdy.supabase.co/functions/v1/capyweb',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${process.env.SUPABASE_ANON_KEY}`,
      },
      body: JSON.stringify({
        query: `${query} in ${location}`,
        maxResults: 50,
        filters: { hasEmail: true },
      }),
    }
  );
  
  const data = await response.json();
  return data.leads;
}
```

### Python

```python
import requests

def find_leads(query: str, location: str) -> list:
    response = requests.post(
        'https://lnfkmfjlbisdikwmjxdy.supabase.co/functions/v1/capyweb',
        headers={
            'Content-Type': 'application/json',
            'Authorization': f'Bearer {SUPABASE_ANON_KEY}',
        },
        json={
            'query': f'{query} in {location}',
            'maxResults': 50,
            'filters': {'hasEmail': True},
        },
    )
    return response.json()['leads']
```

### Streaming (JavaScript)

```typescript
async function streamLeads(query: string) {
  const response = await fetch(
    'https://lnfkmfjlbisdikwmjxdy.supabase.co/functions/v1/capyweb',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'text/event-stream',
      },
      body: JSON.stringify({ query }),
    }
  );

  const reader = response.body!.getReader();
  const decoder = new TextDecoder();

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    const lines = decoder.decode(value).split('\n');
    for (const line of lines) {
      if (line.startsWith('data: ') && line !== 'data: [DONE]') {
        const event = JSON.parse(line.slice(6));
        if (event.type === 'lead') {
          console.log('Found:', event.data.name);
        }
      }
    }
  }
}
```
