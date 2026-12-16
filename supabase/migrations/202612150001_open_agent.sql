-- Open Agent AI. All objects are namespaced to coexist with existing applications.
create extension if not exists pgcrypto with schema extensions;
create extension if not exists vector with schema extensions;

create table if not exists public.oa_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text, avatar_url text, bio text, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.oa_user_settings (
  id uuid primary key default gen_random_uuid(), user_id uuid not null unique references auth.users(id) on delete cascade,
  theme text not null default 'dark', editor_font_size integer not null default 14 check (editor_font_size between 10 and 24),
  auto_save boolean not null default true, telemetry boolean not null default false, default_model text, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.oa_projects (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
  name text not null, description text, repo_full_name text, branch text, summary text, languages text[] default '{}', frameworks text[] default '{}',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.oa_project_members (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid not null references public.oa_projects(id) on delete cascade, member_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'viewer' check (role in ('owner','editor','viewer')), created_at timestamptz not null default now(), unique(project_id,member_id)
);
create table if not exists public.oa_conversations (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid references public.oa_projects(id) on delete set null, title text not null default 'New conversation',
  model_id text, provider text, connection_id uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.oa_messages (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
  conversation_id uuid not null references public.oa_conversations(id) on delete cascade, role text not null check (role in ('user','assistant','system','tool')),
  content text not null, metadata jsonb not null default '{}', created_at timestamptz not null default now()
);
create table if not exists public.oa_provider_connections (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('openrouter','google','groq','cerebras','openai','anthropic','custom')), name text not null,
  base_url text, encrypted_key text not null, key_hint text, status text not null default 'disconnected', last_tested_at timestamptz, error_message text,
  catalog jsonb not null default '[]', catalog_updated_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.oa_github_connections (
  id uuid primary key default gen_random_uuid(), user_id uuid not null unique references auth.users(id) on delete cascade,
  username text, encrypted_key text not null, key_hint text, status text not null default 'disconnected', last_tested_at timestamptz, error_message text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.oa_project_repositories (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid not null references public.oa_projects(id) on delete cascade, repo_full_name text not null, default_branch text not null default 'main',
  private boolean not null default false, clone_url text, created_at timestamptz not null default now(), unique(project_id,repo_full_name)
);
create table if not exists public.oa_project_branches (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
  repository_id uuid not null references public.oa_project_repositories(id) on delete cascade, name text not null, is_default boolean not null default false,
  created_at timestamptz not null default now(), unique(repository_id,name)
);
create table if not exists public.oa_sandbox_sessions (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid not null references public.oa_projects(id) on delete cascade, sandbox_id text not null, status text not null default 'starting',
  workspace_path text not null default '/workspace', last_activity_at timestamptz not null default now(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(project_id)
);
create table if not exists public.oa_agent_tasks (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid references public.oa_projects(id) on delete set null, conversation_id uuid references public.oa_conversations(id) on delete set null,
  agent text not null, title text not null, status text not null default 'pending', result jsonb not null default '{}', created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.oa_agent_events (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid references public.oa_projects(id) on delete set null, conversation_id uuid references public.oa_conversations(id) on delete set null,
  agent text not null default 'Orchestrator', type text not null default 'info', message text not null, status text not null default 'completed',
  metadata jsonb not null default '{}', created_at timestamptz not null default now()
);
create table if not exists public.oa_memories (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid references public.oa_projects(id) on delete cascade, title text not null, content text not null, kind text not null default 'decision',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.oa_memory_embeddings (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
  memory_id uuid not null references public.oa_memories(id) on delete cascade, embedding extensions.vector(1536), created_at timestamptz not null default now(), unique(memory_id)
);
create table if not exists public.oa_mcp_connections (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
  name text not null, url text not null, type text not null default 'custom', enabled boolean not null default false,
  enabled_tools text[] not null default '{}', available_tools text[] not null default '{}', encrypted_key text, status text not null default 'disconnected', error_message text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

-- RLS for every user-owned table. The application never trusts client-supplied ownership.
alter table public.oa_profiles enable row level security;
alter table public.oa_user_settings enable row level security;
alter table public.oa_projects enable row level security;
alter table public.oa_project_members enable row level security;
alter table public.oa_conversations enable row level security;
alter table public.oa_messages enable row level security;
alter table public.oa_provider_connections enable row level security;
alter table public.oa_github_connections enable row level security;
alter table public.oa_project_repositories enable row level security;
alter table public.oa_project_branches enable row level security;
alter table public.oa_sandbox_sessions enable row level security;
alter table public.oa_agent_tasks enable row level security;
alter table public.oa_agent_events enable row level security;
alter table public.oa_memories enable row level security;
alter table public.oa_memory_embeddings enable row level security;
alter table public.oa_mcp_connections enable row level security;

do $$ declare t text; begin
  foreach t in array array['oa_user_settings','oa_projects','oa_project_members','oa_conversations','oa_messages','oa_provider_connections','oa_github_connections','oa_project_repositories','oa_project_branches','oa_sandbox_sessions','oa_agent_tasks','oa_agent_events','oa_memories','oa_memory_embeddings','oa_mcp_connections'] loop
    execute format('drop policy if exists oa_owner_select on public.%I',t);
    execute format('drop policy if exists oa_owner_insert on public.%I',t);
    execute format('drop policy if exists oa_owner_update on public.%I',t);
    execute format('drop policy if exists oa_owner_delete on public.%I',t);
    execute format('create policy oa_owner_select on public.%I for select to authenticated using (auth.uid() = user_id)',t);
    execute format('create policy oa_owner_insert on public.%I for insert to authenticated with check (auth.uid() = user_id)',t);
    execute format('create policy oa_owner_update on public.%I for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id)',t);
    execute format('create policy oa_owner_delete on public.%I for delete to authenticated using (auth.uid() = user_id)',t);
  end loop;
end $$;
drop policy if exists oa_profile_select on public.oa_profiles;
drop policy if exists oa_profile_insert on public.oa_profiles;
drop policy if exists oa_profile_update on public.oa_profiles;
create policy oa_profile_select on public.oa_profiles for select to authenticated using (auth.uid() = id);
create policy oa_profile_insert on public.oa_profiles for insert to authenticated with check (auth.uid() = id);
create policy oa_profile_update on public.oa_profiles for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

-- Foreign ownership checks prevent linking a project/conversation/sandbox to another user's resources.
create or replace function public.oa_check_ownership() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if TG_TABLE_NAME in ('oa_conversations','oa_sandbox_sessions','oa_agent_tasks','oa_agent_events','oa_memories','oa_project_repositories','oa_project_members') and new.project_id is not null then
    if not exists(select 1 from public.oa_projects p where p.id = new.project_id and p.user_id = new.user_id) then raise exception 'Project ownership mismatch'; end if;
  end if;
  if TG_TABLE_NAME in ('oa_messages','oa_agent_tasks','oa_agent_events') and new.conversation_id is not null then
    if not exists(select 1 from public.oa_conversations c where c.id = new.conversation_id and c.user_id = new.user_id) then raise exception 'Conversation ownership mismatch'; end if;
  end if;
  if TG_TABLE_NAME = 'oa_project_branches' and not exists(select 1 from public.oa_project_repositories r where r.id = new.repository_id and r.user_id = new.user_id) then raise exception 'Repository ownership mismatch'; end if;
  if TG_TABLE_NAME = 'oa_memory_embeddings' and not exists(select 1 from public.oa_memories m where m.id = new.memory_id and m.user_id = new.user_id) then raise exception 'Memory ownership mismatch'; end if;
  return new;
end $$;
revoke all on function public.oa_check_ownership() from public;
do $$ declare t text; begin
  foreach t in array array['oa_conversations','oa_messages','oa_sandbox_sessions','oa_agent_tasks','oa_agent_events','oa_memories','oa_project_repositories','oa_project_members','oa_project_branches','oa_memory_embeddings'] loop
    execute format('drop trigger if exists oa_ownership on public.%I',t);
    execute format('create trigger oa_ownership before insert or update on public.%I for each row execute function public.oa_check_ownership()',t);
  end loop;
end $$;

create or replace function public.oa_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.oa_profiles(id,display_name) values (new.id,coalesce(new.raw_user_meta_data->>'full_name','')) on conflict (id) do nothing;
  insert into public.oa_user_settings(user_id) values (new.id) on conflict (user_id) do nothing;
  return new;
end $$;
revoke all on function public.oa_new_user() from public;
drop trigger if exists oa_new_user on auth.users;
create trigger oa_new_user after insert on auth.users for each row execute function public.oa_new_user();

create index if not exists oa_messages_conversation_idx on public.oa_messages(conversation_id,created_at);
create index if not exists oa_events_user_idx on public.oa_agent_events(user_id,created_at desc);
create index if not exists oa_memories_user_idx on public.oa_memories(user_id,created_at desc);
create index if not exists oa_projects_user_idx on public.oa_projects(user_id,updated_at desc);
grant select,insert,update,delete on public.oa_profiles,public.oa_user_settings,public.oa_projects,public.oa_project_members,public.oa_conversations,public.oa_messages,public.oa_provider_connections,public.oa_github_connections,public.oa_project_repositories,public.oa_project_branches,public.oa_sandbox_sessions,public.oa_agent_tasks,public.oa_agent_events,public.oa_memories,public.oa_memory_embeddings,public.oa_mcp_connections to authenticated;
