/**
 * useSMS - SMS state management hook
 * Provides functions for SMS operations and real-time subscriptions
 */

import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/lib/supabase';

export interface SMSConversation {
  id: string;
  user_id: string;
  lead_id: string | null;
  phone_number: string;
  twilio_number: string;
  status: 'active' | 'archived' | 'blocked';
  trust_level: 'locked' | 'normal' | 'trusted' | 'vip';
  autonomy_mode: 'manual' | 'assisted' | 'autonomous';
  capy_enabled: boolean;
  last_message_at: string | null;
  last_inbound_at: string | null;
  lead?: {
    name: string;
    company: string | null;
    title: string | null;
  };
  _count?: {
    messages: number;
    unread: number;
  };
}

export interface SMSMessage {
  id: string;
  conversation_id: string;
  direction: 'inbound' | 'outbound';
  status: 'pending' | 'sent' | 'delivered' | 'failed' | 'undelivered';
  body: string;
  intent?: string;
  created_at: string;
  sent_at?: string;
  delivered_at?: string;
}

export interface SMSDraft {
  id: string;
  message_id: string;
  draft_text: string;
  intent?: string;
  score?: number;
  selected: boolean;
}

interface UseSMSOptions {
  conversationId?: string;
  enabled?: boolean;
}

interface SendMessageOptions {
  conversationId?: string;
  phoneNumber?: string;
  leadId?: string;
  message: string;
}

