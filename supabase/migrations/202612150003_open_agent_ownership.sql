-- Fix ownership checks shared across tables with different column sets.
-- PostgreSQL can evaluate NEW.field references even when a TG_TABLE_NAME guard
-- is false, so optional foreign keys must be read from JSON instead.
create or replace function public.oa_check_ownership() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  row_data jsonb := to_jsonb(new);
  v_project_id uuid := nullif(row_data->>'project_id', '')::uuid;
  v_conversation_id uuid := nullif(row_data->>'conversation_id', '')::uuid;
  v_repository_id uuid := nullif(row_data->>'repository_id', '')::uuid;
  v_memory_id uuid := nullif(row_data->>'memory_id', '')::uuid;
begin
  if TG_TABLE_NAME in ('oa_conversations','oa_sandbox_sessions','oa_agent_tasks','oa_agent_events','oa_memories','oa_project_repositories','oa_project_members') and v_project_id is not null then
    if not exists(select 1 from public.oa_projects p where p.id = v_project_id and p.user_id = new.user_id) then
      raise exception 'Project ownership mismatch';
    end if;
  end if;
  if TG_TABLE_NAME in ('oa_messages','oa_agent_tasks','oa_agent_events') and v_conversation_id is not null then
    if not exists(select 1 from public.oa_conversations c where c.id = v_conversation_id and c.user_id = new.user_id) then
      raise exception 'Conversation ownership mismatch';
    end if;
  end if;
  if TG_TABLE_NAME = 'oa_project_branches' and not exists(select 1 from public.oa_project_repositories r where r.id = v_repository_id and r.user_id = new.user_id) then
    raise exception 'Repository ownership mismatch';
  end if;
  if TG_TABLE_NAME = 'oa_memory_embeddings' and not exists(select 1 from public.oa_memories m where m.id = v_memory_id and m.user_id = new.user_id) then
    raise exception 'Memory ownership mismatch';
  end if;
  return new;
end $$;
revoke all on function public.oa_check_ownership() from public;
