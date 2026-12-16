import { db } from "@/lib/supabase/server";
import { ApiError } from "./security";
export const tables = {
  profiles: "oa_profiles",
  conversations: "oa_conversations",
  messages: "oa_messages",
  projects: "oa_projects",
  members: "oa_project_members",
  providers: "oa_provider_connections",
  github: "oa_github_connections",
  repositories: "oa_project_repositories",
  branches: "oa_project_branches",
  sandboxes: "oa_sandbox_sessions",
  tasks: "oa_agent_tasks",
  events: "oa_agent_events",
  memories: "oa_memories",
  embeddings: "oa_memory_embeddings",
  settings: "oa_user_settings",
  mcp: "oa_mcp_connections",
} as const;
export async function listRows<T = Record<string, unknown>>(
  table: string,
  options: {
    select?: string;
    order?: string;
    limit?: number;
    eq?: Record<string, string>;
  } = {},
) {
  const supabase = await db();
  let query = supabase
    .from(table)
    .select(options.select || "*")
    .order(options.order || "created_at", { ascending: false })
    .limit(options.limit || 100);
  for (const [key, value] of Object.entries(options.eq || {}))
    query = query.eq(key, value);
  const { data, error } = await query;
  if (error) throw new ApiError(error.message, 500);
  return (data || []) as T[];
}
export async function insertRow(
  table: string,
  values: Record<string, unknown>,
) {
  const supabase = await db();
  const { data, error } = await supabase
    .from(table)
    .insert(values)
    .select()
    .single();
  if (error) throw new ApiError(error.message, 500);
  return data;
}
export async function updateRow(
  table: string,
  id: string,
  values: Record<string, unknown>,
) {
  const supabase = await db();
  const { data, error } = await supabase
    .from(table)
    .update(values)
    .eq("id", id)
    .select()
    .single();
  if (error) throw new ApiError(error.message, 500);
  return data;
}
export async function deleteRow(table: string, id: string) {
  const supabase = await db();
  const { error } = await supabase.from(table).delete().eq("id", id);
  if (error) throw new ApiError(error.message, 500);
}
export async function event(
  userId: string,
  agent: string,
  type: string,
  message: string,
  options: {
    projectId?: string;
    conversationId?: string;
    status?: string;
    metadata?: Record<string, unknown>;
  } = {},
) {
  try {
    return await insertRow(tables.events, {
      user_id: userId,
      agent,
      type,
      message,
      status: options.status || "completed",
      project_id: options.projectId,
      conversation_id: options.conversationId,
      metadata: options.metadata || {},
    });
  } catch (error) {
    console.error(
      "[activity]",
      error instanceof Error ? error.message : "write failed",
    );
  }
}
