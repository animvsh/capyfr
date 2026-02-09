/**
 * SMSConversationList - Left sidebar with list of SMS conversations
 * Features search, filters, and conversation cards
 */

import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';
import type { SMSConversation } from './SMSInbox';

interface SMSConversationListProps {
  conversations: SMSConversation[];
  selectedConversationId: string | null;
  onSelectConversation: (conversation: SMSConversation) => void;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  loading: boolean;
}

const trustLevelColors = {
  locked: 'bg-red-500/10 text-red-500 border-red-500/20',
  normal: 'bg-yellow-500/10 text-yellow-500 border-yellow-500/20',
  trusted: 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20',
  vip: 'bg-purple-500/10 text-purple-500 border-purple-500/20',
};

const trustLevelIcons = {
  locked: 'fa-lock',
  normal: 'fa-shield',
  trusted: 'fa-shield-check',
  vip: 'fa-crown',
};

export function SMSConversationList({
  conversations,
  selectedConversationId,
  onSelectConversation,
  searchQuery,
  onSearchChange,
  loading,
}: SMSConversationListProps) {
  const formatLastMessageTime = (date: string | null) => {
    if (!date) return '';
    const now = new Date();
    const then = new Date(date);
    const diffMs = now.getTime() - then.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return 'now';
    if (diffMins < 60) return `${diffMins}m`;
    if (diffHours < 24) return `${diffHours}h`;
    if (diffDays < 7) return `${diffDays}d`;
    return then.toLocaleDateString();
  };

  return (
    <div className="flex flex-col h-full bg-card border-r border-border">
      {/* Search */}
      <div className="p-4 border-b border-border">
        <div className="relative">
          <i className="fa-solid fa-search absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm" />
          <Input
            placeholder="Search conversations..."
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            className="pl-9 h-10"
          />
        </div>
      </div>

      {/* Conversation list */}
      <ScrollArea className="flex-1">
        {loading ? (
          <div className="flex items-center justify-center h-32">
            <i className="fa-solid fa-circle-notch fa-spin text-2xl text-muted-foreground" />
          </div>
        ) : conversations.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-32 text-muted-foreground p-4 text-center">
            <i className="fa-solid fa-comment-slash text-3xl mb-2 opacity-50" />
            <p className="text-sm">No conversations yet</p>
          </div>
        ) : (
          <div className="p-2 space-y-1">
            {conversations.map((conversation) => (
              <button
                key={conversation.id}
                onClick={() => onSelectConversation(conversation)}
                className={cn(
                  'w-full text-left p-3 rounded-lg transition-all duration-150',
                  'hover:bg-muted/50 active:scale-[0.98]',
                  selectedConversationId === conversation.id
                    ? 'bg-primary/10 border border-primary/20'
                    : 'border border-transparent'
                )}
              >
                <div className="flex items-start gap-3">
                  {/* Avatar */}
                  <div className="flex-shrink-0">
                    {conversation.lead?.avatar_url ? (
                      <img
                        src={conversation.lead.avatar_url}
                        alt={conversation.lead.name}
                        className="w-10 h-10 rounded-full object-cover"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-gradient-to-br from-indigo-400 to-purple-400 flex items-center justify-center text-white font-semibold">
                        {conversation.lead?.name?.charAt(0) || conversation.phone_number.charAt(0)}
                      </div>
                    )}
                  </div>

                  {/* Content */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-semibold text-sm truncate">
                        {conversation.lead?.name || conversation.phone_number}
                      </span>
                      <span className="text-xs text-muted-foreground flex-shrink-0">
                        {formatLastMessageTime(conversation.last_message_at)}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 mb-1">
                      {conversation.campaign && (
                        <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4">
                          {conversation.campaign.name}
                        </Badge>
                      )}
                      <Badge
                        variant="outline"
                        className={cn('text-[10px] px-1.5 py-0 h-4', trustLevelColors[conversation.trust_level])}
                      >
                        <i className={cn('fa-solid', trustLevelIcons[conversation.trust_level], 'mr-1')} />
                        {conversation.trust_level}
                      </Badge>
                    </div>

                    <p className="text-xs text-muted-foreground truncate">
                      {conversation.lead?.company && `${conversation.lead.company} • `}
                      {conversation.phone_number}
                    </p>
                  </div>

                  {/* Unread badge */}
                  {conversation._unread > 0 && (
                    <div className="flex-shrink-0">
                      <div className="w-5 h-5 rounded-full bg-primary text-primary-foreground text-xs font-medium flex items-center justify-center">
                        {conversation._unread > 9 ? '9+' : conversation._unread}
                      </div>
                    </div>
                  )}
                </div>
              </button>
            ))}
          </div>
        )}
      </ScrollArea>
    </div>
  );
}

export default SMSConversationList;
