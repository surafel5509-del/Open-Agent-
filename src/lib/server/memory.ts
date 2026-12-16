import { db } from "@/lib/supabase/server";
import { tables } from "./database";
import { bounded } from "./security";
export async function retrieveMemories(
  userId: string,
  projectId?: string,
  query?: string,
) {
  const supabase = await db();
  let request = supabase
    .from(tables.memories)
    .select("id,title,content,kind,project_id")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(8);
  if (projectId)
    request = request.or(`project_id.eq.${projectId},project_id.is.null`);
  if (query) {
    const term = query
      .replace(/[^a-zA-Z0-9 _-]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 3)
      .slice(0, 3)
      .join(" ");
    if (term)
      request = request.or(`title.ilike.%${term}%,content.ilike.%${term}%`);
  }
  const { data } = await request;
  return data || [];
}
export function memoryContext(memories: { title: string; content: string }[]) {
  return memories
    .map((m) => `- ${m.title}: ${bounded(m.content, 600)}`)
    .join("\n");
}
export async function summarizeConversation(
  messages: { role: string; content: string }[],
) {
  return messages
    .slice(-12)
    .map((m) => `${m.role}: ${bounded(m.content, 500)}`)
    .join("\n");
}
