import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { apiClient } from "../../api/client";
import { AnimatedNumber } from "../ui/AnimatedNumber";

interface BroadcastGreeting {
  id: string;
  nickname: string;
  message: string;
  createdAt: string;
}

interface BroadcastData {
  active: boolean;
  isPreview: boolean;
  inScheduledWindow: boolean;
  channel: {
    id: string;
    title: string;
    subtitle: string;
    ctaLabel: string;
    startAt: string;
    endAt: string;
  } | null;
  presetGreetings?: string[];
  totalCheers: number;
  supporterCount: number;
  myCheers: number;
  greetings: BroadcastGreeting[];
}

interface BroadcastChannelBarProps {
  onToast: (message: string) => void;
}

const PRESET_GREETINGS = [
  "新年快乐",
  "身体健康",
  "工作顺利",
  "万事胜意",
  "吃嘛嘛香",
  "阖家幸福",
];

function formatWindow(startAt: string, endAt: string): string {
  const s = startAt.slice(5, 16).replace("-", "/").replace("T", " ");
  const e = endAt.slice(5, 16).replace("-", "/").replace("T", " ");
  return `${s} – ${e} 北京时间`;
}

export function BroadcastChannelBar({ onToast }: BroadcastChannelBarProps) {
  const [data, setData] = useState<BroadcastData | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [cheering, setCheering] = useState(false);
  const [pulse, setPulse] = useState(false);
  const [anonymous, setAnonymous] = useState(false);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    void apiClient
      .getBroadcast()
      .then((res) => setData(res))
      .catch(() => {});
  }, []);

  if (!data?.active || !data.channel || dismissed) {
    return null;
  }

  const ch = data.channel;

  const handleCheer = async () => {
    if (cheering) return;
    setCheering(true);
    try {
      const res = await apiClient.cheerBroadcast(ch.id);
      setData((prev) =>
        prev
          ? {
              ...prev,
              totalCheers: res.totalCheers,
              supporterCount: res.supporterCount,
              myCheers: res.myCheers,
            }
          : prev
      );
      setPulse(true);
      window.setTimeout(() => setPulse(false), 750);
      onToast(`${ch.title}！已接龙第 ${res.totalCheers} 次`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : "操作失败，请稍后重试");
    } finally {
      setCheering(false);
    }
  };

  const handleSendGreeting = async (presetText: string) => {
    if (sending) return;
    setSending(true);
    try {
      const res = await apiClient.postBroadcastGreeting(
        ch.id,
        presetText,
        anonymous
      );
      setData((prev) =>
        prev
          ? {
              ...prev,
              greetings: [res.greeting, ...prev.greetings].slice(0, 30),
            }
          : prev
      );
      onToast(`已送出「${presetText}」`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : "发送失败");
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      {/* Slim institutional announcement bar right below view tabs (after 8521 unlock) */}
      <div
        data-testid="broadcast-channel-bar"
        className="h-[28px] px-3 flex items-center justify-between gap-2 text-[11px] border-b"
        style={{
          backgroundColor: "var(--cf-gold-soft)",
          borderColor: "#EEDDBB",
          color: "var(--cf-gold)",
        }}
      >
        <button
          type="button"
          data-testid="broadcast-open-btn"
          onClick={() => setModalOpen(true)}
          className="flex-1 min-w-0 flex items-center gap-1.5 text-left cursor-pointer"
        >
          <svg
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="shrink-0"
            aria-hidden="true"
          >
            <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
            <path d="M13.73 21a2 2 0 0 1-3.46 0" />
          </svg>
          <span className="font-bold truncate">{ch.title}</span>
          {data.isPreview && (
            <span className="px-1 py-[1px] rounded text-[9.5px] font-medium border border-[#E2C894] bg-white/70 shrink-0">
              定时预览
            </span>
          )}
          <span className="tabular-nums opacity-85 truncate">
            · {data.totalCheers} 次接龙
          </span>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="font-semibold underline cursor-pointer"
          >
            去祝福
          </button>
          <button
            type="button"
            aria-label="收起公告"
            onClick={() => setDismissed(true)}
            className="w-4 h-4 flex items-center justify-center opacity-70 hover:opacity-100 cursor-pointer"
          >
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
      </div>

      {/* Greeting Relay Modal rendered outside sticky header stacking context */}
      {modalOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={ch.title}
            data-testid="broadcast-modal"
            className="cf-glass-scrim fixed inset-0 z-[90] flex items-end sm:items-center justify-center p-0 sm:p-4 overscroll-contain"
            onClick={() => setModalOpen(false)}
          >
            <div
              className="cf-sheet-up cf-glass-sheet w-full max-w-[408px] rounded-t-[22px] sm:rounded-[20px] overflow-hidden max-h-[82vh] flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div
                className="px-4 py-3.5 border-b border-[var(--cf-border)] flex items-start justify-between gap-2 shrink-0"
                style={{ backgroundColor: "var(--cf-gold-soft)" }}
              >
                <div>
                  <div className="flex items-center gap-2">
                    <h2
                      className="text-[15px] font-bold"
                      style={{ color: "var(--cf-ink)" }}
                    >
                      {ch.title} · 互动接龙频道
                    </h2>
                    {data.isPreview && (
                      <span
                        className="px-1.5 py-0.5 rounded text-[10px] font-semibold border border-[#E2C894] bg-white"
                        style={{ color: "var(--cf-gold)" }}
                      >
                        提前预览
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[var(--cf-ink-muted)] mt-0.5">
                    {ch.subtitle}
                  </p>
                  <p className="text-[10.5px] tabular-nums mt-1" style={{ color: "var(--cf-gold)" }}>
                    定时开放：{formatWindow(ch.startAt, ch.endAt)}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="关闭"
                  data-testid="broadcast-close-btn"
                  onClick={() => setModalOpen(false)}
                  className="w-8 h-8 rounded-[8px] flex items-center justify-center text-[var(--cf-ink-muted)] hover:bg-white/70 cursor-pointer shrink-0"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              </div>

              {/* Body */}
              <div
                className="p-4 space-y-3.5 overflow-y-auto overscroll-contain flex-1"
                style={{ WebkitOverflowScrolling: "touch" }}
              >
                {/* Cheer Counter Card */}
                <div
                  className={`p-3.5 rounded-[10px] border flex items-center justify-between gap-3 transition-all ${
                    pulse ? "ring-2 ring-[#C8922D]" : ""
                  }`}
                  style={{
                    borderColor: "#EEDDBB",
                    backgroundColor: "#FFFDF9",
                  }}
                >
                  <div>
                    <div
                      className="text-[22px] font-bold tabular-nums leading-none"
                      style={{ color: "var(--cf-gold)" }}
                      data-testid="broadcast-total-cheers"
                    >
                      <AnimatedNumber value={data.totalCheers} durationMs={460} />
                    </div>
                    <div className="text-[11px] text-[var(--cf-ink-muted)] mt-1 tabular-nums">
                      次祝福 · {data.supporterCount} 位同事参与
                      {data.myCheers > 0 && ` · 我已 +${data.myCheers}`}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={cheering}
                    data-testid="broadcast-cheer-btn"
                    onClick={() => void handleCheer()}
                    className="h-[36px] px-4 rounded-[8px] text-[12.5px] font-semibold text-white shrink-0 cursor-pointer active:scale-[0.97] transition disabled:opacity-60"
                    style={{ backgroundColor: "var(--cf-gold)" }}
                  >
                    {ch.ctaLabel}
                  </button>
                </div>

                {/* Safe one-tap preset blessing chips (zero free-text risk) */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-[var(--cf-ink-muted)]">
                    <span className="font-semibold text-[var(--cf-ink-secondary)]">
                      点击快捷送出祝福
                    </span>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={anonymous}
                        onChange={(e) => setAnonymous(e.target.checked)}
                        className="accent-[var(--cf-brand)]"
                      />
                      <span>匿名</span>
                    </label>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(data.presetGreetings && data.presetGreetings.length > 0
                      ? data.presetGreetings
                      : PRESET_GREETINGS
                    ).map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        disabled={sending}
                        data-testid={`broadcast-preset-${preset}`}
                        onClick={() => void handleSendGreeting(preset)}
                        className="h-[32px] rounded-[7px] border text-[12px] font-medium cursor-pointer transition-colors hover:bg-[var(--cf-gold-soft)] active:scale-[0.97] disabled:opacity-50"
                        style={{
                          borderColor: "#EEDDBB",
                          backgroundColor: "var(--cf-surface)",
                          color: "var(--cf-ink)",
                        }}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Blessing Relay Wall */}
                <div className="space-y-1.5">
                  <div className="text-[11.5px] font-semibold text-[var(--cf-ink-secondary)]">
                    同事祝福接龙（最新 {data.greetings.length} 条）
                  </div>
                  {data.greetings.length === 0 ? (
                    <div className="py-5 text-center text-[11.5px] text-[var(--cf-ink-muted)] rounded-[8px] border border-dashed border-[var(--cf-border)] bg-[var(--cf-surface-subtle)]">
                      还没有人留言，来送出第一句新年祝福吧
                    </div>
                  ) : (
                    <div className="divide-y divide-[var(--cf-border)] rounded-[8px] border border-[var(--cf-border)] overflow-hidden">
                      {data.greetings.map((g) => (
                        <div key={g.id} className="px-3 py-2 text-[12px] flex items-start justify-between gap-2 bg-[var(--cf-surface)]">
                          <div className="min-w-0">
                            <span className="font-semibold text-[var(--cf-ink)] mr-1.5">
                              {g.nickname}：
                            </span>
                            <span className="text-[var(--cf-ink-secondary)]">
                              {g.message}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
