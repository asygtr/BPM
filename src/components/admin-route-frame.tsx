"use client";

import { usePathname } from "next/navigation";

export function AdminRouteFrame({
  children,
  header,
}: {
  children: React.ReactNode;
  header?: React.ReactNode;
}) {
  const pathname = usePathname();
  const isReportsPage = pathname === "/reports";

  return (
    <div className="min-h-full bg-transparent">
      {isReportsPage ? null : header}
      <main className={isReportsPage ? "py-0" : "py-4"}>{children}</main>
    </div>
  );
}
