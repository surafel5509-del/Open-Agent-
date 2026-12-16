# Open Agent AI

A professional, browser-based autonomous software engineering workspace built with Next.js, TypeScript, React, Tailwind CSS, shadcn-style Radix primitives, Supabase, Vercel AI SDK, Daytona, GitHub, Monaco, and MCP.

## What works

- Responsive dark workspace, conversation history, projects, memory, usage/activity, and settings pages.
- Supabase email/password authentication, email verification, password recovery/reset, cookie sessions, protected application routes, and profile/settings management.
- Namespaced PostgreSQL tables (`oa_*`) with Row Level Security and ownership triggers; safe to install alongside an existing Supabase application.
- AES-256-GCM encryption for provider, GitHub, Daytona, and MCP credentials. Plaintext secrets are never returned by application APIs or stored in browser local storage.
- OpenRouter, Google Gemini, Groq, Cerebras, OpenAI, Anthropic, and custom OpenAI-compatible provider connections. Model catalogs are fetched live; free status requires explicit pricing metadata. Unknown pricing is never labeled free.
- Streaming AI chat with checkpointed autonomous rounds, selected-model persistence, file attachments, Markdown/code rendering, regeneration, and stop/resume controls. Unfinished runs continue automatically while the workspace is open and resume after refresh.
- GitHub PAT connection, repository search/selection, branch selection/creation, and project context.
- Automatic Daytona provisioning/reconnection when file or command tools need it, repository clone/inspection, shell/Python/JavaScript/TypeScript execution, file create/read/edit/delete, Monaco tabs, terminal output, Git status/diff, and explicit commit/push review.
- Checkpointed autonomous orchestrator with coding, research, debugging, testing, browser, project manager, and memory specialist roles. Live file-operation, installation, testing, pass/fail, and scaling/skeleton animations reflect real events. MCP tools are explicitly enabled; destructive tools are blocked unless authorized.
- Persistent project memories and bounded conversation context retrieval.

## Quick start

Requirements: Node.js 22+ and npm.

```bash
npm install
cp .env.example .env.local
# Fill in the Supabase URL and publishable/anon key.
# Generate ENCRYPTION_KEY with: openssl rand -hex 32
npm run dev
```

Open `http://localhost:3000`. The root is a public, clearly labeled preview workspace. `/dashboard`, `/chat`, `/workspace`, `/projects`, `/settings/*`, `/memory`, and `/activity` are protected when Supabase is configured. `/landing` is the product landing page.

## Environment variables

| Variable                        | Required            | Purpose                                                                                                   |
| ------------------------------- | ------------------- | --------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`      | Yes for auth/data   | Supabase project URL                                                                                      |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes for auth/data   | Supabase publishable or anon key; never a service-role key                                                |
| `NEXT_PUBLIC_APP_URL`           | Recommended         | Canonical origin for redirects and provider attribution                                                   |
| `ENCRYPTION_KEY`                | Yes for connections | 32-byte hex key: `openssl rand -hex 32`. Back it up securely; changing it invalidates stored credentials. |
| `DAYTONA_API_KEY`               | Optional            | Organization-level Daytona key; users can save their own key in Settings. Personal keys take precedence.  |
| `DAYTONA_API_URL`               | Optional            | Defaults to `https://app.daytona.io/api`                                                                  |
| `SANDBOX_TIMEOUT`               | Optional            | Maximum command timeout in seconds (default 120)                                                          |
| `CRON_SECRET`                   | Optional            | Reserved for future scheduled cleanup integration                                                         |

Never put service-role keys in `NEXT_PUBLIC_*`, browser storage, or Git. The application does not require a service-role key.

## Supabase setup

1. Create/select a Supabase project and copy its URL and publishable/anon key.
2. Apply migrations from `supabase/migrations/` through the Supabase CLI or SQL editor. They are idempotent and namespaced `oa_*` to avoid existing table collisions.
3. In Supabase Auth settings, enable email/password signup and email confirmation. Set the site URL to your deployment origin and add redirect URLs for `/auth/callback` and `/auth/callback?next=/reset-password` (including `http://localhost:3000/**` for development).
4. Configure SMTP for production email delivery if needed.
5. RLS is enabled on all 16 application tables. The API derives user identity from the authenticated session, never from client-supplied IDs.

