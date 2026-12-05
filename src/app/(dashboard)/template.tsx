"use client";

import { usePathname } from "next/navigation";

export default function DashboardTemplate({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  return (
    <div className="workspace-page-transition" key={pathname}>
      {children}
    </div>
  );
}
