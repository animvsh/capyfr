/**
 * SMSMessageBubble - Individual message display component
 * Different styling for inbound vs outbound messages
 */

import { cn } from '@/lib/utils';
import type { SMSMessage } from './SMSInbox';

interface SMSMessageBubbleProps {
  message: SMSMessage;
  leadName?: string;
}

const statusIcons = {
  sent: { icon: 'fa-check', color: 'text-muted-foreground', tooltip: 'Sent' },
  delivered: { icon: 'fa-check-double', color: 'text-emerald-500', tooltip: 'Delivered' },
  failed: { icon: 'fa-circle-xmark', color: 'text-destructive', tooltip: 'Failed' },
  pending: { icon: 'fa-clock', color: 'text-muted-foreground', tooltip: 'Sending...' },
  undelivered: { icon: 'fa-circle-xmark', color: 'text-destructive', tooltip: 'Undelivered' },
};

const intentBadges = {
  question: { label: 'Question', color: 'bg-blue-500/10 text-blue-500' },
  objection: { label: 'Objection', color: 'bg-orange-500/10 text-orange-500' },
  interest: { label: 'Interest', color: 'bg-emerald-500/10 text-emerald-500' },
  scheduling: { label: 'Scheduling', color: 'bg-purple-500/10 text-purple-500' },
  opt_out: { label: 'Opt-out', color: 'bg-red-500/10 text-red-500' },
  other: { label: 'Other', color: 'bg-gray-500/10 text-gray-500' },
};

export function SMSMessageBubble({ message, leadName }: SMSMessageBubbleProps) {
  const isOutbound = message.direction === 'outbound';
  const status = message.status as keyof typeof statusIcons;

  const formatTime = (date: string) => {
    return new Date(date).toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
  };

  return (
    <div
      className={cn(
        'flex w-full',
        isOutbound ? 'justify-end' : 'justify-start'
      )}
    >
      <div
        className={cn(
          'flex flex-col max-w-[75%] md:max-w-[60%]',
          isOutbound ? 'items-end' : 'items-start'
        )}
      >
        {/* Intent badge (inbound messages only) */}
        {!isOutbound && message.intent && intentBadges[message.intent as keyof typeof intentBadges] && (
          <div className="mb-1">
            <span
              className={cn(
                'text-[10px] px-2 py-0.5 rounded-full font-medium',
                intentBadges[message.intent as keyof typeof intentBadges]?.color
              )}
            >
              {intentBadges[message.intent as keyof typeof intentBadges]?.label}
            </span>
          </div>
        )}

        {/* Message bubble */}
        <div
          className={cn(
            'rounded-2xl px-4 py-2.5 shadow-sm',
            isOutbound
              ? 'bg-primary text-primary-foreground rounded-br-sm'
              : 'bg-muted text-foreground rounded-bl-sm'
          )}
        >
          <p className="text-sm whitespace-pre-wrap break-words">{message.body}</p>
        </div>

        {/* Metadata */}
        <div className={cn(
          'flex items-center gap-2 mt-1 px-1',
          isOutbound ? 'flex-row-reverse' : 'flex-row'
        )}>
          <span className="text-[11px] text-muted-foreground">
            {formatTime(message.created_at)}
          </span>

          {/* Delivery status (outbound only) */}
          {isOutbound && statusIcons[status] && (
            <div className="flex items-center gap-1" title={statusIcons[status].tooltip}>
              <i className={cn(
                'fa-solid',
                statusIcons[status].icon,
                statusIcons[status].color,
                'text-[10px]'
              )} />
            </div>
          )}

          {/* Error message */}
          {message.status === 'failed' && message.error_message && (
            <span className="text-[10px] text-destructive truncate max-w-[150px]" title={message.error_message}>
              {message.error_message}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

export default SMSMessageBubble;
