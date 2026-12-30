import { useEffect, useRef, useState } from "react";
import { apiClient, trackEvent } from "../../api/client";

interface InlineSupportBarProps {
  onOpenTipQr: () => void;
}

export function InlineSupportBar({ onOpenTipQr }: InlineSupportBarProps) {
  const [cheering, setCheering] = useState(false);
  const [popMsg, setPopMsg] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current != null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const showPop = (msg: string) => {
    setPopMsg(msg);
    if (timerRef.current != null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setPopMsg(null);
    }, 2000);
  };

  const handleCheer = async () => {
    if (cheering) return;
    setCheering(true);
    try {
      const res = await apiClient.cheerCoffee();
      trackEvent("coffee_cheer", { total: res.totalCheers });
      showPop("心意已收到+1");
    } catch {
      showPop("稍后再试");
    } finally {
      setCheering(false);
    }
  };

  return (
    <div className="relative pt-1" data-testid="inline-support-bar">
      {popMsg && (
        <div
          role="status"
          aria-live="polite"
          data-testid="inline-cheer-pop"
          className="cf-pop-in absolute left-1/2 -translate-x-1/2 -top-6 z-10 px-3 py-1 rounded-full text-[11px] font-semibold text-white whitespace-nowrap shadow-md pointer-events-none"
          style={{ backgroundColor: "var(--cf-ink)" }}
        >
          {popMsg}
        </div>
      )}

      <div className="cf-card px-3 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-7 h-7 rounded-full flex items-center justify-center shrink-0"
            style={{
              backgroundColor: "var(--cf-gold-soft)",
              color: "var(--cf-gold)",
            }}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M17 8h1a4 4 0 1 1 0 8h-1" />
              <path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z" />
              <path d="M6 2v3M10 2v3M14 2v3" />
            </svg>
          </span>
          <span className="text-[11.5px] font-semibold text-[var(--cf-ink)] truncate">
            觉得好用，请我喝咖啡支持运营！
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={cheering}
            data-testid="inline-coffee-plus-one"
            onClick={() => void handleCheer()}
            className="h-[28px] px-2.5 rounded-full text-[11px] font-semibold text-white cursor-pointer disabled:opacity-60 tabular-nums"
            style={{ backgroundColor: "var(--cf-brand)" }}
          >
            +1
          </button>
          <button
            type="button"
            data-testid="inline-tip-qr-btn"
            onClick={() => {
              trackEvent("tip_qr_open", { source: "daily_bottom" });
              onOpenTipQr();
            }}
            className="h-[28px] px-2.5 rounded-full text-[11px] font-semibold border cursor-pointer"
            style={{
              backgroundColor: "var(--cf-gold-soft)",
              borderColor: "var(--cf-gold-border)",
              color: "var(--cf-gold)",
            }}
          >
            赞赏
          </button>
        </div>
      </div>
    </div>
  );
}
