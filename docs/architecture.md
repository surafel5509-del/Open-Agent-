# Open Agent AI implementation plan

## Architecture

- Next.js App Router, React, TypeScript, Tailwind CSS v4 and shadcn-style Radix primitives.
- Public product/workspace preview at `/`; authenticated application at `/dashboard`, `/chat`, `/workspace`, `/projects`, `/settings/*`, `/memory`, `/activity`.
- Supabase Auth cookie sessions via `@supabase/ssr`; authorization is enforced on server routes and by PostgreSQL RLS. Browser reads are limited to public data. Application tables are prefixed `oa_` to coexist safely with existing Supabase projects.
- Server-only modular services: authentication, database, encryption, providers/model catalog, GitHub, Daytona, MCP, memory, project, file and execution, and agent orchestration.
- User-owned secrets are AES-256-GCM encrypted on the server. Provider/GitHub tokens are never returned by application APIs. No service-role key is used by application code.
- AI SDK streaming (`streamText`, `tool`, `stepCountIs`) with bounded, explicit model selection and tool calls. The selected model is never silently changed. Live OpenRouter metadata determines free/paid status; unknown prices are not labeled free.
- Daytona runs untrusted commands in per-project cloud sandboxes. GitHub operations and destructive Git commands require explicit review/confirmation. MCP tools are explicitly enabled and destructive tools are blocked by default.

## Phases

1. Foundation and professional responsive workspace UI, navigation, reusable primitives and accessible dialogs.
2. Supabase auth (sign up/in/out, verification, recovery/reset), cookie middleware, namespaced migrations and RLS.
3. Encrypted provider management and live model discovery with verified prices and filters.
4. Streaming chat, conversation selection, history, regeneration and per-conversation models.
5. GitHub PAT, repository/branch selectors and project context.
6. Daytona lifecycle, clone/inspect and isolated shell/Python/JavaScript/TypeScript execution.
7. Monaco editor, file explorer/tabs, terminal, output, Git changes and diff review.
8. Bounded orchestrator with specialist roles and tool execution timeline.
9. MCP connection/tool management and allowlisting.
10. Project memories, summaries and retrieval.
11. Git status/diff, commit/push confirmation and safe branch operations.
12. Unit/security tests, build and TypeScript checks, deployment and setup documentation.

## Security boundaries

- Every mutation derives user identity from the Supabase session. User/project IDs are validated and ownership checked with RLS. No plaintext credentials in browser storage.
- All provider URLs are HTTPS, and custom hosts/redirects are checked to prevent private-network SSRF. Provider secrets are sent only to their configured service.
- API rate limits, bounded input/output, timeouts and explicit errors; live services are never represented as connected without verification.
- Sandbox resources and timeouts are bounded. Commands are never run on the Next.js host. Git push and commits are separate explicit user actions, not agent tools.

## Configuration and limitations

See the README for environment variables. External integrations require valid user/provider credentials. The supplied Daytona credential was not stored in Git; rotate it because it was shared in chat. The connected Supabase project is shared: only `oa_*` tables and namespaced functions are created. Email redirect configuration and live end-to-end tests require the deployment URL and user credentials.
