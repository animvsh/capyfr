# Capy Issues & Improvement Tracking

## Current Status (2026-02-03)

### ✅ Working Features
- Query parsing with intent detection
- Location extraction (cities, state codes, full state names)
- Yellow Pages scraping
- Basic web scraping fallbacks
- Streaming API responses
- Lead deduplication
- ReAct-style reasoning loop (heuristic mode)

### ⚠️ Partially Working
- Yelp (works sometimes, often blocked with 403)
- LinkedIn (Clado API now requires auth)

### ❌ Not Working (Need API Keys)
- Google Maps / Places API
- Apollo (B2B contacts)
- Crunchbase (startups/funding)
- Brave Search
- Serper (Google Search)
- Perplexity
- Gemini (for grounded search)

## API Key Requirements

### Lead Discovery

| Source | Key Name | Status | Priority |
|--------|----------|--------|----------|
| Gemini | GEMINI_API_KEY | Missing | HIGH - enables LLM reasoning |
| Brave | BRAVE_API_KEY | Missing | HIGH - web search |
| Serper | SERPER_API_KEY | Missing | HIGH - Google search |
| Yelp | YELP_API_KEY | Missing | MEDIUM - better results |
| Google | GOOGLE_PLACES_API_KEY | Missing | MEDIUM - business data |
| Apollo | APOLLO_API_KEY | Missing | HIGH for people search |
| Perplexity | PERPLEXITY_API_KEY | Missing | LOW - alternative search |

### Email Integration (NEW)

| Provider | Keys Needed | Function | Notes |
|----------|-------------|----------|-------|
| Resend | RESEND_API_KEY, EMAIL_FROM | Send emails | Recommended for sending |
| SendGrid | SENDGRID_API_KEY, EMAIL_FROM | Send emails | Alternative sending |
| Nylas | NYLAS_API_KEY, NYLAS_GRANT_ID | Send & Read emails | Recommended for read/write |
| Gmail | GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN | Read emails | Direct Gmail access |

See [EMAIL_SETUP.md](./EMAIL_SETUP.md) for detailed setup instructions.

## Architecture Issues

### 1. API Fallback Chain Not Robust
**Problem**: When an API fails, the fallback chain doesn't always work well.
**Solution**: Implement proper circuit breaker pattern and graceful degradation.

### 2. People Search Fundamentally Limited
**Problem**: People search (CEOs, founders, etc.) returns 0 results without API keys.
**Solution**: Need at least one of: Gemini, Apollo, or Serper key.

### 3. Rate Limiting / Blocking
**Problem**: Sites like Yelp frequently block scrapers.
**Solution**: 
- Add proxy support
- Implement respectful rate limiting
- Add random delays

### 4. No Caching
**Problem**: Repeated queries hit APIs every time.
**Solution**: Implement Redis/KV caching for:
- Source discovery results (24h TTL)
- Lead data (1h TTL)
- API responses (variable TTL)

## Bug Fixes Completed

1. ✅ Location parsing for "City, [Full State Name]" (e.g., "Austin, Texas")
2. ✅ Port conflict with voice biometrics service (now uses PORT env var)

## Recommended Fixes (Priority Order)

### P0 - Critical
1. Add at least GEMINI_API_KEY to Supabase secrets
2. Implement proper error boundaries
3. Fix streaming for frontend compatibility

### P1 - Important  
1. Add caching layer
2. Implement circuit breaker properly
3. Add BRAVE_API_KEY or SERPER_API_KEY

### P2 - Nice to Have
1. Add proxy support for scraping
2. Implement rate limiting
3. Add Apollo integration for people search

## Test Results Summary

| Query Type | Results | Notes |
|------------|---------|-------|
| plumbers in Miami | 22 leads | ✅ Works via Yellow Pages |
| restaurant owners Austin, TX | 25 leads | ✅ Works |
| dentists in NYC | 24 leads | ✅ Works |
| lawyers in California | 25 leads | ✅ Works |
| CEOs at tech startups in SF | 0 leads | ❌ People search broken |
| find founders in Austin | 0 leads | ❌ People search broken |
