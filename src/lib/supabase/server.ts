import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { ApiError } from "@/lib/server/security";
export const supabaseConfigured = () =>
  Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
export async function supabaseServer() {
  if (!supabaseConfigured()) return null;
  const cookieStore = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (items) => {
          try {
            items.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            /* Server components cannot set cookies. */
          }
        },
      },
    },
  );
}
export async function getUser() {
  const supabase = await supabaseServer();
  if (!supabase) return null;
  const { data } = await supabase.auth.getUser();
  return data.user;
}
export async function requireUser() {
  const user = await getUser();
  if (!user)
    throw new ApiError(
      supabaseConfigured()
        ? "Sign in to access your workspace."
        : "Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.",
      401,
    );
  return user;
}
export async function db() {
  const supabase = await supabaseServer();
  if (!supabase) throw new ApiError("Supabase is not configured.", 503);
  return supabase;
}
export async function owned(table: string, id: string) {
  const supabase = await db();
  const { data, error } = await supabase
    .from(table)
    .select("*")
    .eq("id", id)
    .single();
  if (error || !data)
    throw new ApiError("Resource not found or access denied.", 404);
  return data;
}
