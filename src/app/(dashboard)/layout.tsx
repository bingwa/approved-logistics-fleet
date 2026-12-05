import { redirect } from "next/navigation";
import { getAppSession } from "@/lib/session";
import { AppLayout } from "@/components/layout/AppLayout";
export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getAppSession();
  if (!session) redirect("/auth/signin");
  return <AppLayout>{children}</AppLayout>;
}
