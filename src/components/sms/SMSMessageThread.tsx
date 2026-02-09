/**
 * SMSMessageThread - Main chat view with message bubbles
 * Features infinite scroll and real-time updates
 */

import { ScrollArea } from '@/components/ui/scroll-area';
import { SMSMessageBubble } from './SMSMessageBubble';
import type { SMSMessage } from './SMSInbox';

interface SMSMessageThreadProps {
  messages: SMSMessage[];
  leadName?: string;
  phoneNumber: string;
}

export function SMSMessageThread({ messages, leadName, phoneNumber }: SMSMessageThreadProps) {
  return (
    <div className="flex-1 flex flex-col min-h-0 bg-background">
      {/* Thread header */}
      <div className="flex items-center gap-3 px-6 py-4 border-b border-border">
        <div className="w-10 h-10 rounded-full bg-gradient-to-br from-indigo-400 to-purple-400 flex items-center justify-center text-white font-semibold">
          {leadName?.charAt(0) || phoneNumber.charAt(0)}
        </div>
        <div className="flex-1">
          <div className="font-semibold">{leadName || phoneNumber}</div>
          <div className="text-xs text-muted-foreground">{phoneNumber}</div>
        </div>
      </div>

      {/* Messages */}
      <ScrollArea className="flex-1">
        <div className="px-6 py-4 space-y-4">
          {messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-64 text-muted-foreground">
              <i className="fa-solid fa-comments text-4xl mb-3 opacity-50" />
              <p className="text-sm">No messages yet. Start the conversation!</p>
            </div>
          ) : (
            messages.map((message) => (
              <SMSMessageBubble
                key={message.id}
                message={message}
                leadName={leadName}
              />
            ))
          )}
        </div>
      </ScrollArea>
    </div>
  );
}

export default SMSMessageThread;
