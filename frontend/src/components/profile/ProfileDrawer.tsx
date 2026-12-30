import { useEffect, useState } from "react";
import { apiClient, trackEvent } from "../../api/client";
import type {
  CropBox,
  PatchUserRequest,
  UserDTO,
} from "../../types";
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

  // Anonymous feedback state
  const [totalFeedbacks, setTotalFeedbacks] = useState(0);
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
      .then((res) => setTotalFeedbacks(res.totalFeedbacks))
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

  const handleSubmitFeedback = async () => {
    const content = feedbackText.trim();
    if (!content) {
      onToast("请先输入你的建议或反馈");
      return;
    }
    setSubmittingFb(true);
    try {
      const res = await apiClient.submitFeedback(content, feedbackAnon);
      setTotalFeedbacks(res.totalFeedbacks);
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

      {/* Card 3: Anonymous Feedback & Suggestions */}
      <section className="cf-card p-3.5 space-y-2" data-testid="feedback-card">
        <div className="flex items-center justify-between">
          <h2 className="text-[13px] font-bold text-[var(--cf-ink)]">
            意见与建议
          </h2>
          <span className="text-[11px] text-[var(--cf-ink-muted)] tabular-nums">
            {feedbackText.trim().length}/200 · 累计 {totalFeedbacks} 条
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
