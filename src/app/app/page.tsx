import { redirect } from "next/navigation";
import { getSessionUserId } from "@/lib/session";
import Dashboard from "../Dashboard";

export const dynamic = "force-dynamic";

export default async function AppPage() {
  if (!(await getSessionUserId())) redirect("/");
  return <Dashboard />;
}
