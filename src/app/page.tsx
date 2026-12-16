import { Workspace } from "@/components/workspace";
import { getUser, supabaseConfigured } from "@/lib/supabase/server";
export const dynamic = "force-dynamic";
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const user = await getUser();
  const params = await searchParams;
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
      initialPage={params.view || "chat"}
    />
  );
}
