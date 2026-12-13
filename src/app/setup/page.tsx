import { redirectUri } from "@/lib/env";
import Setup from "./Setup";

export const dynamic = "force-dynamic";

export default async function SetupPage({ searchParams }: { searchParams: Promise<{ error?: string; bad?: string }> }) {
  const { error, bad } = await searchParams;
  return <Setup redirectUri={redirectUri()} error={bad ? "That doesn't look like a Client ID. It's 32 letters and numbers." : error} />;
}
