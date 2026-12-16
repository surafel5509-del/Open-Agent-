alter table public.oa_user_settings add column if not exists daytona_key text;
alter table public.oa_mcp_connections add column if not exists allow_destructive boolean not null default false;
alter table public.oa_conversations add column if not exists model_pricing text;