export function useSMS(options: UseSMSOptions = {}) {
  const { conversationId, enabled = true } = options;

  const [conversations, setConversations] = useState<SMSConversation[]>([]);
  const [messages, setMessages] = useState<SMSMessage[]>([]);
  const [drafts, setDrafts] = useState<SMSDraft[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isCapyResponding, setIsCapyResponding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Fetch conversations
  const fetchConversations = useCallback(async () => {
    if (!enabled) return;

    setIsLoading(true);
    setError(null);

    try {
      const { data, error: err } = await supabase
        .from('sms_conversations')
        .select(`
          *,
          lead:leads(name, company, title),
          _count: sms_messages(count)
        `)
        .eq('status', 'active')
        .order('last_message_at', { ascending: false, nullsFirst: false });

      if (err) throw err;

      // Add unread count
      const conversationsWithUnread = await Promise.all(
        (data || []).map(async (conv: any) => {
          const { count } = await supabase
            .from('sms_messages')
            .select('*', { count: 'exact', head: true })
            .eq('conversation_id', conv.id)
            .eq('direction', 'inbound');

          return {
            ...conv,
            _count: {
              messages: conv._count?.messages || 0,
              unread: count || 0,
            },
          };
        })
      );

      setConversations(conversationsWithUnread);
    } catch (err: any) {
      console.error('Error fetching conversations:', err);
      setError(err.message);
    } finally {
      setIsLoading(false);
    }
  }, [enabled]);

  // Fetch messages for a conversation
  const fetchMessages = useCallback(async (convId: string) => {
    if (!enabled || !convId) return;

    setIsLoading(true);
    setError(null);

    try {
      const { data, error: err } = await supabase
        .from('sms_messages')
        .select('*')
        .eq('conversation_id', convId)
        .order('created_at', { ascending: true });

      if (err) throw err;
      setMessages(data || []);
    } catch (err: any) {
      console.error('Error fetching messages:', err);
      setError(err.message);
    } finally {
      setIsLoading(false);
    }
  }, [enabled]);

  // Fetch drafts for a message
  const fetchDrafts = useCallback(async (messageId: string) => {
    if (!enabled || !messageId) return;

    try {
      const { data, error: err } = await supabase
        .from('sms_drafts')
        .select('*')
        .eq('message_id', messageId)
        .order('score', { ascending: false });

      if (err) throw err;
      setDrafts(data || []);
    } catch (err: any) {
      console.error('Error fetching drafts:', err);
    }
  }, [enabled]);

  // Generate AI drafts for a message
  const generateDrafts = useCallback(async (messageId: string) => {
    try {
      const { data: message } = await supabase
        .from('sms_messages')
        .select('conversation_id')
        .eq('id', messageId)
        .single();

      if (!message) return;

      const { error: err } = await supabase.functions.invoke('sms-generate-drafts', {
        body: {
          conversation_id: message.conversation_id,
          inbound_message_id: messageId,
        },
      });

      if (err) throw err;

      // Fetch updated drafts after a short delay
      setTimeout(() => fetchDrafts(messageId), 2000);
    } catch (err: any) {
      console.error('Error generating drafts:', err);
      setError(err.message);
    }
  }, [fetchDrafts]);

  // Send SMS message
  const sendMessage = useCallback(async (options: SendMessageOptions) => {
    setIsSending(true);
    setError(null);

    try {
      const { conversationId: convId, phoneNumber, leadId, message } = options;

      const { data, error: err } = await supabase.functions.invoke('sms-send', {
        body: {
          conversation_id: convId,
          phone_number: phoneNumber,
          lead_id: leadId,
          message,
        },
      });

      if (err) throw err;

      // Refresh messages if we have a conversation
      if (data?.conversation_id || convId) {
        const targetConvId = data?.conversation_id || convId;
        await fetchMessages(targetConvId);
        await fetchConversations();
      }

      return data;
    } catch (err: any) {
      console.error('Error sending message:', err);
      setError(err.message);
      throw err;
    } finally {
      setIsSending(false);
    }
  }, [fetchConversations, fetchMessages]);

  // Toggle Capy enabled state
  const toggleCapyEnabled = useCallback(async (convId: string, enabledState: boolean) => {
    setError(null);

    try {
      const { error: err } = await supabase
        .from('sms_conversations')
        .update({ capy_enabled: enabledState })
        .eq('id', convId);

      if (err) throw err;

      // Update local state
      setConversations(prev =>
        prev.map(conv =>
          conv.id === convId ? { ...conv, capy_enabled: enabledState } : conv
        )
      );
    } catch (err: any) {
      console.error('Error toggling Capy:', err);
      setError(err.message);
      throw err;
    }
  }, []);

  // Update trust level
  const updateTrustLevel = useCallback(async (convId: string, trustLevel: SMSConversation['trust_level']) => {
    setError(null);

    try {
      const { error: err } = await supabase
        .from('sms_conversations')
        .update({ trust_level: trustLevel })
        .eq('id', convId);

      if (err) throw err;

      // Update local state
      setConversations(prev =>
        prev.map(conv =>
          conv.id === convId ? { ...conv, trust_level } : conv
        )
      );
    } catch (err: any) {
      console.error('Error updating trust level:', err);
      setError(err.message);
      throw err;
    }
  }, []);

  // Update autonomy mode
  const updateAutonomyMode = useCallback(async (convId: string, autonomyMode: SMSConversation['autonomy_mode']) => {
    setError(null);

    try {
      const { error: err } = await supabase
        .from('sms_conversations')
        .update({ autonomy_mode: autonomyMode })
        .eq('id', convId);

      if (err) throw err;

      // Update local state
      setConversations(prev =>
        prev.map(conv =>
          conv.id === convId ? { ...conv, autonomy_mode } : conv
        )
      );
    } catch (err: any) {
      console.error('Error updating autonomy mode:', err);
      setError(err.message);
      throw err;
    }
  }, []);

  // Subscribe to new messages for a conversation
  useEffect(() => {
    if (!enabled || !conversationId) return;

    const channel = supabase
      .channel(`sms_messages:${conversationId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'sms_messages',
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            setMessages(prev => [...prev, payload.new as SMSMessage]);
            // Check if this is an inbound message (might trigger autonomous response)
            if (payload.new.direction === 'inbound') {
              setIsCapyResponding(true);
              // Capy activity indicator will be handled by the component
            }
          } else if (payload.eventType === 'UPDATE') {
            setMessages(prev =>
              prev.map(msg => (msg.id === payload.new.id ? payload.new as SMSMessage : msg))
            );
            // Check if message was delivered
            if (payload.new.status === 'delivered' && payload.new.direction === 'outbound') {
              setIsCapyResponding(false);
            }
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [enabled, conversationId]);

  // Subscribe to conversation changes
  useEffect(() => {
    if (!enabled) return;

    const channel = supabase
      .channel('sms_conversations')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'sms_conversations',
        },
        () => {
          // Refresh conversations when any change occurs
          fetchConversations();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [enabled, fetchConversations]);

  // Initial load
  useEffect(() => {
    if (enabled) {
      fetchConversations();
    }
  }, [enabled, fetchConversations]);

  // Load messages when conversation changes
  useEffect(() => {
    if (enabled && conversationId) {
      fetchMessages(conversationId);
    } else {
      setMessages([]);
    }
  }, [enabled, conversationId, fetchMessages]);

  return {
    // State
    conversations,
    messages,
    drafts,
    isLoading,
    isSending,
    isCapyResponding,
    error,

    // Actions
    fetchConversations,
    fetchMessages,
    fetchDrafts,
    generateDrafts,
    sendMessage,
    toggleCapyEnabled,
    updateTrustLevel,
    updateAutonomyMode,
    setIsCapyResponding,
  };
}

export default useSMS;
