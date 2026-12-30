import { useState } from "react";
import { BADGE_COLOR_SWATCHES } from "../../constants/gamification";
import { parseBadgeAvatarValue, serializeBadgeAvatarValue } from "../../utils/avatar";
import { IconCheck } from "../icons";

interface InitialsBadgeBuilderProps {
  currentValue: string;
  nickname: string;
  saving?: boolean;
  onSave: (serializedValue: string) => void;
}

export function InitialsBadgeBuilder({
  currentValue,
  nickname,
  saving = false,
  onSave,
}: InitialsBadgeBuilderProps) {
  const initialConfig = parseBadgeAvatarValue(currentValue, nickname);
  const [initials, setInitials] = useState(initialConfig.initials);
  const [selectedBg, setSelectedBg] = useState(initialConfig.bg);
  const [selectedFg, setSelectedFg] = useState(initialConfig.fg);

  const handleInitialsChange = (val: string) => {
    const cleaned = val.replace(/\p{Extended_Pictographic}/gu, "").slice(0, 2);
    setInitials(cleaned);
  };

  const handleSave = () => {
    const value = serializeBadgeAvatarValue({
      initials: initials.trim() || nickname.slice(0, 1) || "食",
      bg: selectedBg,
      fg: selectedFg,
    });
    onSave(value);
  };

  return (
    <div className="space-y-3" data-testid="initials-badge-builder">
      <div className="flex items-center gap-3">
        <div
          className="w-12 h-12 rounded-[10px] border border-[var(--cf-border)] flex items-center justify-center font-bold text-[18px] shrink-0 select-none"
          style={{ backgroundColor: selectedBg, color: selectedFg }}
        >
          {initials.trim() || nickname.slice(0, 1) || "食"}
        </div>
        <div className="flex-1 min-w-0">
          <label
            htmlFor="badge-initials-field"
            className="block text-[11px] font-medium text-[var(--cf-ink-muted)] mb-1"
          >
            徽章文字（1–2 个汉字或字母）
          </label>
          <input
            id="badge-initials-field"
            type="text"
            maxLength={2}
            value={initials}
            data-testid="badge-initials-input"
            onChange={(e) => handleInitialsChange(e.target.value)}
            placeholder="例如：林"
            className="w-full h-[34px] px-2.5 rounded-[7px] border border-[var(--cf-border)] bg-[var(--cf-surface-subtle)] text-[13px] font-semibold text-[var(--cf-ink)] outline-none focus:border-[var(--cf-brand)]"
          />
        </div>
      </div>

      <div>
        <div className="text-[11px] font-medium text-[var(--cf-ink-muted)] mb-1.5">
          机构配色色板
        </div>
        <div className="grid grid-cols-4 gap-2">
          {BADGE_COLOR_SWATCHES.map((swatch) => {
            const active =
              selectedBg.toUpperCase() === swatch.bg.toUpperCase() &&
              selectedFg.toUpperCase() === swatch.fg.toUpperCase();
            return (
              <button
                key={swatch.id}
                type="button"
                data-testid={`badge-color-${swatch.bg.replace("#", "")}`}
                onClick={() => {
                  setSelectedBg(swatch.bg);
                  setSelectedFg(swatch.fg);
                }}
                className="flex items-center gap-1.5 px-2 py-1.5 rounded-[7px] border text-[11px] font-medium cursor-pointer transition-colors"
                style={{
                  borderColor: active ? "var(--cf-brand)" : "var(--cf-border)",
                  backgroundColor: active
                    ? "var(--cf-brand-soft)"
                    : "var(--cf-surface)",
                }}
              >
                <span
                  className="w-4 h-4 rounded-full border border-black/10 flex items-center justify-center shrink-0"
                  style={{ backgroundColor: swatch.bg, color: swatch.fg }}
                >
                  {active && <IconCheck size={10} />}
                </span>
                <span className="truncate text-[var(--cf-ink-secondary)]">
                  {swatch.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <button
        type="button"
        disabled={saving}
        data-testid="badge-save-btn"
        onClick={handleSave}
        className="w-full h-[36px] rounded-[8px] text-[12.5px] font-semibold text-white cursor-pointer transition-opacity disabled:opacity-50"
        style={{ backgroundColor: "var(--cf-brand)" }}
      >
        {saving ? "保存中…" : "应用姓名徽章"}
      </button>
    </div>
  );
}
