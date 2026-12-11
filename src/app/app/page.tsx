import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/session";
import Dashboard from "../Dashboard";

export const dynamic = "force-dynamic";

export default async function AppPage() {
  if (!(await getSessionUser())) redirect("/");
  return <Dashboard />;
}
