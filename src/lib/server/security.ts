import { z } from "zod";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

export class ApiError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
    this.name = "ApiError";
  }
}
export function assert(
  condition: unknown,
  message: string,
  status = 400,
): asserts condition {
  if (!condition) throw new ApiError(message, status);
}
export const idSchema = z.string().uuid();
export const slugSchema = z
  .string()
  .min(1)
  .max(150)
  .regex(/^[a-zA-Z0-9_.-]+$/);
export const branchSchema = z
  .string()
  .min(1)
  .max(255)
  .regex(
    /^(?!-)(?!.*\.\.)(?!.*\/\/)(?!.*\/@\{)(?!.*[~^:?*\[\\\s])[a-zA-Z0-9_./@+-]+$/,
  );
export const repoSchema = z
  .string()
  .regex(/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/)
  .max(200)
  .refine(
    (value) => value.split("/").every((part) => part !== "." && part !== ".."),
    "Invalid repository path",
  );
export function safePath(path: string) {
  if (
    !path ||
    path.length > 500 ||
    path.startsWith("/") ||
    path.includes("\\") ||
    path.includes("\0") ||
    path
      .split("/")
      .some(
        (p) =>
          p === ".." || p === ".git" || p === ".env" || p.startsWith(".env."),
      )
  )
    throw new ApiError("Unsafe or secret file path.");
  return path;
}
export function shellQuote(value: string) {
  return `'${value.replace(/'/g, `'"'"'`)}'`;
}
export function assertAgentCommand(command: string) {
  const normalized = command.replace(/\\\r?\n/g, " ").replace(/['"`]/g, "");
  if (
    /(^|[\s;&|])git\b[^;&|\n]*\b(commit|push|reset|clean|rebase|merge|cherry-pick|filter-branch|restore)\b/i.test(
      normalized,
    ) ||
    /(^|[\s;&|])git\s+checkout\s+--/i.test(normalized) ||
    /\bgh\b[^;&|\n]*\bpr\s+merge\b/i.test(normalized)
  )
    throw new ApiError(
      "Git commit, push, and destructive Git commands require explicit user authorization in the Git review panel.",
    );
  if (
    /(^|[\s;&|])(sudo|su)\b|\brm\s+(-[a-z]*r[a-z]*f[a-z]*\s+)?\/(\s|$)|\bcurl\b[^\n]*\|\s*(sh|bash)\b/i.test(
      normalized,
    )
  )
    throw new ApiError(
      "This command is not permitted for the agent. Run it manually only if you understand the risk.",
    );
}
export function bounded(value: string, max = 30000) {
  return value.length > max
    ? `${value.slice(0, max)}\n[output truncated]`
    : value;
}
export async function safeUrl(value: string, allowLocal = false) {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password)
    throw new ApiError("Use a public HTTPS URL without embedded credentials.");
  if (url.port && url.port !== "443")
    throw new ApiError("Only HTTPS port 443 is permitted.");
  const host = url.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  )
    throw new ApiError("Private network hosts are not permitted.");
  if (isIP(host)) {
    if (isPrivate(host))
      throw new ApiError("Private network addresses are not permitted.");
  } else if (!allowLocal) {
    const records = await lookup(host, { all: true });
    if (!records.length || records.some((r) => isPrivate(r.address)))
      throw new ApiError("Private network addresses are not permitted.");
  }
  return url.toString().replace(/\/$/, "");
}
export function isPrivate(ip: string) {
  if (ip.includes(":")) {
    const s = ip.toLowerCase();
    return (
      s === "::" ||
      s === "::1" ||
      s.startsWith("fc") ||
      s.startsWith("fd") ||
      s.startsWith("fe80") ||
      s.startsWith("::ffff:")
    );
  }
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 198 && (b === 18 || b === 19))
  );
}
const buckets = new Map<string, { count: number; reset: number }>();
export function rateLimit(key: string, limit = 40, windowMs = 60000) {
  const now = Date.now();
  if (buckets.size > 10000)
    for (const [k, v] of buckets) if (v.reset < now) buckets.delete(k);
  let b = buckets.get(key);
  if (!b || b.reset < now) {
    b = { count: 0, reset: now + windowMs };
    buckets.set(key, b);
  }
  b.count++;
  if (b.count > limit)
    throw new ApiError("Too many requests. Please wait a moment.", 429);
}
export async function remoteFetch(
  url: string,
  init: RequestInit = {},
  timeout = 15000,
) {
  const response = await fetch(url, {
    ...init,
    redirect: "error",
    signal: AbortSignal.timeout(timeout),
    cache: "no-store",
  });
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    let message = "";
    try {
      const data = JSON.parse(body);
      message =
        typeof data?.error === "string"
          ? data.error
          : data?.error?.message || data?.message || "";
    } catch {
      /* ignore non-JSON upstream errors */
    }
    if (typeof message !== "string") message = "";
    message = message
      .replace(
        /(sk-[A-Za-z0-9_-]+|dtn_[A-Za-z0-9_-]+|gh[pousr]_[A-Za-z0-9_]+)/g,
        "[redacted]",
      )
      .replace(/<[^>]+>/g, " ")
      .trim()
      .slice(0, 400);
    if (response.status === 429)
      message =
        "The provider rate limit was reached. Wait and retry, or choose another verified model.";
    if (response.status === 401 || response.status === 403)
      message =
        message ||
        "The provider rejected the API key. Reconnect it in Settings.";
    if (response.status >= 500)
      message = "The provider is temporarily unavailable. Retry in a moment.";
    throw new ApiError(
      message || `Upstream request failed (${response.status}).`,
      [401, 403, 404, 408, 429, 502, 503, 504].includes(response.status)
        ? response.status
        : 502,
    );
  }
  return response;
}
export function publicError(error: unknown) {
  if (error instanceof z.ZodError)
    return {
      error: error.issues
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; "),
      status: 400,
    };
  if (error instanceof ApiError)
    return { error: error.message, status: error.status };
  if (error instanceof Error) {
    console.error(
      "[open-agent]",
      error.name,
      error.message.replace(
        /(sk-[A-Za-z0-9_-]+|dtn_[A-Za-z0-9_-]+|gh[pousr]_[A-Za-z0-9_]+)/g,
        "[redacted]",
      ),
    );
    if (/fetch failed|ENOTFOUND|ECONN|certificate|network/i.test(error.message))
      return {
        error:
          "The external service could not be reached. Retry or check your provider connection in Settings.",
        status: 502,
      };
    if (/timeout|timed out|aborted/i.test(error.message))
      return {
        error:
          "The external service timed out. Please retry or choose another model.",
        status: 504,
      };
  }
  return {
    error: "An unexpected server error occurred. Please try again.",
    status: 500,
  };
}
