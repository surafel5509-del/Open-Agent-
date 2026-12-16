import { notFound } from "next/navigation";
import { Workspace } from "@/components/workspace";
import { getUser, supabaseConfigured } from "@/lib/supabase/server";
export const dynamic = "force-dynamic";
const pages = new Set([
  "dashboard",
  "chat",
  "workspace",
  "projects",
  "settings",
  "settings/account",
  "settings/providers",
  "settings/keys",
  "settings/github",
  "settings/daytona",
  "settings/mcp",
  "settings/memory",
  "settings/security",
  "memory",
  "activity",
]);
export default async function Page({
  params,
}: {
  params: Promise<{ path: string[] }>;
}) {
  const { path } = await params;
  const page = path.join("/");
  if (!pages.has(page)) notFound();
  const user = await getUser();
  return (
    <Workspace
      initialUser={
        user
          ? {
              id: user.id,
              email: user.email || "",
              name: user.user_metadata?.full_name || "",
            }
          : null
      }
      configured={supabaseConfigured()}
      initialDaytonaConfigured={Boolean(process.env.DAYTONA_API_KEY)}
      initialPage={page}
    />
  );
}
