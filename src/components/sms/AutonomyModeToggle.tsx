/**
 * AutonomyModeToggle - Per-conversation autonomy mode
 * Three modes: Manual, Assisted, Autonomous
 */

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type AutonomyMode = 'manual' | 'assisted' | 'autonomous';

interface AutonomyModeToggleProps {
  value: AutonomyMode;
  onChange: (mode: AutonomyMode) => void;
}

const modes: {
  id: AutonomyMode;
  label: string;
  icon: string;
  description: string;
}[] = [
  {
    id: 'manual',
    label: 'Manual',
    icon: 'fa-hand',
    description: 'I approve everything before sending',
  },
  {
    id: 'assisted',
    label: 'Assisted',
    icon: 'fa-wand-magic-sparkles',
    description: 'AI suggests, I approve/edit',
  },
  {
    id: 'autonomous',
    label: 'Autonomous',
    icon: 'fa-robot',
    description: 'AI handles within trust level',
  },
];

export function AutonomyModeToggle({ value, onChange }: AutonomyModeToggleProps) {
  return (
    <div className="space-y-2">
      {modes.map((mode) => (
        <button
          key={mode.id}
          onClick={() => onChange(mode.id)}
          className={cn(
            'w-full flex items-start gap-3 p-3 rounded-lg border-2 transition-all text-left',
            value === mode.id
              ? 'border-primary bg-primary/5'
              : 'border-border bg-card hover:border-primary/30'
          )}
        >
          <div className={cn(
            'w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0',
            value === mode.id
              ? 'bg-primary text-primary-foreground'
              : 'bg-muted text-muted-foreground'
          )}>
            <i className={cn('fa-solid', mode.icon)} />
          </div>
          <div className="flex-1 min-w-0">
            <div className={cn(
              'font-medium text-sm',
              value === mode.id ? 'text-foreground' : 'text-muted-foreground'
            )}>
              {mode.label}
            </div>
            <div className="text-xs text-muted-foreground mt-0.5">
              {mode.description}
            </div>
          </div>
          {value === mode.id && (
            <i className="fa-solid fa-check text-primary flex-shrink-0 mt-1" />
          )}
        </button>
      ))}
    </div>
  );
}

export default AutonomyModeToggle;
