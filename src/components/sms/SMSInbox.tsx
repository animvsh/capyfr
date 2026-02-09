/**
 * SMSInbox - Main SMS inbox container with two-column layout
 * Features conversation list, message thread, and compose box
 */

import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { SMSConversationList } from './SMSConversationList';
import { SMSMessageThread } from './SMSMessageThread';
import { SMSComposeBox } from './SMSComposeBox';
import { SMSLeadCard } from './SMSLeadCard';

export interface SMSConversation {
  id: string;
  lead_id: string | null;
  phone_number: string;
  status: string;
  trust_level: 'locked' | 'normal' | 'trusted' | 'vip';
  autonomy_mode: 'manual' | 'assisted' | 'autonomous';
  last_message_at: string | null;
  lead?: {
    name: string;
    email: string | null;
    company: string | null;
    avatar_url: string | null;
  };
  campaign?: {
    name: string;
  };
  _unread: number;
}

export interface SMSMessage {
  id: string;
  conversation_id: string;
  direction: 'inbound' | 'outbound';
  status: 'pending' | 'sent' | 'delivered' | 'failed' | 'undelivered';
  body: string;
  intent: string | null;
  created_at: string;
  sent_at: string | null;
  delivered_at: string | null;
}

interface SMSInboxProps {
  userId: string;
}

export function SMSInbox({ userId }: SMSInboxProps) {
  const [conversations, setConversations] = useState<SMSConversation[]>([]);
  const [selectedConversation, setSelectedConversation] = useState<SMSConversation | null>(null);
  const [messages, setMessages] = useState<SMSMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  // Load conversations
  useEffect(() => {
    loadConversations();

    // Subscribe to new messages
    const channel = supabase
      .channel('sms-inbox')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'sms_messages',
          filter: `conversation_id=in.(${conversations.map(c => c.id).join(',')})`
        },
        () => {
          loadConversations();
          if (selectedConversation) {
            loadMessages(selectedConversation.id);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId]);

  const loadConversations = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('sms_conversations')
        .select(`
          id,
          lead_id,
          phone_number,
          status,
          trust_level,
          autonomy_mode,
          last_message_at,
          campaign_id,
          leads (
            name,
            email,
            company,
            avatar_url
          ),
          campaigns (
            name
          ),
          sms_messages (count)
        `)
        .eq('user_id', userId)
        .eq('status', 'active')
        .order('last_message_at', { ascending: false, nullsFirst: false });

      if (error) throw error;

      const conversationsWithUnread = (data || []).map((conv: any) => ({
        ...conv,
        lead: conv.leads,
        campaign: conv.campaigns,
        _unread: conv.sms_messages?.[0]?.count || 0
      }));

      setConversations(conversationsWithUnread);

      // Auto-select first conversation if none selected
      if (!selectedConversation && conversationsWithUnread.length > 0) {
        setSelectedConversation(conversationsWithUnread[0]);
        loadMessages(conversationsWithUnread[0].id);
      }
    } catch (err) {
      console.error('Failed to load conversations:', err);
    } finally {
      setLoading(false);
    }
  };

  const loadMessages = async (conversationId: string) => {
    try {
      const { data, error } = await supabase
        .from('sms_messages')
        .select('*')
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: true });

      if (error) throw error;
      setMessages(data || []);
    } catch (err) {
      console.error('Failed to load messages:', err);
    }
  };

  const handleSelectConversation = (conversation: SMSConversation) => {
    setSelectedConversation(conversation);
    loadMessages(conversation.id);
  };

  const handleSendMessage = async (body: string, scheduleFor?: Date) => {
    if (!selectedConversation) return;

    try {
      // This will call the sms-send edge function
      const { data, error } = await supabase.functions.invoke('sms-send', {
        body: {
          conversation_id: selectedConversation.id,
          message: body,
          scheduled_for: scheduleFor?.toISOString(),
        },
      });

      if (error) throw error;

      // Reload messages
      loadMessages(selectedConversation.id);
      loadConversations();
    } catch (err) {
      console.error('Failed to send message:', err);
      throw err;
    }
  };

  const filteredConversations = conversations.filter(conv => {
    if (!searchQuery) return true;
    const search = searchQuery.toLowerCase();
    return (
      conv.lead?.name?.toLowerCase().includes(search) ||
      conv.phone_number.includes(search) ||
      conv.lead?.company?.toLowerCase().includes(search)
    );
  });

  return (
    <div className="flex h-full gap-4">
      {/* Left sidebar - Conversation list */}
      <div className="w-full md:w-80 lg:w-96 flex-shrink-0">
        <SMSConversationList
          conversations={filteredConversations}
          selectedConversationId={selectedConversation?.id}
          onSelectConversation={handleSelectConversation}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          loading={loading}
        />
      </div>

      {/* Main content - Message thread */}
      <div className="flex-1 flex flex-col min-w-0">
        {selectedConversation ? (
          <>
            <SMSMessageThread
              messages={messages}
              leadName={selectedConversation.lead?.name}
              phoneNumber={selectedConversation.phone_number}
            />
            <SMSComposeBox
              conversationId={selectedConversation.id}
              trustLevel={selectedConversation.trust_level}
              autonomyMode={selectedConversation.autonomy_mode}
              onSendMessage={handleSendMessage}
            />
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center text-muted-foreground">
            <div className="text-center">
              <i className="fa-solid fa-comment-sms text-6xl mb-4 opacity-50" />
              <p className="text-lg">Select a conversation to start messaging</p>
            </div>
          </div>
        )}
      </div>

      {/* Right sidebar - Lead card */}
      <div className="hidden xl:block w-72 flex-shrink-0">
        {selectedConversation && (
          <SMSLeadCard
            conversation={selectedConversation}
            onTrustLevelChange={(level) => {
              // Update trust level
              supabase
                .from('sms_conversations')
                .update({ trust_level: level })
                .eq('id', selectedConversation.id);
              loadConversations();
            }}
            onAutonomyModeChange={(mode) => {
              // Update autonomy mode
              supabase
                .from('sms_conversations')
                .update({ autonomy_mode: mode })
                .eq('id', selectedConversation.id);
              loadConversations();
            }}
          />
        )}
      </div>
    </div>
  );
}

export default SMSInbox;
