#!/bin/bash
# CapyWeb Startup Script

echo "🦫 Starting CapyWeb..."

# Kill any existing processes
pkill -f "deno.*index.ts" 2>/dev/null || true
pkill -f "next dev" 2>/dev/null || true
sleep 1

# Get the directory of this script
DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"

# Start backend (CapyChat)
echo "Starting CapyChat backend..."
cd "$DIR/supabase/functions/capy-chat"
# Load environment variables if .env exists
if [ -f "$DIR/.env" ]; then
  export $(cat "$DIR/.env" | xargs)
fi
nohup deno run --allow-net --allow-env --allow-read index.ts > /tmp/capy-chat.log 2>&1 &
BACKEND_PID=$!

# Wait for backend
sleep 2

# Check if backend started
if curl -s http://localhost:8000/health > /dev/null 2>&1; then
  echo "✅ CapyChat running on http://localhost:8000"
else
  echo "❌ CapyChat failed to start. Check /tmp/capy-chat.log"
  exit 1
fi

echo ""
echo "🎉 CapyChat is ready! (API Only)"
echo ""
echo "Health Check: curl http://localhost:8000/health"
echo "Chat Endpoint: POST http://localhost:8000/"
echo ""
echo "To stop: pkill -f 'deno.*index.ts'"

