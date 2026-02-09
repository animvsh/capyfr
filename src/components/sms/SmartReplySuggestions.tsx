/**
 * SmartReplySuggestions - AI-generated draft replies
 * Displays 3 draft options with one-click apply
 */

import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';

interface SmartReplySuggestionsProps {
  conversationId: string;
  onApplyReply: (reply: string) => void;
  onClose: () => void;
}

interface DraftReply {
  id: string;
  draft_text: string;
  intent: string | null;
  score: number | null;
}

const intentBadges = {
  question: { label: 'Answer', color: 'bg-blue-500/10 text-blue-500 border-blue-500/20' },
  objection: { label: 'Handle', color: 'bg-orange-500/10 text-orange-500 border-orange-500/20' },
  interest: { label: 'Interested', color: 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20' },
  scheduling: { label: 'Schedule', color: 'bg-purple-500/10 text-purple-500 border-purple-500/20' },
  other: { label: 'Reply', color: 'bg-gray-500/10 text-gray-500 border-gray-500/20' },
};

export function SmartReplySuggestions({
  conversationId,
  onApplyReply,
  onClose,
}: SmartReplySuggestionsProps) {
  const [drafts, setDrafts] = useState<DraftReply[]>([]);
  const [loading, setLoading] = useState(true);
  const [regenerating, setRegenerating] = useState(false);

  useEffect(() => {
    loadDrafts();
  }, [conversationId]);

  const loadDrafts = async () => {
    setLoading(true);
    try {
      // Call edge function to generate drafts
      const { data, error } = await supabase.functions.invoke('sms-generate-drafts', {
        body: { conversation_id: conversationId },
      });

      if (error) throw error;

      setDrafts(data?.drafts || []);
    } catch (err) {
      console.error('Failed to load drafts:', err);
      // Set some fallback drafts
      setDrafts([
        { id: '1', draft_text: 'Thanks for reaching out! Let me check and get back to you.', intent: 'other', score: null },
        { id: '2', draft_text: 'Great question! I\'ll look into this and respond shortly.', intent: 'question', score: null },
        { id: '3', draft_text: 'Appreciate your interest. Would you like to schedule a call?', intent: 'scheduling', score: null },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleRegenerate = async () => {
    setRegenerating(true);
    await loadDrafts();
    setRegenerating(false);
  };

  return (
    <div className="mb-4">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <i className="fa-solid fa-wand-magic-sparkles text-purple-500" />
          <span className="text-sm font-medium">AI-Generated Replies</span>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={handleRegenerate}
            disabled={regenerating}
            className="h-7 px-2 text-xs"
          >
            <i className={cn(
              'fa-solid mr-1',
              regenerating ? 'fa-circle-notch fa-spin' : 'fa-rotate'
            )} />
            Regenerate
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={onClose}
            className="h-7 px-2 text-xs"
          >
            <i className="fa-solid fa-xmark" />
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-8 text-muted-foreground">
          <i className="fa-solid fa-circle-notch fa-spin mr-2" />
          <span className="text-sm">Generating replies...</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {drafts.map((draft, index) => (
            <Card
              key={draft.id}
              className="p-3 border-2 hover:border-primary/50 transition-colors cursor-pointer"
              onClick={() => onApplyReply(draft.draft_text)}
            >
              {/* Draft header */}
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] text-muted-foreground font-medium">
                  Option {index + 1}
                </span>
                {draft.intent && intentBadges[draft.intent as keyof typeof intentBadges] && (
                  <span
                    className={cn(
                      'text-[10px] px-2 py-0.5 rounded-full font-medium border',
                      intentBadges[draft.intent as keyof typeof intentBadges]?.color
                    )}
                  >
                    {intentBadges[draft.intent as keyof typeof intentBadges]?.label}
                  </span>
                )}
              </div>

              {/* Draft text */}
              <p className="text-sm text-foreground leading-relaxed line-clamp-4">
                {draft.draft_text}
              </p>

              {/* Click to apply hint */}
              <div className="mt-2 flex items-center gap-1 text-[10px] text-muted-foreground">
                <i className="fa-solid fa-arrow-pointer" />
                Click to apply
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export default SmartReplySuggestions;
