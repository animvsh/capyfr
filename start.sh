#!/bin/bash
# CapyWeb Startup Script

echo "🦫 Starting CapyWeb..."

# Kill any existing processes
pkill -f "deno.*index.ts" 2>/dev/null || true
pkill -f "next dev" 2>/dev/null || true
sleep 1

# Get the directory of this script
DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"

# Start backend with demo mode (remove DEMO_MODE=true for production with API keys)
echo "Starting backend..."
cd "$DIR/supabase/functions/capyweb"
DEMO_MODE=true nohup deno run --allow-net --allow-env --allow-read index.ts > /tmp/capy-backend.log 2>&1 &
BACKEND_PID=$!

# Wait for backend
sleep 2

# Check if backend started
if curl -s http://localhost:8000 > /dev/null 2>&1; then
  echo "✅ Backend running on http://localhost:8000"
else
  echo "❌ Backend failed to start. Check /tmp/capy-backend.log"
  exit 1
fi

# Start frontend
echo "Starting frontend..."
cd "$DIR/web"
nohup npm run dev > /tmp/capy-frontend.log 2>&1 &
FRONTEND_PID=$!

# Wait for frontend
sleep 4

# Check if frontend started
if curl -s http://localhost:3001 > /dev/null 2>&1; then
  echo "✅ Frontend running on http://localhost:3001"
elif curl -s http://localhost:3000 > /dev/null 2>&1; then
  echo "✅ Frontend running on http://localhost:3000"
else
  echo "❌ Frontend failed to start. Check /tmp/capy-frontend.log"
fi

echo ""
echo "🎉 CapyWeb is ready!"
echo ""
echo "Open http://localhost:3001 in your browser"
echo ""
echo "To stop: pkill -f 'deno.*index.ts' && pkill -f 'next dev'"
