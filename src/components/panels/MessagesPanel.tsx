/**
 * MessagesPanel - SMS/Messaging panel
 * Features SMS inbox with conversations, smart replies, and trust controls
 */

import { useAuth } from '@/hooks/useAuth';
import { SMSInbox } from '@/components/sms/SMSInbox';
import { Badge } from '@/components/ui/badge';

export function MessagesPanel() {
  const { user } = useAuth();

  // SMS is now enabled - toggle this to false to show "Coming Soon" instead
  const SHOW_COMING_SOON = false;

  if (SHOW_COMING_SOON) {
    return (
      <div className="p-4 md:p-6">
        <div className="space-y-6">
          {/* Header with Coming Soon badge */}
          <div className="flex items-start justify-between">
            <div>
              <div className="flex items-center gap-3">
                <h1 className="text-xl sm:text-2xl font-extrabold text-foreground">Messages</h1>
                <Badge className="bg-emerald-500 text-white border-0 px-3 py-1 text-xs font-medium">
                  Coming Soon
                </Badge>
              </div>
              <p className="text-sm sm:text-base text-muted-foreground mt-1">SMS inbox and conversations</p>
            </div>
          </div>

          {/* Coming Soon Card */}
          <div className="relative rounded-2xl border border-dashed border-emerald-500/30 p-8 text-center overflow-hidden">
            <div className="absolute top-4 right-4">
              <div className="bg-emerald-500 text-white text-xs font-medium px-3 py-1.5 rounded-full">
                🚀 Coming Soon
              </div>
            </div>

            <div className="inline-flex items-center justify-center w-16 h-16 rounded-xl bg-emerald-500/10 mb-4 relative">
              <i className="fa-solid fa-comment-sms text-3xl text-emerald-500" />
            </div>
            <h2 className="text-xl font-bold mb-2">SMS Messaging</h2>
            <p className="text-muted-foreground mb-6 max-w-md mx-auto">
              We're working on SMS messaging! Soon you'll be able to send text messages to leads,
              track conversations, and use AI-powered smart replies.
            </p>

            <div className="inline-flex flex-col gap-2 text-left bg-card/50 rounded-xl p-4 border border-border/50">
              <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1">What's Coming:</div>
              <div className="flex items-center gap-2 text-sm">
                <i className="fa-solid fa-check text-emerald-500 text-xs" />
                <span>Two-way SMS conversations</span>
              </div>
              <div className="flex items-center gap-2 text-sm">
                <i className="fa-solid fa-check text-emerald-500 text-xs" />
                <span>AI-generated smart replies</span>
              </div>
              <div className="flex items-center gap-2 text-sm">
                <i className="fa-solid fa-check text-emerald-500 text-xs" />
                <span>Trust levels & autonomy modes</span>
              </div>
              <div className="flex items-center gap-2 text-sm">
                <i className="fa-solid fa-check text-emerald-500 text-xs" />
                <span>Delivery tracking & analytics</span>
              </div>
            </div>
          </div>

          {/* Feature cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[
              { icon: 'fa-inbox', title: 'SMS Inbox', desc: 'Unified inbox with search and filters' },
              { icon: 'fa-wand-magic-sparkles', title: 'Smart Replies', desc: 'AI-generated contextual drafts' },
              { icon: 'fa-sliders', title: 'Trust Levels', desc: 'Per-lead autonomy controls' },
              { icon: 'fa-paper-plane', title: 'Schedule Send', desc: 'Send at optimal times' },
              { icon: 'fa-chart-line', title: 'Analytics', desc: 'Delivery rates and metrics' },
              { icon: 'fa-robot', title: 'AI Autonomy', desc: 'Let AI handle routine replies' },
            ].map((feature) => (
              <div key={feature.title} className="rounded-xl border border-border/50 bg-card/50 p-4 opacity-60">
                <div className="flex items-center gap-3 mb-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-500">
                    <i className={`fa-solid ${feature.icon}`} />
                  </div>
                  <div>
                    <h3 className="font-semibold">{feature.title}</h3>
                    <span className="text-[10px] text-purple-500 font-medium">Coming Soon</span>
                  </div>
                </div>
                <p className="text-sm text-muted-foreground">{feature.desc}</p>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-border bg-muted/30 p-4 text-center">
            <p className="text-sm text-muted-foreground mb-2">
              Want to be notified when SMS messaging launches?
            </p>
            <p className="text-xs text-muted-foreground/70">
              Stay tuned - we'll announce it in the app! 🔔
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Once enabled, show the actual SMS inbox
  return (
    <div className="h-full flex flex-col">
      <div className="flex-1">
        {user && <SMSInbox userId={user.id} />}
      </div>
    </div>
  );
}

export default MessagesPanel;
