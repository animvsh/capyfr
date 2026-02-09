# Booking Edge Function

Creates real Google Calendar events and stores booking records in Supabase.

## Features

- ✅ **Real Google Calendar Integration** - Creates actual calendar events via the Google Calendar API
- ✅ **Google Meet Links** - Automatically generates video conference links
- ✅ **Email Invites** - Sends calendar invites to attendees
- ✅ **Supabase Storage** - Persists all booking records in the database
- ✅ **Cancellation Support** - Cancel bookings and remove from calendar

## Environment Variables

Set these in your Supabase project settings or `.env` file:

```bash
# Required: Google Service Account for Calendar API
# Create at: https://console.cloud.google.com/iam-admin/serviceaccounts
# Enable: Google Calendar API
# Download JSON key and base64 encode: base64 -i service-account.json
GOOGLE_SERVICE_ACCOUNT_KEY=<base64-encoded-service-account-json>

# Required: Calendar to add events to
# Use 'primary' for the service account's calendar, or share a calendar with the service account
GOOGLE_CALENDAR_ID=your-calendar-id@group.calendar.google.com

# Auto-set by Supabase
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
```

## Google Calendar Setup

1. **Create a Google Cloud Project** (or use existing)
   - Go to https://console.cloud.google.com
   - Create a new project or select existing

2. **Enable Google Calendar API**
   - Go to APIs & Services > Enable APIs
   - Search for "Google Calendar API"
   - Click Enable

3. **Create Service Account**
   - Go to IAM & Admin > Service Accounts
   - Create a new service account
   - Download JSON key file

4. **Share Calendar with Service Account**
   - Open Google Calendar
   - Find the calendar you want to use
   - Settings > Share with specific people
   - Add the service account email (ends with @*.iam.gserviceaccount.com)
   - Give "Make changes to events" permission

5. **Encode and Set Key**
   ```bash
   # On macOS/Linux:
   base64 -i service-account.json | tr -d '\n'
   
   # Copy output and set as GOOGLE_SERVICE_ACCOUNT_KEY
   ```

## API Endpoints

### POST / - Create Booking

```json
{
  "leadId": "lead-123",
  "leadName": "John Smith",
  "leadEmail": "john@example.com",
  "leadPhone": "+1-555-0123",
  "leadWebsite": "https://example.com",
  "startTime": "2024-01-15T10:00:00Z",
  "endTime": "2024-01-15T10:30:00Z",
  "duration": 30,
  "timezone": "America/Los_Angeles",
  "title": "Call with John Smith",
  "userId": "user-456"
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "id": "booking-uuid",
    "lead_id": "lead-123",
    "lead_name": "John Smith",
    "title": "Call with John Smith",
    "start_time": "2024-01-15T10:00:00Z",
    "end_time": "2024-01-15T10:30:00Z",
    "google_event_id": "google-event-id",
    "google_calendar_link": "https://calendar.google.com/event?eid=...",
    "calendar_synced": true,
    "status": "scheduled",
    "created_at": "2024-01-14T12:00:00Z"
  }
}
```

### GET /:id - Get Booking

Returns booking details by ID.

### DELETE /:id - Cancel Booking

Cancels the booking and removes from Google Calendar.

### GET /list - List Bookings

Query parameters:
- `leadId` - Filter by lead
- `status` - Filter by status (scheduled, completed, cancelled, no_show)
- `startDate` - Filter by start date (ISO 8601)
- `endDate` - Filter by end date (ISO 8601)
- `limit` - Maximum number of results

### GET /health - Health Check

Returns service status and configuration info.

## Database Schema

The function uses a `bookings` table. Run the migration:

```sql
-- See: supabase/migrations/20260203_create_bookings_table.sql
```

## Local Development

```bash
# Start Supabase locally
supabase start

# Run the function
supabase functions serve booking --env-file .env.local

# Test health endpoint
curl http://localhost:54321/functions/v1/booking/health
```

## Deployment

```bash
# Deploy to Supabase
supabase functions deploy booking

# Set secrets
supabase secrets set GOOGLE_SERVICE_ACCOUNT_KEY="your-base64-encoded-key"
supabase secrets set GOOGLE_CALENDAR_ID="your-calendar-id"
```

## Frontend Integration

```typescript
import { createBooking } from '@/lib/supabase';

const response = await createBooking({
  leadId: lead.id,
  leadName: lead.name,
  leadEmail: lead.email,
  startTime: new Date('2024-01-15T10:00:00').toISOString(),
  endTime: new Date('2024-01-15T10:30:00').toISOString(),
  duration: 30,
});

if (response.success) {
  console.log('Booking created:', response.data);
  // Booking is now in Google Calendar and Supabase
}
```