The connected development project used during implementation is `jalsglwgpibndemurkmv` (`my-ai-phone`). Only namespaced `oa_*` tables/functions were created; existing public tables were not modified. The local public key and encryption key are stored in gitignored `.env.local`.

## Provider setup

Open **Settings → AI Providers** and add your own key. OpenRouter keys are verified using the official `GET /api/v1/key` endpoint. Model catalogs use the official provider `/models` endpoints; OpenRouter pricing is evaluated from live prompt/completion/request metadata. The model selector defaults to **Free**. Unknown pricing is shown as **Unknown**, not free. Free availability and rate limits can change; there is no unlimited-free promise or silent paid fallback.

## GitHub setup

Open **Settings → GitHub** and add a fine-grained personal access token. Request only repository access you need:

- **Metadata: Read**
- **Contents: Read and Write** if modification/pushing is enabled

Select a repository with **Repo**, then select/create a branch. A project is created for that repository/branch context. GitHub App/OAuth can be added through the GitHub service adapter.

## Daytona setup

The supplied Daytona key was placed only in gitignored `.env.local` and is **not committed**. Because it was shared in chat, rotate it and replace the local/deployment environment value. The key is configured but not claimed as verified; live sandbox creation requires network access and a valid Daytona account/quota.

The current official Daytona documentation recommends `@daytona/sdk@0` for the API used here. The installed version is **0.240.0** (the renamed `@daytonaio/sdk` package is not used). Sandboxes use a pinned `node:22-bookworm` image, 2 vCPU, 4 GiB RAM, 10 GiB disk, 60-minute auto-stop, and 7-day auto-archive. Agent commands are asynchronous, default to 120 seconds, and can run up to an hour; the workspace polls them and checkpoints progress. The editor’s synchronous command API remains bounded to 120 seconds by default. No untrusted code runs on the Next.js server.

## MCP setup

Open **Settings → MCP Servers** and add a hosted HTTPS Streamable HTTP/SSE endpoint. GitHub, Playwright, Context7, Filesystem, Fetch, Supabase, and custom integrations use the same adapter. Local stdio servers must be exposed through a trusted hosted endpoint; private-network URLs are blocked to prevent SSRF. Tools are disabled by default. Destructive tool names are blocked unless explicitly authorized.

## Git safety

- Agent tools cannot commit or push.
- The editor shows Git status and diffs, including untracked file diffs.
- Commit requires a message, selected files, and explicit review confirmation.
- Push requires explicit review confirmation, fetches remote changes, checks for remote-ahead commits, and uses `--no-force`.
- Pull uses `--ff-only`; conflicts are reported rather than force-merged.

## Tests and checks

```bash
npm test
npm run typecheck
npm run lint
npm run build
# With the dev server running on port 3000:
npm run smoke
npm run smoke:chat
```

Unit and route tests cover credential encryption/tampering, private-network blocking, path traversal, branch/repository validation, shell quoting, live catalog normalization, verified free pricing, authenticated chat errors, streaming/retries, autonomous rounds/checkpoints, automatic Daytona provisioning, command polling, and the actual OpenRouter SDK tool loop against a deterministic HTTP fixture. Embedded PostgreSQL tests execute the Supabase migrations and verify conversation/message persistence, RLS, and cross-user ownership checks across all trigger tables. The chat browser smoke uses a local test identity and mocked API responses to exercise empty HTTP errors, preserved prompts, partial responses, non-duplicating retries, live animations, and automatic continuation. The Supabase migrations were applied and RLS/policy counts were inspected on the connected project. Live provider/GitHub/Daytona end-to-end calls require valid user credentials and network access; they are not simulated.

## Deployment

Deploy to Vercel as a Next.js application. Set all required environment variables in Vercel, apply the Supabase migration, and configure Supabase Auth redirect URLs for the production and preview origins. Use a durable distributed rate limiter in a multi-instance production deployment; the included per-process limiter is suitable for development and small deployments. The Monaco assets are self-hosted and copied by `postinstall` into ignored `public/monaco/`.

## Architecture

See `docs/architecture.md`. Services are separated into authentication/database, security/encryption, provider/model discovery, GitHub, Daytona, MCP, memory, and orchestration modules. The API enforces session authentication, ownership, Zod validation, rate limits, timeouts, and safe errors.
