/**
 * SMSLeadCard - Lead info sidebar
 * Shows contact info, trust slider, and conversation history
 */

import { Card } from '@/components/ui/card';
import { TrustLevelSlider } from './TrustLevelSlider';
import { AutonomyModeToggle } from './AutonomyModeToggle';
import { Badge } from '@/components/ui/badge';
import type { SMSConversation } from './SMSInbox';

interface SMSLeadCardProps {
  conversation: SMSConversation;
  onTrustLevelChange: (level: 'locked' | 'normal' | 'trusted' | 'vip') => void;
  onAutonomyModeChange: (mode: 'manual' | 'assisted' | 'autonomous') => void;
}

export function SMSLeadCard({
  conversation,
  onTrustLevelChange,
  onAutonomyModeChange,
}: SMSLeadCardProps) {
  const lead = conversation.lead;

  return (
    <div className="space-y-4">
      {/* Lead info card */}
      <Card className="p-4 border-2">
        <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
          Contact Info
        </h3>

        {/* Avatar */}
        <div className="flex flex-col items-center mb-4">
          {lead?.avatar_url ? (
            <img
              src={lead.avatar_url}
              alt={lead.name}
              className="w-16 h-16 rounded-full object-cover mb-2"
            />
          ) : (
            <div className="w-16 h-16 rounded-full bg-gradient-to-br from-indigo-400 to-purple-400 flex items-center justify-center text-white text-2xl font-bold mb-2">
              {lead?.name?.charAt(0) || conversation.phone_number.charAt(0)}
            </div>
          )}
          <div className="font-semibold text-center">{lead?.name || 'Unknown'}</div>
          {lead?.company && (
            <div className="text-xs text-muted-foreground text-center">{lead.company}</div>
          )}
        </div>

        {/* Contact details */}
        <div className="space-y-2 text-sm">
          <div className="flex items-center gap-2">
            <i className="fa-solid fa-phone text-muted-foreground w-4" />
            <a
              href={`tel:${conversation.phone_number}`}
              className="text-primary hover:underline truncate"
            >
              {conversation.phone_number}
            </a>
          </div>
          {lead?.email && (
            <div className="flex items-center gap-2">
              <i className="fa-solid fa-envelope text-muted-foreground w-4" />
              <a
                href={`mailto:${lead.email}`}
                className="text-primary hover:underline truncate"
              >
                {lead.email}
              </a>
            </div>
          )}
          {lead?.company && (
            <div className="flex items-center gap-2">
              <i className="fa-solid fa-building text-muted-foreground w-4" />
              <span className="truncate">{lead.company}</span>
            </div>
          )}
        </div>

        {/* Campaign tag */}
        {conversation.campaign && (
          <div className="mt-3 pt-3 border-t border-border">
            <Badge variant="outline" className="text-xs">
              <i className="fa-solid fa-rocket mr-1" />
              {conversation.campaign.name}
            </Badge>
          </div>
        )}
      </Card>

      {/* Trust level */}
      <Card className="p-4 border-2">
        <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
          Trust Level
        </h3>
        <TrustLevelSlider
          value={conversation.trust_level}
          onChange={onTrustLevelChange}
        />
        <p className="text-[10px] text-muted-foreground mt-2">
          Higher trust = more AI autonomy
        </p>
      </Card>

      {/* Autonomy mode */}
      <Card className="p-4 border-2">
        <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
          Autonomy Mode
        </h3>
        <AutonomyModeToggle
          value={conversation.autonomy_mode}
          onChange={onAutonomyModeChange}
        />
        <p className="text-[10px] text-muted-foreground mt-2">
          Controls how AI handles this conversation
        </p>
      </Card>

      {/* Recommended moves */}
      <Card className="p-4 border-2">
        <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
          Suggested Actions
        </h3>
        <div className="space-y-2">
          {conversation.trust_level !== 'locked' && (
            <button className="w-full text-left p-2 rounded-lg bg-muted/50 hover:bg-muted transition-colors text-sm">
              <i className="fa-solid fa-calendar-plus mr-2 text-primary" />
              Ask for meeting
            </button>
          )}
          <button className="w-full text-left p-2 rounded-lg bg-muted/50 hover:bg-muted transition-colors text-sm">
            <i className="fa-solid fa-file-lines mr-2 text-primary" />
            Send case study
          </button>
          <button className="w-full text-left p-2 rounded-lg bg-muted/50 hover:bg-muted transition-colors text-sm">
            <i className="fa-solid fa-circle-info mr-2 text-primary" />
            Request more info
          </button>
        </div>
      </Card>
    </div>
  );
}

export default SMSLeadCard;
