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
      className="fixed left-1/2 -translate-x-1/2 bottom-16 z-50 w-[calc(100%-32px)] max-w-[390px] pointer-events-none flex justify-center"
    >
      <div className="px-3.5 py-2 rounded-[8px] bg-[#0F2942] text-white text-[12px] font-medium shadow-md text-center">
        {message}
      </div>
    </div>
  );
}
