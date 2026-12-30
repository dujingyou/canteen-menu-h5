import { useCallback, useState } from "react";
import { apiClient, ApiClientError } from "../../api/client";
import { AnimatedNumber } from "../ui/AnimatedNumber";

interface AdminChannel {
  id: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  startAt: string;
  endAt: string;
  isEnabled: boolean;
  isPreview: boolean;
  presetGreetings: string[];
}

interface AdminOverview {
  channel: AdminChannel;
  broadcastCheers: number;
  broadcastSupporters: number;
  coffeeTotal: number;
  coffeeSupporters: number;
  greetings: Array<{ id: string; nickname: string; message: string; createdAt: string }>;
  feedbacks: Array<{ id: string; nickname: string; content: string; createdAt: string }>;
}

interface AdminConsoleProps {
  open: boolean;
  onClose: () => void;
  onToast: (message: string) => void;
}

export function AdminConsole({ open, onClose, onToast }: AdminConsoleProps) {
  const [password, setPassword] = useState("");
  const [authedPassword, setAuthedPassword] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [draft, setDraft] = useState<AdminChannel | null>(null);
  const [newPreset, setNewPreset] = useState("");

  const loadOverview = useCallback(async (pw: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.adminOverview(pw);
      setOverview(res);
      setDraft(res.channel);
      setAuthedPassword(pw);
    } catch (err) {
      setError(
        err instanceof ApiClientError && err.status === 403
          ? "管理口令不正确"
          : err instanceof Error
            ? err.message
            : "加载失败"
      );
    } finally {
      setLoading(false);
    }
  }, []);

  if (!open) return null;

  const handleSave = async () => {
    if (!authedPassword || !draft) return;
    if (!draft.title.trim()) {
      onToast("请填写频道标题");
      return;
    }
    if (draft.presetGreetings.length === 0) {
      onToast("至少保留 1 条预设祝福语");
      return;
    }
    setSaving(true);
    try {
      await apiClient.adminUpdateBroadcast(authedPassword, draft);
      onToast("节日布置与祝福词已保存");
      await loadOverview(authedPassword);
    } catch (err) {
      onToast(err instanceof Error ? err.message : "保存失败");
    } finally {
      setSaving(false);
    }
  };

  const handleAddPreset = () => {
    if (!draft) return;
    const t = newPreset.trim();
    if (!t || t.length > 20) {
      onToast("祝福词需为 1–20 个字");
      return;
    }
    if (draft.presetGreetings.includes(t)) {
      setNewPreset("");
      return;
    }
    if (draft.presetGreetings.length >= 12) {
      onToast("最多支持 12 条预设祝福词");
      return;
    }
    setDraft({ ...draft, presetGreetings: [...draft.presetGreetings, t] });
    setNewPreset("");
  };

  const handleRemovePreset = (item: string) => {
    if (!draft) return;
    setDraft({
      ...draft,
      presetGreetings: draft.presetGreetings.filter((p) => p !== item),
    });
  };

  const handleDeleteGreeting = async (id: string) => {
    if (!authedPassword) return;
    try {
      await apiClient.adminDeleteGreeting(authedPassword, id);
      setOverview((prev) =>
        prev
          ? { ...prev, greetings: prev.greetings.filter((g) => g.id !== id) }
          : prev
      );
      onToast("已删除该条接龙记录");
    } catch (err) {
      onToast(err instanceof Error ? err.message : "删除失败");
    }
  };

  const handleDeleteFeedback = async (id: string) => {
    if (!authedPassword) return;
    try {
      await apiClient.adminDeleteFeedback(authedPassword, id);
      setOverview((prev) =>
        prev
          ? { ...prev, feedbacks: prev.feedbacks.filter((f) => f.id !== id) }
          : prev
      );
      onToast("已删除该条反馈");
    } catch (err) {
      onToast(err instanceof Error ? err.message : "删除失败");
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      data-testid="admin-console-modal"
      className="cf-glass-scrim fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="cf-sheet-up cf-glass-sheet w-full max-w-[420px] max-h-[88vh] rounded-t-[22px] sm:rounded-[20px] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 bg-[var(--cf-surface)] border-b border-[var(--cf-border)] flex items-center justify-between">
          <div>
            <h2 className="text-[14px] font-bold text-[var(--cf-ink)]">
              节日布置与后台管理
            </h2>
            <p className="text-[10.5px] text-[var(--cf-ink-muted)]">
              管控定时频道、预设祝福白名单、接龙记录与匿名反馈
            </p>
          </div>
          <button
            type="button"
            aria-label="关闭管理后台"
            onClick={onClose}
            className="h-7 px-2.5 rounded-[7px] border border-[var(--cf-border)] text-[11.5px] text-[var(--cf-ink-muted)] cursor-pointer bg-[var(--cf-surface)]"
          >
            关闭
          </button>
        </div>

        <div className="p-3.5 space-y-3 overflow-y-auto">
          {!authedPassword || !overview || !draft ? (
            <div className="cf-card p-4 space-y-3">
              <div className="text-[12.5px] font-semibold text-[var(--cf-ink)]">
                请输入管理口令进入
              </div>
              <input
                type="password"
                value={password}
                data-testid="admin-password-input"
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && password.trim()) {
                    void loadOverview(password.trim());
                  }
                }}
                placeholder="输入管理口令（默认同公司暗号）"
                className="w-full h-[36px] px-3 rounded-[8px] border border-[var(--cf-border)] bg-[var(--cf-surface-subtle)] text-[13px] outline-none focus:border-[var(--cf-brand)]"
              />
              {error && (
                <p className="text-[11.5px]" style={{ color: "var(--cf-danger)" }}>
                  {error}
                </p>
              )}
              <button
                type="button"
                disabled={loading || !password.trim()}
                data-testid="admin-login-btn"
                onClick={() => void loadOverview(password.trim())}
                className="w-full h-[36px] rounded-[8px] text-[12.5px] font-semibold text-white cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: "var(--cf-brand)" }}
              >
                {loading ? "验证中…" : "登录管理后台"}
              </button>
            </div>
          ) : (
            <>
              {/* KPI strip with animated counters */}
              <div className="grid grid-cols-2 gap-2">
                <div className="cf-card p-3">
                  <div className="text-[10.5px] text-[var(--cf-ink-muted)]">
                    节日祝福接龙
                  </div>
                  <div className="mt-1 flex items-baseline gap-1.5">
                    <AnimatedNumber
                      value={overview.broadcastCheers}
                      className="text-[20px] font-bold text-[var(--cf-gold)]"
                    />
                    <span className="text-[11px] text-[var(--cf-ink-muted)] tabular-nums">
                      次 · {overview.broadcastSupporters}人
                    </span>
                  </div>
                </div>
                <div className="cf-card p-3">
                  <div className="text-[10.5px] text-[var(--cf-ink-muted)]">
                    请我喝咖啡 +1
                  </div>
                  <div className="mt-1 flex items-baseline gap-1.5">
                    <AnimatedNumber
                      value={overview.coffeeTotal}
                      className="text-[20px] font-bold text-[var(--cf-brand)]"
                    />
                    <span className="text-[11px] text-[var(--cf-ink-muted)] tabular-nums">
                      杯 · {overview.coffeeSupporters}人
                    </span>
                  </div>
                </div>
              </div>

              {/* Holiday channel editor */}
              <section className="cf-card p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[12.5px] font-bold text-[var(--cf-ink)]">
                    定时频道布置
                  </span>
                  <div className="flex items-center gap-3 text-[11px]">
                    <label className="inline-flex items-center gap-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.isEnabled}
                        data-testid="admin-toggle-enabled"
                        onChange={(e) =>
                          setDraft({ ...draft, isEnabled: e.target.checked })
                        }
                        className="accent-[var(--cf-brand)]"
                      />
                      <span>启用</span>
                    </label>
                    <label className="inline-flex items-center gap-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.isPreview}
                        data-testid="admin-toggle-preview"
                        onChange={(e) =>
                          setDraft({ ...draft, isPreview: e.target.checked })
                        }
                        className="accent-[var(--cf-gold)]"
                      />
                      <span>提前预览</span>
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10.5px] text-[var(--cf-ink-muted)]">标题</label>
                    <input
                      type="text"
                      value={draft.title}
                      data-testid="admin-title-input"
                      onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                      className="w-full mt-0.5 h-[32px] px-2 rounded-[6px] border border-[var(--cf-border)] bg-[var(--cf-surface-subtle)] text-[12px]"
                    />
                  </div>
                  <div>
                    <label className="text-[10.5px] text-[var(--cf-ink-muted)]">按钮文案</label>
                    <input
                      type="text"
                      value={draft.ctaLabel}
                      onChange={(e) => setDraft({ ...draft, ctaLabel: e.target.value })}
                      className="w-full mt-0.5 h-[32px] px-2 rounded-[6px] border border-[var(--cf-border)] bg-[var(--cf-surface-subtle)] text-[12px]"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[10.5px] text-[var(--cf-ink-muted)]">副标题</label>
                  <input
                    type="text"
                    value={draft.subtitle}
                    onChange={(e) => setDraft({ ...draft, subtitle: e.target.value })}
                    className="w-full mt-0.5 h-[32px] px-2 rounded-[6px] border border-[var(--cf-border)] bg-[var(--cf-surface-subtle)] text-[12px]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10.5px] text-[var(--cf-ink-muted)]">开始时间</label>
                    <input
                      type="text"
                      value={draft.startAt}
                      onChange={(e) => setDraft({ ...draft, startAt: e.target.value })}
                      className="w-full mt-0.5 h-[30px] px-2 rounded-[6px] border border-[var(--cf-border)] bg-[var(--cf-surface-subtle)] text-[10.5px] font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[10.5px] text-[var(--cf-ink-muted)]">结束时间</label>
                    <input
                      type="text"
                      value={draft.endAt}
                      onChange={(e) => setDraft({ ...draft, endAt: e.target.value })}
                      className="w-full mt-0.5 h-[30px] px-2 rounded-[6px] border border-[var(--cf-border)] bg-[var(--cf-surface-subtle)] text-[10.5px] font-mono"
                    />
                  </div>
                </div>

                {/* Preset greetings editor */}
                <div className="pt-1 space-y-1.5">
                  <div className="text-[11px] font-semibold text-[var(--cf-ink-secondary)]">
                    预设祝福词白名单（{draft.presetGreetings.length}/12）
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {draft.presetGreetings.map((p) => (
                      <span
                        key={p}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] text-[11.5px] border"
                        style={{
                          backgroundColor: "var(--cf-gold-soft)",
                          borderColor: "var(--cf-gold-border)",
                          color: "var(--cf-ink)",
                        }}
                      >
                        <span>{p}</span>
                        <button
                          type="button"
                          onClick={() => handleRemovePreset(p)}
                          aria-label={`删除 ${p}`}
                          className="text-[var(--cf-ink-muted)] hover:text-[var(--cf-danger)] cursor-pointer"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={newPreset}
                      maxLength={20}
                      data-testid="admin-new-preset-input"
                      onChange={(e) => setNewPreset(e.target.value)}
                      placeholder="新增预设祝福词，如：马到成功"
                      className="flex-1 min-w-0 h-[30px] px-2 rounded-[6px] border border-[var(--cf-border)] bg-[var(--cf-surface-subtle)] text-[12px]"
                    />
                    <button
                      type="button"
                      data-testid="admin-add-preset-btn"
                      onClick={handleAddPreset}
                      className="h-[30px] px-3 rounded-[6px] border border-[var(--cf-border)] bg-[var(--cf-surface)] text-[11.5px] font-semibold text-[var(--cf-brand)] cursor-pointer shrink-0"
                    >
                      添加
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={saving}
                  data-testid="admin-save-broadcast-btn"
                  onClick={() => void handleSave()}
                  className="w-full h-[36px] rounded-[8px] text-[12.5px] font-semibold text-white cursor-pointer disabled:opacity-50"
                  style={{ backgroundColor: "var(--cf-brand)" }}
                >
                  {saving ? "保存中…" : "保存频道设置"}
                </button>
              </section>

              {/* Greeting records */}
              <section className="cf-card p-3 space-y-1.5">
                <div className="text-[12px] font-bold text-[var(--cf-ink)]">
                  祝福接龙记录（{overview.greetings.length}）
                </div>
                {overview.greetings.length === 0 ? (
                  <p className="text-[11px] text-[var(--cf-ink-muted)] py-2">暂无记录</p>
                ) : (
                  <div className="divide-y divide-[var(--cf-border)] max-h-36 overflow-y-auto">
                    {overview.greetings.map((g) => (
                      <div key={g.id} className="py-1.5 flex items-center justify-between gap-2 text-[11.5px]">
                        <span className="truncate">
                          <strong>{g.nickname}</strong>：{g.message}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleDeleteGreeting(g.id)}
                          className="text-[11px] text-[var(--cf-danger)] cursor-pointer shrink-0"
                        >
                          删除
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Feedback records */}
              <section className="cf-card p-3 space-y-1.5">
                <div className="text-[12px] font-bold text-[var(--cf-ink)]">
                  收到的意见与反馈（{overview.feedbacks.length}）
                </div>
                {overview.feedbacks.length === 0 ? (
                  <p className="text-[11px] text-[var(--cf-ink-muted)] py-2">暂无反馈</p>
                ) : (
                  <div className="divide-y divide-[var(--cf-border)] max-h-36 overflow-y-auto">
                    {overview.feedbacks.map((f) => (
                      <div key={f.id} className="py-1.5 flex items-start justify-between gap-2 text-[11.5px]">
                        <div className="min-w-0">
                          <span className="font-semibold">{f.nickname}：</span>
                          <span className="text-[var(--cf-ink-secondary)]">{f.content}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeleteFeedback(f.id)}
                          className="text-[11px] text-[var(--cf-danger)] cursor-pointer shrink-0"
                        >
                          删除
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
