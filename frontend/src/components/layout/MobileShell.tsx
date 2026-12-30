import type React from "react";

interface MobileShellProps {
  wideMode?: boolean;
  header: React.ReactNode;
  children: React.ReactNode;
  bottomNav: React.ReactNode;
}

export function MobileShell({
  wideMode = false,
  header,
  children,
  bottomNav,
}: MobileShellProps) {
  return (
    <div className="min-h-screen w-full bg-transparent flex justify-center">
      <div
        className={`w-full min-h-screen flex flex-col bg-transparent relative pb-[74px] ${
          wideMode ? "max-w-[960px]" : "max-w-[430px]"
        }`}
      >
        <div className="sticky top-0 z-20 bg-transparent">{header}</div>
        <main className="flex-1 flex flex-col">{children}</main>
        {bottomNav}
      </div>
    </div>
  );
}
