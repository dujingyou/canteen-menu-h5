import type { ConfirmSubmissionResponse } from "../../types";
import { BadgeEmblem, IconCheckCircle, IconClose, IconShieldCheck } from "../icons";

interface RewardModalProps {
  reward: ConfirmSubmissionResponse;
  onClose: () => void;
}

export function RewardModal({ reward, onClose }: RewardModalProps) {
  return (
    <div
      data-testid="reward-modal"
      role="dialog"
      aria-modal="true"
      aria-label="贡献结算凭证"
      className="fixed inset-0 z-50 bg-[#0F2942]/45 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-[360px] rounded-[12px] bg-[var(--cf-surface)] border border-[var(--cf-border)] shadow-xl overflow-hidden">
        {/* Top solid institutional bar */}
        <div
          className="h-[5px] w-full"
          style={{ backgroundColor: "var(--cf-brand)" }}
        />

        <div className="p-4 space-y-3.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[var(--cf-green)] text-[12px] font-semibold">
              <IconCheckCircle size={15} />
              <span>菜单已发布并入库</span>
            </div>
            <button
              type="button"
              aria-label="关闭弹窗"
              onClick={onClose}
              className="w-6 h-6 rounded-[6px] flex items-center justify-center text-[var(--cf-ink-muted)] hover:bg-[var(--cf-surface-muted)] cursor-pointer"
            >
              <IconClose size={14} />
            </button>
          </div>

          <div className="text-center py-2 rounded-[10px] bg-[var(--cf-surface-subtle)] border border-[var(--cf-border)]">
            <div className="text-[11px] text-[var(--cf-ink-muted)]">
              本次获得贡献积分
            </div>
            <div
              data-testid="reward-total-points"
              className="text-[28px] font-bold tabular-nums leading-tight mt-0.5"
              style={{ color: "var(--cf-brand)" }}
            >
              +{reward.totalPointsAwarded}
            </div>
            {reward.canonicalUpgraded && (
              <div className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-[5px] bg-[var(--cf-green-soft)] text-[var(--cf-green)] text-[11px] font-semibold">
                <IconShieldCheck size={12} />
                <span>
                  已晋升为本周最清晰基准图
                  {reward.previousClarityScore != null
                    ? `（${reward.previousClarityScore.toFixed(1)} -> ${reward.submission.clarityScore.toFixed(1)}）`
                    : ""}
                </span>
              </div>
            )}
          </div>

          {/* Points Ledger */}
          {reward.pointsBreakdown.length > 0 && (
            <div className="rounded-[8px] border border-[var(--cf-border)] divide-y divide-[var(--cf-border)]">
              {reward.pointsBreakdown.map((item, idx) => (
                <div
                  key={`${item.reasonCode}-${idx}`}
                  className="px-3 py-2 flex items-center justify-between text-[12px]"
                >
                  <span className="text-[var(--cf-ink-secondary)]">
                    {item.label}
                  </span>
                  <span className="font-bold tabular-nums text-[var(--cf-brand)]">
                    +{item.points}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Newly Unlocked Badges */}
          {reward.newBadges.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11.5px] font-bold text-[var(--cf-ink)]">
                解锁新贡献勋章
              </div>
              <div className="space-y-1.5">
                {reward.newBadges.map((badge) => (
                  <div
                    key={badge.code}
                    className="p-2.5 rounded-[8px] border border-[var(--cf-brand-border)] bg-[var(--cf-brand-soft)] flex items-center gap-2.5"
                  >
                    <div
                      className="w-9 h-9 rounded-[8px] bg-white border border-[var(--cf-brand-border)] flex items-center justify-center shrink-0"
                      style={{ color: "var(--cf-brand)" }}
                    >
                      <BadgeEmblem code={badge.code} size={20} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-bold text-[var(--cf-ink)]">
                        {badge.name}
                      </div>
                      <div className="text-[11px] text-[var(--cf-ink-muted)] truncate">
                        {badge.description}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <p className="text-[11px] text-[var(--cf-ink-muted)] text-center">
            所有贡献积分永久累计、永不倒扣，即使后续有更高清照片刷新基准。
          </p>

          <button
            type="button"
            data-testid="reward-close-btn"
            onClick={onClose}
            className="w-full h-[38px] rounded-[8px] text-[13px] font-semibold text-white cursor-pointer"
            style={{ backgroundColor: "var(--cf-brand)" }}
          >
            返回查看餐单
          </button>
        </div>
      </div>
    </div>
  );
}
