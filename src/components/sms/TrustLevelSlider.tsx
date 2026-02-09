/**
 * TrustLevelSlider - Per-lead trust level control
 * Four levels: Locked, Normal, Trusted, VIP
 */

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type TrustLevel = 'locked' | 'normal' | 'trusted' | 'vip';

interface TrustLevelSliderProps {
  value: TrustLevel;
  onChange: (level: TrustLevel) => void;
}

const levels: {
  id: TrustLevel;
  label: string;
  icon: string;
  color: string;
  description: string;
}[] = [
  {
    id: 'locked',
    label: 'Locked',
    icon: 'fa-lock',
    color: 'bg-red-500',
    description: 'Manual only, no AI actions',
  },
  {
    id: 'normal',
    label: 'Normal',
    icon: 'fa-shield',
    color: 'bg-yellow-500',
    description: 'Assisted mode, requires approval',
  },
  {
    id: 'trusted',
    label: 'Trusted',
    icon: 'fa-shield-check',
    color: 'bg-emerald-500',
    description: 'Autonomous for simple replies',
  },
  {
    id: 'vip',
    label: 'VIP',
    icon: 'fa-crown',
    color: 'bg-purple-500',
    description: 'Full autonomous, can schedule',
  },
];

export function TrustLevelSlider({ value, onChange }: TrustLevelSliderProps) {
  const currentIndex = levels.findIndex((l) => l.id === value);

  return (
    <div className="space-y-3">
      {/* Level buttons */}
      <div className="grid grid-cols-4 gap-1">
        {levels.map((level, index) => (
          <button
            key={level.id}
            onClick={() => onChange(level.id)}
            className={cn(
              'flex flex-col items-center gap-1 p-2 rounded-lg transition-all',
              'hover:bg-muted/50',
              value === level.id
                ? 'bg-primary/10 ring-2 ring-primary/30'
                : 'bg-muted/30'
            )}
          >
            <div className={cn(
              'w-8 h-8 rounded-full flex items-center justify-center text-white text-xs',
              level.color
            )}>
              <i className={cn('fa-solid', level.icon)} />
            </div>
            <span className={cn(
              'text-[10px] font-medium',
              value === level.id ? 'text-foreground' : 'text-muted-foreground'
            )}>
              {level.label}
            </span>
          </button>
        ))}
      </div>

      {/* Description */}
      <div className="text-center">
        <p className="text-xs text-muted-foreground">
          {levels[currentIndex]?.description}
        </p>
      </div>

      {/* Progress bar */}
      <div className="h-1.5 bg-muted rounded-full overflow-hidden">
        <div
          className={cn(
            'h-full transition-all duration-300',
            levels[currentIndex]?.color
          )}
          style={{ width: `${((currentIndex + 1) / levels.length) * 100}%` }}
        />
      </div>
    </div>
  );
}

export default TrustLevelSlider;
