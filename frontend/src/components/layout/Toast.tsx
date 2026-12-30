interface ToastProps {
  message: string | null;
}

export function Toast({ message }: ToastProps) {
  if (!message) return null;
  return (
    <div
      data-testid="toast-message"
      role="status"
      aria-live="polite"
      className="fixed left-1/2 -translate-x-1/2 top-[72px] z-50 w-[calc(100%-32px)] max-w-[390px] pointer-events-none flex justify-center"
    >
      <div className="px-4 py-2 rounded-full bg-[#0F2942]/92 backdrop-blur-md text-white text-[12px] font-medium shadow-lg text-center">
        {message}
      </div>
    </div>
  );
}
