import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { formatHours } from '../format';

export const PRESET_HOURS = [1, 2, 3, 4];

type Props = { hours: number; onChange: (hours: number) => void };

/**
 * Parking time, always in view: it changes every price, so it sits beside Filters rather than in the
 * sheet. Longer or half-hour stays are set in the sheet; then no preset is selected.
 *
 * Built on shadcn/ui's ToggleGroup as a trial (docs/decisions/005-try-shadcn.md).
 */
export function DurationPicker({ hours, onChange }: Props) {
  return (
    <ToggleGroup
      aria-label="Parking time"
      variant="outline"
      spacing={1}
      value={PRESET_HOURS.includes(hours) ? [String(hours)] : []}
      // Tapping the selected preset would clear it; parking time always has a value, so ignore that.
      onValueChange={(value) => {
        const next = Number(value[0]);
        if (next) onChange(next);
      }}
    >
      {PRESET_HOURS.map((preset) => (
        <ToggleGroupItem
          key={preset}
          value={String(preset)}
          className="min-h-(--touch) min-w-(--touch) rounded-md px-2 font-semibold aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground hover:aria-pressed:bg-primary focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary focus-visible:ring-0"
        >
          {formatHours(preset)}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
