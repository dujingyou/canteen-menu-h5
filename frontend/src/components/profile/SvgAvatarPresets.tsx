import { SVG_AVATAR_PRESETS } from "../../constants/gamification";
import { IconCheck } from "../icons";
import { PresetAvatarSvg } from "./UserAvatar";

interface SvgAvatarPresetsProps {
  selectedId: string;
  disabled?: boolean;
  onSelect: (presetId: string) => void;
}

export function SvgAvatarPresets({
  selectedId,
  disabled = false,
  onSelect,
}: SvgAvatarPresetsProps) {
  return (
    <div className="grid grid-cols-4 gap-2" data-testid="svg-avatar-presets">
      {SVG_AVATAR_PRESETS.map((preset) => {
        const active = selectedId === preset.id;
        return (
          <button
            key={preset.id}
            type="button"
            disabled={disabled}
            data-testid={`avatar-preset-${preset.id}`}
            onClick={() => onSelect(preset.id)}
            className="relative flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-[8px] border transition-colors cursor-pointer disabled:opacity-50"
            style={{
              backgroundColor: active ? "var(--cf-brand-soft)" : "var(--cf-surface)",
              borderColor: active ? "var(--cf-brand)" : "var(--cf-border)",
            }}
          >
            {active && (
              <span
                className="absolute top-1 right-1 w-3.5 h-3.5 rounded-full flex items-center justify-center text-white"
                style={{ backgroundColor: "var(--cf-brand)" }}
              >
                <IconCheck size={9} />
              </span>
            )}
            <PresetAvatarSvg presetId={preset.id} size={32} />
            <span className="text-[10.5px] font-medium text-[var(--cf-ink-secondary)] truncate max-w-full">
              {preset.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
