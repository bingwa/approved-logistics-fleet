import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getAppSession } from "@/lib/session";
import { SetupWizard } from "@/components/setup/SetupWizard";

export const metadata: Metadata = { title: "Set up your fleet · m-fleet" };

export default async function Page() {
  const session = await getAppSession();
  if (!session) redirect("/auth/signin");
  if (!["ADMIN", "MANAGER"].includes(session.user.role)) redirect("/dashboard");
  return <SetupWizard firstName={session.user.name?.split(/\s+/)[0]} />;
}
