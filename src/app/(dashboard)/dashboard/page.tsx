import { redirect } from "next/navigation";
import { Overview } from "@/components/workspace/Overview";
import { needsSetup } from "@/lib/needs-setup";
import { getAppSession } from "@/lib/session";

export default async function Page() {
  const session = await getAppSession();
  // For a dashboard opened directly; signing in is sent the right way by the front door.
  if (session && (await needsSetup(session.user.role))) redirect("/setup");
  return <Overview />;
}
