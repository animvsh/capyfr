/**
 * SMSComposeBox - Message composer with smart features
 * Features character counter, smart replies, and send/schedule buttons
 */

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { SmartReplySuggestions } from './SmartReplySuggestions';
import { cn } from '@/lib/utils';

interface SMSComposeBoxProps {
  conversationId: string;
  trustLevel: 'locked' | 'normal' | 'trusted' | 'vip';
  autonomyMode: 'manual' | 'assisted' | 'autonomous';
  onSendMessage: (message: string, scheduleFor?: Date) => void;
}

const MAX_CHARS = 280;

export function SMSComposeBox({
  conversationId,
  trustLevel,
  autonomyMode,
  onSendMessage,
}: SMSComposeBoxProps) {
  const [message, setMessage] = useState('');
  const [showSmartReplies, setShowSmartReplies] = useState(false);
  const [loading, setLoading] = useState(false);

  const charCount = message.length;
  const isOverLimit = charCount > MAX_CHARS;

  const handleSend = async () => {
    if (!message.trim() || isOverLimit || loading) return;

    setLoading(true);
    try {
      await onSendMessage(message.trim());
      setMessage('');
    } catch (err) {
      console.error('Failed to send:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleApplySmartReply = (reply: string) => {
    setMessage(reply);
    setShowSmartReplies(false);
  };

  const canSend =
    message.trim().length > 0 &&
    !isOverLimit &&
    !loading;

  return (
    <div className="border-t border-border bg-card p-4">
      {/* Smart replies */}
      {showSmartReplies && (
        <SmartReplySuggestions
          conversationId={conversationId}
          onApplyReply={handleApplySmartReply}
          onClose={() => setShowSmartReplies(false)}
        />
      )}

      {/* Quality warnings */}
      {isOverLimit && (
        <div className="mb-2 flex items-center gap-2 text-xs text-destructive">
          <i className="fa-solid fa-triangle-exclamation" />
          <span>Message exceeds {MAX_CHARS} character limit</span>
        </div>
      )}

      {message.length > 140 && !isOverLimit && (
        <div className="mb-2 flex items-center gap-2 text-xs text-yellow-600">
          <i className="fa-solid fa-lightbulb" />
          <span>Consider splitting into multiple messages for better engagement</span>
        </div>
      )}

      {/* Compose area */}
      <div className="flex items-end gap-3">
        <div className="flex-1">
          <Textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Type a message..."
            rows={2}
            maxLength={MAX_CHARS * 2} // Allow typing over limit, but warn
            className={cn(
              'resize-none',
              isOverLimit && 'border-destructive focus:border-destructive'
            )}
            disabled={loading}
          />

          {/* Bottom bar */}
          <div className="flex items-center justify-between mt-2 px-1">
            <div className="flex items-center gap-2">
              {/* Smart replies button */}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowSmartReplies(!showSmartReplies)}
                className="h-7 px-2 text-xs"
                disabled={loading}
              >
                <i className="fa-solid fa-wand-magic-sparkles mr-1.5" />
                Smart Replies
              </Button>

              {/* Schedule button */}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs"
                disabled={loading}
              >
                <i className="fa-solid fa-clock mr-1.5" />
                Schedule
              </Button>
            </div>

            {/* Character counter */}
            <div className={cn(
              'text-xs font-medium',
              isOverLimit ? 'text-destructive' :
              charCount > 200 ? 'text-yellow-600' :
              'text-muted-foreground'
            )}>
              {charCount}/{MAX_CHARS}
            </div>
          </div>
        </div>

        {/* Send button */}
        <Button
          onClick={handleSend}
          disabled={!canSend}
          size="icon"
          className={cn(
            'h-10 w-10 rounded-full flex-shrink-0',
            canSend && 'bg-primary hover:bg-primary/90'
          )}
        >
          {loading ? (
            <i className="fa-solid fa-circle-notch fa-spin" />
          ) : (
            <i className="fa-solid fa-paper-plane" />
          )}
        </Button>
      </div>

      {/* Trust/Autonomy indicators */}
      <div className="flex items-center justify-between mt-3 pt-3 border-t border-border/50">
        <div className="flex items-center gap-3 text-[10px] text-muted-foreground">
          <span className="flex items-center gap-1">
            <i className="fa-solid fa-shield" />
            Trust: <span className="font-medium capitalize">{trustLevel}</span>
          </span>
          <span className="flex items-center gap-1">
            <i className="fa-solid fa-robot" />
            Mode: <span className="font-medium capitalize">{autonomyMode}</span>
          </span>
        </div>

        {autonomyMode === 'autonomous' && trustLevel !== 'locked' && (
          <span className="text-[10px] text-emerald-600 flex items-center gap-1">
            <i className="fa-solid fa-bolt" />
            AI can respond automatically
          </span>
        )}
      </div>
    </div>
  );
}

export default SMSComposeBox;
