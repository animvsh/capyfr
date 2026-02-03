# Email Integration Setup

Capy Chat supports full email integration for sending and reading emails directly from the chat interface.

## Quick Start

### For Sending Emails (Recommended: Resend)

1. Sign up at [Resend](https://resend.com)
2. Create an API key
3. Verify your sending domain
4. Add to Supabase secrets:

```bash
supabase secrets set RESEND_API_KEY=re_xxxxxxxxxxxx
supabase secrets set EMAIL_FROM=you@yourdomain.com
```

### For Reading Emails (Recommended: Nylas)

1. Sign up at [Nylas](https://www.nylas.com)
2. Create an application
3. Connect your email account to get a Grant ID
4. Add to Supabase secrets:

```bash
supabase secrets set NYLAS_API_KEY=nyk_v0_xxxxxxxxxxxx
supabase secrets set NYLAS_GRANT_ID=xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
```

## Supported Providers

### Sending Email

| Provider | Secrets Needed | Notes |
|----------|---------------|-------|
| **Resend** (recommended) | `RESEND_API_KEY`, `EMAIL_FROM` | Simple, modern API. Free tier: 3k emails/month |
| **SendGrid** | `SENDGRID_API_KEY`, `EMAIL_FROM` | Established provider. Free tier: 100 emails/day |
| **Nylas** | `NYLAS_API_KEY`, `NYLAS_GRANT_ID` | Also supports reading. Enterprise pricing |

### Reading Email

| Provider | Secrets Needed | Notes |
|----------|---------------|-------|
| **Nylas** (recommended) | `NYLAS_API_KEY`, `NYLAS_GRANT_ID` | Unified API for Gmail, Outlook, etc. |
| **Gmail API** | `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN` | Direct Gmail access. Requires OAuth setup |

## Setting Secrets

```bash
# Using Supabase CLI
cd your-project
supabase secrets set KEY=value

# List current secrets (names only)
supabase secrets list
```

## Chat Commands

Once configured, use these commands in the chat:

### Send Email
```
send email to john@example.com about our meeting tomorrow
email alice@test.com subject: Project Update body: The project is on track...
compose email to team@company.com regarding Q4 results
```

### Read Emails
```
check my inbox
show my unread emails
read my last 5 emails
get emails from boss@company.com
```

### Search Emails
```
search emails for invoice
find emails about project alpha
emails from john containing budget
```

## Provider Setup Details

### Resend Setup

1. Go to [resend.com](https://resend.com) and sign up
2. Navigate to API Keys → Create API Key
3. Add and verify your domain under Domains
4. Set the secrets:
   ```bash
   supabase secrets set RESEND_API_KEY=re_xxxxxxxxxxxx
   supabase secrets set EMAIL_FROM=hello@yourdomain.com
   ```

### SendGrid Setup

1. Go to [sendgrid.com](https://sendgrid.com) and sign up
2. Navigate to Settings → API Keys → Create API Key
3. Verify your sending domain/email
4. Set the secrets:
   ```bash
   supabase secrets set SENDGRID_API_KEY=SG.xxxxxxxxxxxx
   supabase secrets set EMAIL_FROM=hello@yourdomain.com
   ```

### Nylas Setup (Read + Write)

1. Go to [nylas.com](https://www.nylas.com) and sign up
2. Create a new application
3. Connect your email account (Gmail, Outlook, etc.)
4. Copy your API Key and Grant ID
5. Set the secrets:
   ```bash
   supabase secrets set NYLAS_API_KEY=nyk_v0_xxxxxxxxxxxx
   supabase secrets set NYLAS_GRANT_ID=xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
   ```

### Gmail API Setup (Advanced)

1. Go to [Google Cloud Console](https://console.cloud.google.com)
2. Create a project and enable Gmail API
3. Create OAuth 2.0 credentials (Web application)
4. Use OAuth Playground or your app to get a refresh token
5. Set the secrets:
   ```bash
   supabase secrets set GMAIL_CLIENT_ID=xxxxx.apps.googleusercontent.com
   supabase secrets set GMAIL_CLIENT_SECRET=GOCSPX-xxxxx
   supabase secrets set GMAIL_REFRESH_TOKEN=1//xxxxx
   ```

## Health Check

Check if email is configured:

```bash
curl https://your-project.supabase.co/functions/v1/capy-chat/health | jq
```

Look for:
```json
{
  "capabilities": ["send_email", "read_emails", "search_emails"],
  "email": {
    "send": "resend",
    "read": "nylas",
    "fromEmail": "hello@yourdomain.com"
  }
}
```

## Troubleshooting

### "Email sending is not configured"
- Make sure you've set `RESEND_API_KEY`, `SENDGRID_API_KEY`, or `NYLAS_API_KEY`
- Redeploy the function after setting secrets

### "Email reading is not configured"  
- Set `NYLAS_API_KEY` + `NYLAS_GRANT_ID`, or Gmail OAuth credentials
- Redeploy the function after setting secrets

### "Failed to send email"
- Check that `EMAIL_FROM` is a verified email/domain
- Verify API key is correct and has sending permissions
- Check Resend/SendGrid dashboard for error details

### "Failed to refresh Gmail access token"
- Refresh token may have expired (Gmail refresh tokens can expire)
- Re-authenticate and get a new refresh token
- Check that Gmail API is enabled in your Google Cloud project

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│                      Capy Chat                          │
│                                                         │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐    │
│  │   Router    │→ │  Email      │→ │  Provider   │    │
│  │             │  │  Handler    │  │  API        │    │
│  └─────────────┘  └─────────────┘  └─────────────┘    │
│                                           │            │
│                          ┌────────────────┼────────┐   │
│                          ↓                ↓        ↓   │
│                     ┌─────────┐    ┌─────────┐  ┌────┐│
│                     │ Resend  │    │  Nylas  │  │Gmail││
│                     └─────────┘    └─────────┘  └────┘│
└─────────────────────────────────────────────────────────┘
```
