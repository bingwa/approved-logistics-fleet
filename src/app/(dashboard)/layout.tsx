import { redirect } from "next/navigation";
import { getAppSession } from "@/lib/session";
import { AppLayout } from "@/components/layout/AppLayout";
import prisma from "@/lib/prisma";
import { FLEET_ID } from "@/lib/fleet-profile";
export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getAppSession();
  if (!session) redirect("/auth/signin");
  // The fleet's own name sits under the logo, and its kind decides which income pages it needs;
  // the workspace still opens if they cannot be read.
  const fleet = await prisma.fleetProfile
    .findUnique({ where: { id: FLEET_ID }, select: { name: true, operation: true } })
    .catch(() => null);
  return <AppLayout fleetName={fleet?.name} operation={fleet?.operation}>{children}</AppLayout>;
}
