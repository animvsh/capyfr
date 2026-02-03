# CapyWeb Deployment Guide

## Cloudflare Pages Deployment

### Option 1: CLI Deployment

```bash
# Install wrangler if not already
npm install -g wrangler

# Login to Cloudflare
wrangler login

# Build and deploy
npm run deploy
```

### Option 2: Git Integration (Recommended)

1. Push to GitHub/GitLab
2. Go to [Cloudflare Dashboard](https://dash.cloudflare.com/) → Pages
3. Create new project → Connect to Git
4. Settings:
   - **Framework preset**: None (Static HTML)
   - **Build command**: `npm run build`
   - **Build output directory**: `out`
   - **Root directory**: `web`

### Environment Variables

Set in Cloudflare Pages dashboard:
- `NEXT_PUBLIC_API_URL` = Your Supabase function URL

### Custom Domain

1. Pages → Your Project → Custom domains
2. Add domain (e.g., `app.capyweb.com`)
3. Update DNS as instructed

## PWA Installation

Users can install as:
- **iOS**: Share → Add to Home Screen
- **Android**: Chrome menu → Install app
- **Desktop**: URL bar install icon

## Files

- `_headers` - Security headers, caching rules
- `_redirects` - SPA routing fallback
- `wrangler.toml` - Cloudflare config
- `manifest.json` - PWA manifest
- `sw.js` - Service worker for offline support
