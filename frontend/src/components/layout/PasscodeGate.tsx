import { useCallback, useEffect, useState } from "react";
import { apiClient, ApiClientError } from "../../api/client";

const GATE_STORAGE_KEY = "canteen_gate_unlocked_v1";

export function isGateUnlockedLocally(): boolean {
  try {
    return window.localStorage.getItem(GATE_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

interface PasscodeGateProps {
  onUnlocked: () => void;
}

const HINT_MESSAGES = [
  "提示：抬头看看工位上的固定电话号码",
  "内部小暗号：公司固话开头的那 4 个数字",
  "只在咱们自己人之间流通，输入一次自动记住",
];

export function PasscodeGate({ onUnlocked }: PasscodeGateProps) {
  const [digits, setDigits] = useState<string>("");
  const [checking, setChecking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [shaking, setShaking] = useState(false);
  const [hintIndex, setHintIndex] = useState(0);
  const [unlockedAnim, setUnlockedAnim] = useState(false);

  const submitCode = useCallback(
    async (code: string) => {
      setChecking(true);
      setErrorMsg(null);
      try {
        const res = await apiClient.verifyGateCode(code);
        if (res.ok) {
          try {
            window.localStorage.setItem(GATE_STORAGE_KEY, "1");
          } catch {
            // ignore storage errors
          }
          setUnlockedAnim(true);
          window.setTimeout(() => {
            onUnlocked();
          }, 260);
        }
      } catch (err) {
        const msg =
          err instanceof ApiClientError && err.status === 403
            ? err.message
            : "验证失败，请稍后重试";
        setErrorMsg(msg);
        setShaking(true);
        setHintIndex((i) => (i + 1) % HINT_MESSAGES.length);
        window.setTimeout(() => {
          setShaking(false);
          setDigits("");
        }, 420);
      } finally {
        setChecking(false);
      }
    },
    [onUnlocked]
  );

  const pushDigit = useCallback(
    (d: string) => {
      if (checking || unlockedAnim) return;
      setErrorMsg(null);
      setDigits((prev) => {
        if (prev.length >= 4) return prev;
        const next = prev + d;
        if (next.length === 4) {
          void submitCode(next);
        }
        return next;
      });
    },
    [checking, unlockedAnim, submitCode]
  );

  const popDigit = useCallback(() => {
    if (checking || unlockedAnim) return;
    setErrorMsg(null);
    setDigits((prev) => prev.slice(0, -1));
  }, [checking, unlockedAnim]);

  const clearDigits = useCallback(() => {
    if (checking || unlockedAnim) return;
    setErrorMsg(null);
    setDigits("");
  }, [checking, unlockedAnim]);

  // Support physical keyboard input on desktop too
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key >= "0" && e.key <= "9") {
        pushDigit(e.key);
      } else if (e.key === "Backspace") {
        popDigit();
      } else if (e.key === "Escape") {
        clearDigits();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pushDigit, popDigit, clearDigits]);

  return (
    <div
      data-testid="passcode-gate"
      className="min-h-dvh flex items-center justify-center p-4"
    >
      <div
        className={`w-full max-w-[348px] cf-card cf-pop-in p-6 transition-all duration-300 ${
          unlockedAnim ? "opacity-0 scale-95 blur-[3px]" : "opacity-100 scale-100"
        }`}
      >
        {/* Minimal telephone emblem */}
        <div className="flex flex-col items-center text-center">
          <div
            className="w-12 h-12 rounded-[12px] border border-[var(--cf-border)] flex items-center justify-center"
            style={{
              backgroundColor: "var(--cf-brand-soft)",
              color: "var(--cf-brand)",
            }}
          >
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
            </svg>
          </div>
          <h1 className="mt-3 text-[16px] font-bold text-[var(--cf-ink)]">
            食堂餐单 · 同事暗号
          </h1>
          <p className="mt-1 text-[12px] text-[var(--cf-ink-muted)] leading-relaxed">
            请输入咱们公司<strong>固话开头的前 4 位</strong>解锁查看
          </p>
        </div>

        {/* 4 digit slots */}
        <div
          className={`mt-5 grid grid-cols-4 gap-2.5 ${shaking ? "cf-shake" : ""}`}
          aria-label="4 位暗号输入框"
        >
          {[0, 1, 2, 3].map((idx) => {
            const val = digits[idx] ?? "";
            const isActive = idx === digits.length && !checking && !unlockedAnim;
            return (
              <div
                key={idx}
                data-testid={`gate-digit-${idx}`}
                className="h-[52px] rounded-[10px] border flex items-center justify-center text-[22px] font-bold tabular-nums transition-colors"
                style={{
                  backgroundColor: val
                    ? "var(--cf-surface)"
                    : "var(--cf-surface-subtle)",
                  borderColor: errorMsg
                    ? "var(--cf-danger)"
                    : isActive || unlockedAnim
                      ? "var(--cf-brand)"
                      : "var(--cf-border)",
                  color: unlockedAnim ? "var(--cf-green)" : "var(--cf-ink)",
                }}
              >
                {val}
              </div>
            );
          })}
        </div>

        {/* Dynamic playful hint or error */}
        <div className="mt-3 min-h-[18px] text-center text-[11px]">
          {errorMsg ? (
            <span className="font-medium" style={{ color: "var(--cf-danger)" }}>
              {errorMsg}
            </span>
          ) : unlockedAnim ? (
            <span className="font-semibold" style={{ color: "var(--cf-green)" }}>
              验证通过，欢迎开饭！
            </span>
          ) : checking ? (
            <span className="text-[var(--cf-ink-muted)]">正在核对暗号…</span>
          ) : (
            <span className="text-[var(--cf-ink-muted)]">
              {HINT_MESSAGES[hintIndex]}
            </span>
          )}
        </div>

        {/* Interactive tactile numeric keypad */}
        <div className="mt-4 grid grid-cols-3 gap-2">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((num) => (
            <button
              key={num}
              type="button"
              data-testid={`gate-key-${num}`}
              onClick={() => pushDigit(num)}
              className="h-[46px] rounded-[10px] border border-[var(--cf-border)] bg-[var(--cf-surface)] text-[18px] font-semibold tabular-nums text-[var(--cf-ink)] hover:bg-[var(--cf-surface-subtle)] active:scale-[0.97] transition cursor-pointer"
            >
              {num}
            </button>
          ))}
          <button
            type="button"
            data-testid="gate-key-clear"
            onClick={clearDigits}
            className="h-[46px] rounded-[10px] border border-[var(--cf-border)] bg-[var(--cf-surface-subtle)] text-[12px] font-medium text-[var(--cf-ink-muted)] hover:text-[var(--cf-ink)] active:scale-[0.97] transition cursor-pointer"
          >
            清空
          </button>
          <button
            type="button"
            data-testid="gate-key-0"
            onClick={() => pushDigit("0")}
            className="h-[46px] rounded-[10px] border border-[var(--cf-border)] bg-[var(--cf-surface)] text-[18px] font-semibold tabular-nums text-[var(--cf-ink)] hover:bg-[var(--cf-surface-subtle)] active:scale-[0.97] transition cursor-pointer"
          >
            0
          </button>
          <button
            type="button"
            data-testid="gate-key-back"
            aria-label="退格"
            onClick={popDigit}
            className="h-[46px] rounded-[10px] border border-[var(--cf-border)] bg-[var(--cf-surface-subtle)] flex items-center justify-center text-[var(--cf-ink-muted)] hover:text-[var(--cf-ink)] active:scale-[0.97] transition cursor-pointer"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M21 4H8l-7 8 7 8h13a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2z" />
              <line x1="18" y1="9" x2="12" y2="15" />
              <line x1="12" y1="9" x2="18" y2="15" />
            </svg>
          </button>
        </div>

        <p className="mt-4 text-center text-[10.5px] text-[var(--cf-ink-muted)]">
          仅限公司内部同事访问 · 本设备验证一次即可
        </p>
      </div>

      <style>{`
        @keyframes cf-shake-kf {
          0%, 100% { transform: translateX(0); }
          20%, 60% { transform: translateX(-6px); }
          40%, 80% { transform: translateX(6px); }
        }
        .cf-shake {
          animation: cf-shake-kf 0.36s ease-in-out;
        }
      `}</style>
    </div>
  );
}
