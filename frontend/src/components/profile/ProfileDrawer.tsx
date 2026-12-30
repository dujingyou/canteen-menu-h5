import { useEffect, useState } from "react";
import { apiClient, trackEvent } from "../../api/client";
import type {
  CropBox,
  PatchUserRequest,
  UserDTO,
} from "../../types";
import { AnimatedNumber } from "../ui/AnimatedNumber";
import { AdminConsole } from "./AdminConsole";
import { AvatarCropper } from "./AvatarCropper";
import { UserAvatar } from "./UserAvatar";

interface ProfileDrawerProps {
  user: UserDTO | null;
  onUpdateProfile: (payload: PatchUserRequest) => Promise<UserDTO>;
  onUploadAvatar: (file: File, cropBox: CropBox) => Promise<UserDTO>;
  onToast: (message: string) => void;
}

export function ProfileDrawer({
  user,
  onUpdateProfile,
  onUploadAvatar,
  onToast,
}: ProfileDrawerProps) {
  const [nickname, setNickname] = useState(user?.nickname ?? "");
  const [nicknameError, setNicknameError] = useState<string | null>(null);
  const [savingNickname, setSavingNickname] = useState(false);
  const [savingAvatar, setSavingAvatar] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [tipQrOpen, setTipQrOpen] = useState(false);

  // Community coffee +1 & anonymous feedback state
  const [coffeeStats, setCoffeeStats] = useState({
    totalCheers: 0,
    supporterCount: 0,
    myCheers: 0,
    totalFeedbacks: 0,
  });
  const [cheering, setCheering] = useState(false);
  const [feedbackText, setFeedbackText] = useState("");
  const [feedbackAnon, setFeedbackAnon] = useState(true);
  const [submittingFb, setSubmittingFb] = useState(false);

  useEffect(() => {
    if (user?.nickname) {
      setNickname(user.nickname);
    }
  }, [user?.nickname]);

  useEffect(() => {
    void apiClient
      .getSupportSummary()
      .then((res) => setCoffeeStats(res))
      .catch(() => {});
  }, []);

  const trimmed = nickname.trim();

  const handleSaveNickname = async () => {
    if (trimmed.length < 1 || trimmed.length > 5) {
      setNicknameError("备注名称需为 1–5 个字符");
      return;
    }
    setNicknameError(null);
    setSavingNickname(true);
    try {
      await onUpdateProfile({ nickname: trimmed });
      onToast("备注名称已保存");
    } catch (err) {
      setNicknameError(err instanceof Error ? err.message : "保存失败");
    } finally {
      setSavingNickname(false);
    }
  };

  const handleUploadAvatar = async (file: File, cropBox: CropBox) => {
    setSavingAvatar(true);
    try {
      await onUploadAvatar(file, cropBox);
      onToast("头像图片上传成功");
    } finally {
      setSavingAvatar(false);
    }
  };

  const handleCheerCoffee = async () => {
    if (cheering) return;
    setCheering(true);
    try {
      const res = await apiClient.cheerCoffee();
      setCoffeeStats((prev) => ({
        ...prev,
        totalCheers: res.totalCheers,
        supporterCount: res.supporterCount,
        myCheers: res.myCheers,
      }));
      trackEvent("coffee_cheer", { total: res.totalCheers });
      onToast(`感谢心意！累计收到 ${res.totalCheers} 杯咖啡 +1`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : "操作失败，请稍后重试");
    } finally {
      setCheering(false);
    }
  };

  const handleSubmitFeedback = async () => {
    const content = feedbackText.trim();
    if (!content) {
      onToast("请先输入你的建议或反馈");
      return;
    }
    setSubmittingFb(true);
    try {
      const res = await apiClient.submitFeedback(content, feedbackAnon);
      setCoffeeStats((prev) => ({
        ...prev,
        totalFeedbacks: res.totalFeedbacks,
      }));
      trackEvent("feedback_submit", { anon: feedbackAnon });
      setFeedbackText("");
      onToast(feedbackAnon ? "已匿名收到你的反馈，谢谢！" : "已收到你的反馈，谢谢！");
    } catch (err) {
      onToast(err instanceof Error ? err.message : "提交失败，请稍后重试");
    } finally {
      setSubmittingFb(false);
    }
  };

  return (
    <div className="px-3 py-2.5 space-y-2.5" data-testid="profile-drawer">
      {/* Card 1: Identity & 5-char Nickname */}
      <section className="cf-card p-3.5">
        <div className="flex items-start gap-3">
          <UserAvatar
            avatarType={user?.avatarType}
            avatarValue={user?.avatarValue}
            nickname={user?.nickname ?? "同事"}
            size={54}
            roundedClass="rounded-[12px]"
          />
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-[var(--cf-ink-muted)]">
                免注册 · 本设备自动记住
              </span>
              <span className="text-[11px] tabular-nums text-[var(--cf-ink-muted)]">
                {trimmed.length}/5
              </span>
            </div>
            <div className="mt-1.5 flex items-center gap-1.5">
              <input
                type="text"
                value={nickname}
                maxLength={5}
                data-testid="nickname-input"
                onChange={(e) => {
                  setNickname(e.target.value);
                  if (nicknameError) setNicknameError(null);
                }}
                placeholder="输入最多 5 个中文名"
                className="flex-1 min-w-0 h-[34px] px-2.5 rounded-[7px] border border-[var(--cf-border)] bg-[var(--cf-surface-subtle)] text-[13px] font-semibold text-[var(--cf-ink)] outline-none focus:border-[var(--cf-brand)]"
              />
              <button
                type="button"
                disabled={savingNickname}
                data-testid="nickname-save-btn"
                onClick={() => void handleSaveNickname()}
                className="h-[34px] px-3.5 rounded-[7px] text-[12px] font-semibold text-white shrink-0 cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: "var(--cf-brand)" }}
              >
                {savingNickname ? "保存中" : "保存"}
              </button>
            </div>
            {nicknameError && (
              <p
                data-testid="nickname-error"
                className="mt-1 text-[11px] text-[var(--cf-danger)]"
              >
                {nicknameError}
              </p>
            )}
          </div>
        </div>

        {/* KPI strip */}
        <div className="mt-3.5 pt-3 border-t border-[var(--cf-border)] grid grid-cols-3 gap-2 text-center">
          <div className="rounded-[8px] py-2 px-1 bg-[var(--cf-surface-subtle)] border border-[var(--cf-border)]">
            <div className="text-[16px] font-bold tabular-nums text-[var(--cf-brand)]">
              {user?.totalPoints ?? 0}
            </div>
            <div className="text-[10.5px] text-[var(--cf-ink-muted)] mt-0.5">
              累计积分
            </div>
          </div>
          <div className="rounded-[8px] py-2 px-1 bg-[var(--cf-surface-subtle)] border border-[var(--cf-border)]">
            <div className="text-[16px] font-bold tabular-nums text-[var(--cf-ink)]">
              {user?.canonicalWins ?? 0}
            </div>
            <div className="text-[10.5px] text-[var(--cf-ink-muted)] mt-0.5">
              最清晰版本
            </div>
          </div>
          <div className="rounded-[8px] py-2 px-1 bg-[var(--cf-surface-subtle)] border border-[var(--cf-border)]">
            <div className="text-[16px] font-bold tabular-nums text-[var(--cf-green)]">
              {user?.glareFillsCount ?? 0}
            </div>
            <div className="text-[10.5px] text-[var(--cf-ink-muted)] mt-0.5">
              纠错补全
            </div>
          </div>
        </div>
      </section>

      {/* Card 2: Simple Photo Upload Avatar */}
      <section className="cf-card p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-[13px] font-bold text-[var(--cf-ink)]">
            上传头像图片
          </h2>
          <span className="text-[11px] text-[var(--cf-ink-muted)]">
            JPG / PNG / WebP
          </span>
        </div>
        <AvatarCropper
          uploading={savingAvatar}
          onUpload={handleUploadAvatar}
        />
      </section>

      {/* Card 3: Buy Me a Coffee +1 (Spirit Counter, Zero Real Money / Zero Identity Exposure) */}
      <section className="cf-card p-3.5" data-testid="coffee-support-card">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="w-9 h-9 rounded-[9px] flex items-center justify-center shrink-0 border border-[var(--cf-border)]"
              style={{
                backgroundColor: "var(--cf-gold-soft)",
                color: "var(--cf-gold)",
              }}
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
                <path d="M17 8h1a4 4 0 1 1 0 8h-1" />
                <path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z" />
                <path d="M6 2v3M10 2v3M14 2v3" />
              </svg>
            </span>
            <div className="min-w-0">
              <div className="text-[13px] font-bold text-[var(--cf-ink)]">
                觉得好用？请我喝咖啡
              </div>
              <div className="text-[11px] text-[var(--cf-ink-muted)] tabular-nums mt-0.5">
                累计 <strong style={{ color: "var(--cf-gold)" }}><AnimatedNumber value={coffeeStats.totalCheers} durationMs={450} /></strong> 杯 · {coffeeStats.supporterCount} 人支持
                {coffeeStats.myCheers > 0 && ` · 我已 +${coffeeStats.myCheers}`}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={cheering}
              data-testid="coffee-plus-one-btn"
              onClick={() => void handleCheerCoffee()}
              className="h-[32px] px-2.5 rounded-[8px] text-[11.5px] font-semibold text-white cursor-pointer disabled:opacity-60 tabular-nums"
              style={{ backgroundColor: "var(--cf-brand)" }}
            >
              +1
            </button>
            <button
              type="button"
              data-testid="open-tip-qr-btn"
              onClick={() => {
                trackEvent("tip_qr_open");
                setTipQrOpen(true);
              }}
              className="h-[32px] px-2.5 rounded-[8px] text-[11.5px] font-semibold border cursor-pointer"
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
      </section>

      {tipQrOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="微信赞赏码"
          data-testid="tip-qr-modal"
          className="cf-glass-scrim fixed inset-0 z-50 flex items-center justify-center p-5"
          onClick={() => setTipQrOpen(false)}
        >
          <div
            className="cf-pop-in cf-glass-sheet w-full max-w-[320px] rounded-[22px] border border-white/80 overflow-hidden text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 pt-4 pb-2">
              <h3 className="text-[15px] font-bold text-[var(--cf-ink)]">
                请我喝杯咖啡
              </h3>
              <p className="text-[11px] text-[var(--cf-ink-muted)] mt-0.5">
                自愿赞赏，感谢支持持续维护
              </p>
            </div>
            <div className="px-4 py-2">
              <div className="rounded-[16px] overflow-hidden border border-[var(--cf-border-strong)] bg-white shadow-sm p-2">
                <img
                  src="/tip-qr.jpg"
                  alt="微信赞赏码"
                  draggable={false}
                  style={{
                    WebkitTouchCallout: "default",
                    userSelect: "auto",
                    WebkitUserSelect: "auto",
                    pointerEvents: "auto",
                  }}
                  className="w-full h-auto block rounded-[10px]"
                />
              </div>
              <p className="text-[11.5px] font-medium text-[var(--cf-ink-secondary)] mt-2.5">
                长按上方图片 · 识别图中二维码
              </p>
              <p className="text-[10.5px] text-[var(--cf-ink-muted)] mt-0.5">
                非微信内打开可截图后用微信扫一扫
              </p>
            </div>
            <div className="px-4 py-3">
              <button
                type="button"
                onClick={() => setTipQrOpen(false)}
                className="w-full h-[36px] rounded-[10px] text-[12.5px] font-semibold text-white cursor-pointer"
                style={{ backgroundColor: "var(--cf-brand)" }}
              >
                关闭
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Card 4: Anonymous Feedback & Suggestions */}
      <section className="cf-card p-3.5 space-y-2" data-testid="feedback-card">
        <div className="flex items-center justify-between">
          <h2 className="text-[13px] font-bold text-[var(--cf-ink)]">
            意见与建议
          </h2>
          <span className="text-[11px] text-[var(--cf-ink-muted)] tabular-nums">
            {feedbackText.trim().length}/200 · 累计 {coffeeStats.totalFeedbacks} 条
          </span>
        </div>
        <textarea
          value={feedbackText}
          maxLength={200}
          rows={2}
          data-testid="feedback-textarea"
          onChange={(e) => setFeedbackText(e.target.value)}
          placeholder="欢迎反馈识别误差、页面体验或新需求…"
          className="w-full p-2.5 rounded-[8px] border border-[var(--cf-border)] bg-[var(--cf-surface-subtle)] text-[12px] text-[var(--cf-ink)] outline-none focus:border-[var(--cf-brand)] resize-none"
        />
        <div className="flex items-center justify-between gap-2">
          <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--cf-ink-muted)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={feedbackAnon}
              onChange={(e) => setFeedbackAnon(e.target.checked)}
              className="accent-[var(--cf-brand)]"
            />
            <span>匿名提交</span>
          </label>
          <button
            type="button"
            disabled={submittingFb || !feedbackText.trim()}
            data-testid="feedback-submit-btn"
            onClick={() => void handleSubmitFeedback()}
            className="h-[30px] px-3.5 rounded-[7px] text-[12px] font-semibold text-white shrink-0 cursor-pointer disabled:opacity-45"
            style={{ backgroundColor: "var(--cf-brand)" }}
          >
            {submittingFb ? "提交中" : "提交反馈"}
          </button>
        </div>
      </section>

      {/* Subtle Admin Entry */}
      <div className="pt-1 pb-4 text-center">
        <button
          type="button"
          data-testid="open-admin-console-btn"
          onClick={() => setAdminOpen(true)}
          className="text-[11px] text-[var(--cf-ink-muted)] underline opacity-75 hover:opacity-100 cursor-pointer"
        >
          管理后台
        </button>
      </div>

      <AdminConsole
        open={adminOpen}
        onClose={() => setAdminOpen(false)}
        onToast={onToast}
      />
    </div>
  );
}
