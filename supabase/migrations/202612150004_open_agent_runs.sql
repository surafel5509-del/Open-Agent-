-- Durable agent checkpoints let long tasks resume across requests and browser refreshes.
-- The conversation already has user ownership and RLS, so the run inherits those protections.
alter table public.oa_conversations
  add column if not exists agent_run jsonb not null default '{}'::jsonb;
