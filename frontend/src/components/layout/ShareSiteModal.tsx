import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { IconClose } from "../icons";

interface ShareSiteModalProps {
  open: boolean;
  onClose: () => void;
  onToast: (message: string) => void;
}

export function ShareSiteModal({ open, onClose, onToast }: ShareSiteModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const siteUrl =
    typeof window !== "undefined" ? window.location.origin : "";

  useEffect(() => {
    if (!open || !siteUrl) return;
    let cancelled = false;
    QRCode.toDataURL(siteUrl, {
      width: 480,
      margin: 2,
      errorCorrectionLevel: "M",
      color: { dark: "#0F2942", light: "#FFFFFF" },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [open, siteUrl]);

  if (!open) return null;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(siteUrl);
      onToast("网站链接已复制");
    } catch {
      onToast(siteUrl);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="分享网站"
      data-testid="share-site-modal"
      className="cf-glass-scrim fixed inset-0 z-50 flex items-center justify-center p-5"
      onClick={onClose}
    >
      <div
        className="cf-pop-in cf-glass-sheet w-full max-w-[320px] rounded-[28px] border border-white/85 overflow-hidden text-center"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 pt-4 pb-2 flex items-center justify-between text-left">
          <div>
            <h3 className="text-[15px] font-bold text-[var(--cf-ink)]">
              分享网站
            </h3>
            <p className="text-[11px] text-[var(--cf-ink-muted)] mt-0.5">
              扫码打开食堂菜单，收藏更方便
            </p>
          </div>
          <button
            type="button"
            aria-label="关闭分享窗口"
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center bg-black/[0.05] text-[var(--cf-ink-muted)] hover:bg-black/[0.09] cursor-pointer shrink-0"
          >
            <IconClose size={15} />
          </button>
        </div>

        <div className="px-5 py-3">
          <div className="rounded-[20px] bg-white p-3 shadow-[0_10px_28px_-8px_rgba(15,41,66,0.14)] inline-block w-full">
            {qrDataUrl ? (
              <div className="space-y-2">
                <img
                  src={qrDataUrl}
                  alt="食堂餐单网页二维码"
                  draggable={false}
                  style={{
                    WebkitTouchCallout: "default",
                    userSelect: "auto",
                    WebkitUserSelect: "auto",
                    pointerEvents: "auto",
                  }}
                  className="w-full h-auto block rounded-[12px]"
                />
                <div
                  className="inline-flex items-center justify-center px-3 py-1 rounded-full text-[11.5px] font-bold tracking-wide"
                  style={{
                    backgroundColor: "var(--cf-brand-soft)",
                    color: "var(--cf-brand)",
                  }}
                >
                  食堂餐单网页
                </div>
              </div>
            ) : (
              <div className="aspect-square flex items-center justify-center text-[12px] text-[var(--cf-ink-muted)]">
                正在生成二维码…
              </div>
            )}
          </div>
          <p className="text-[11.5px] font-medium text-[var(--cf-ink-secondary)] mt-3">
            长按二维码可转发给同事或识别访问
          </p>
          <p className="text-[10.5px] text-[var(--cf-ink-muted)] mt-1 truncate">
            {siteUrl}
          </p>
        </div>

        <div className="px-5 pb-4 pt-1 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="h-[36px] rounded-full text-[12.5px] font-semibold border border-[var(--cf-border-strong)] bg-white text-[var(--cf-ink)] cursor-pointer"
          >
            复制链接
          </button>
          <button
            type="button"
            onClick={onClose}
            className="h-[36px] rounded-full text-[12.5px] font-semibold text-white cursor-pointer"
            style={{ backgroundColor: "var(--cf-brand)" }}
          >
            完成
          </button>
        </div>
      </div>
    </div>
  );
}
