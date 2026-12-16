import type { Model, ProviderId } from "@/lib/types";
import type { ChatEvent } from "@/lib/chat-stream";
import { ApiError } from "./security";

export function toolSupport(
  model: Pick<Model, "id" | "capabilities">,
  provider: ProviderId,
) {
  if (model.capabilities?.includes("Tools")) return true;
  if (provider === "openrouter" || provider === "custom") return false;
  if (provider === "openai")
    return /(^|\/)(gpt-[345]|chatgpt|o[134])/.test(model.id);
  if (provider === "anthropic") return /claude/i.test(model.id);
  if (provider === "google") return /gemini/i.test(model.id);
  return false;
}

export function validCatalog(value: unknown): value is Model[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every(
      (item) =>
        item &&
        typeof item === "object" &&
        typeof item.id === "string" &&
        item.id.length > 0,
    )
  );
}

export async function resolveChatModel(
  connection: {
    id: string;
    provider: ProviderId;
    key: string;
    base_url?: string;
    catalog?: unknown;
    catalog_updated_at?: string | null;
  },
  modelId: string,
  pricing: Model["pricing"] | undefined,
  discover: (
    provider: ProviderId,
    key: string,
    baseUrl?: string,
    connectionId?: string,
  ) => Promise<Model[]>,
  save: (models: Model[]) => Promise<unknown>,
  now = Date.now(),
) {
  let models = validCatalog(connection.catalog) ? connection.catalog : [];
  const updated = connection.catalog_updated_at
    ? new Date(connection.catalog_updated_at).getTime()
    : 0;
  const stale =
    !updated || !Number.isFinite(updated) || now - updated >= 300_000;
  let notice = "";
  if (stale || !models.length) {
    try {
      const discovered = await discover(
        connection.provider,
        connection.key,
        connection.base_url,
        connection.id,
      );
      if (!validCatalog(discovered))
        throw new ApiError(
          "The provider returned an empty model catalog.",
          502,
        );
      models = discovered;
      try {
        await save(discovered);
      } catch (error) {
        console.error(
          "[catalog] Cache update failed:",
          providerErrorMessage(error),
        );
      }
    } catch (error) {
      if (!models.length)
        throw new ApiError(
          `Model discovery is unavailable. ${providerErrorMessage(error)} Refresh the catalog in Settings or retry.`,
          503,
        );
      notice =
        "Live model discovery is temporarily unavailable. Using the selected model from the saved catalog; availability and pricing may have changed.";
    }
  }
  const selected = models.find((model) => model.id === modelId);
  if (!selected)
    throw new ApiError(
      "The selected model is no longer in the provider catalog. Refresh the catalog and choose another model.",
      400,
    );
  if (selected.availability === "unavailable")
    throw new ApiError(
      "This model is currently unavailable. Select another model.",
      503,
    );
  if (pricing === "free" && selected.pricing !== "free")
    throw new ApiError(
      "This model is no longer verified as free. Select another verified free model or explicitly choose it under Paid.",
      400,
    );
  if (pricing === "paid" && selected.pricing === "free")
    throw new ApiError(
      "The selected model’s pricing has changed to free. Reselect it to continue.",
      400,
    );
  return { model: selected, notice };
}

function redact(message: string) {
  return message
    .replace(
      /(sk-[A-Za-z0-9_-]+|dtn_[A-Za-z0-9_-]+|gh[pousr]_[A-Za-z0-9_]+|Bearer\s+[A-Za-z0-9._~-]+)/gi,
      "[redacted]",
    )
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 450);
}

function errorText(error: unknown): string {
  if (typeof error === "string") return error;
  if (!error || typeof error !== "object") return "";
  const item = error as Record<string, unknown>;
  const nested =
    item.error && typeof item.error === "object"
      ? (item.error as Record<string, unknown>)
      : undefined;
  const metadata = (nested?.metadata || item.metadata) as
    Record<string, unknown> | undefined;
  return [
    item.message,
    nested?.message,
    metadata?.raw,
    item.responseBody,
    item.cause && errorText(item.cause),
  ]
    .filter((value): value is string => typeof value === "string")
    .join(" ");
}

export function toolCallingRejected(error: unknown) {
  const text = errorText(error);
  return (
    /tool|function.call/i.test(text) &&
    /not support|unsupported|no endpoints|not available|not allowed|not permitted|not implemented|unrecognized|unknown parameter|not recognized|invalid|not found/i.test(
      text,
    )
  );
}

export function providerErrorMessage(error: unknown): string {
  if (typeof error === "string") {
    if (toolCallingRejected(error))
      return "The model rejected tool calling. Try a model that advertises Tools, or retry without tools if available.";
    if (/fetch failed|network|ECONN|ENOTFOUND/i.test(error))
      return "The AI provider could not be reached. Retry or check your provider connection in Settings.";
    if (/timeout|timed out|aborted/i.test(error))
      return "The model timed out. Retry, or choose another verified model.";
    return redact(error) || "The AI provider returned an error.";
  }
  if (!error || typeof error !== "object")
    return "The AI provider returned an error. Try another verified model.";
  const item = error as Record<string, unknown>;
  const status = Number(item.statusCode ?? item.status ?? item.code ?? 0);
  const message = typeof item.message === "string" ? redact(item.message) : "";
  const nested =
    item.error && typeof item.error === "object"
      ? (item.error as Record<string, unknown>)
      : undefined;
  const nestedStatus = Number(nested?.code ?? nested?.status ?? 0);
  const detail =
    nested && typeof nested.message === "string" ? redact(nested.message) : "";
  const effectiveStatus = status || nestedStatus;
  if (toolCallingRejected(error))
    return `The model rejected tool calling. Try a model that advertises Tools, or retry without tools if available. ${detail || message}`.trim();
  if (
    effectiveStatus === 401 ||
    /invalid (api key|authentication)|unauthorized/i.test(message || detail)
  )
    return "The provider rejected your API key. Reconnect or test it in Settings → AI Providers.";
  if (
    effectiveStatus === 402 ||
    /insufficient credits|requires more credits|payment required/i.test(
      message || detail,
    )
  )
    return "The provider reports insufficient credits. No paid model was substituted; choose a verified free model or check your provider account.";
  if (
    effectiveStatus === 429 ||
    /rate.limit|too many requests|temporarily rate.limited/i.test(
      message || detail,
    )
  )
    return "The provider rate limit was reached. Free models can be limited or temporarily unavailable; wait and retry, or choose another verified free model.";
  if (
    effectiveStatus === 404 ||
    /no endpoints found|model.*(not found|unavailable)|not supported.*model/i.test(
      message || detail,
    )
  )
    return "The selected model has no available endpoint. Refresh the catalog or choose another verified model; no paid model was substituted.";
  if (
    effectiveStatus === 403 ||
    /forbidden|permission denied/i.test(message || detail)
  )
    return "The provider denied access. Check the API key permissions or select another model.";
  if (
    effectiveStatus === 408 ||
    effectiveStatus === 504 ||
    /timeout|timed out|aborted/i.test(message || detail)
  )
    return "The model timed out. Retry, or choose another verified model.";
  if (/fetch failed|network|ECONN|ENOTFOUND/i.test(message || detail))
    return "The AI provider could not be reached. Retry or check your provider connection in Settings.";
  if (
    effectiveStatus === 503 ||
    effectiveStatus === 502 ||
    /overloaded|temporarily unavailable|no available provider|upstream/i.test(
      message || detail,
    )
  )
    return "The model is temporarily unavailable. Retry, or select another verified model; no paid model was substituted.";
  if (message || detail) return detail || message;
  if (item.cause) return providerErrorMessage(item.cause);
  return "The AI provider returned an error. Try another verified model.";
}

export function encodeChatEvent(event: ChatEvent) {
  return `data: ${JSON.stringify(event)}\n\n`;
}

export type AgentStreamPart = {
  type: string;
  text?: string;
  toolName?: string;
  error?: unknown;
  finishReason?: string;
  totalUsage?: unknown;
  message?: unknown;
  reason?: unknown;
};

export async function* withToolFallback(
  stream: AsyncIterable<AgentStreamPart>,
  retry: () => AsyncIterable<AgentStreamPart>,
  enabled: boolean,
): AsyncIterable<AgentStreamPart> {
  let hadOutput = false;
  const notice = {
    type: "notice",
    message:
      "The selected model rejected tool calling. Retrying the same model without tools; repository edits and sandbox execution are unavailable for this response.",
  };
  try {
    for await (const part of stream) {
      if (
        part.type === "error" &&
        enabled &&
        !hadOutput &&
        toolCallingRejected(part.error)
      ) {
        yield notice;
        yield* retry();
        return;
      }
      if (
        (part.type === "text-delta" && part.text?.trim()) ||
        part.type === "tool-call"
      )
        hadOutput = true;
      yield part;
    }
  } catch (error) {
    if (enabled && !hadOutput && toolCallingRejected(error)) {
      yield notice;
      yield* retry();
      return;
    }
    throw error;
  }
}

export async function relayAgentStream(
  stream: AsyncIterable<AgentStreamPart>,
  send: (event: ChatEvent) => void,
  options: {
    save: (
      text: string,
      usage?: unknown,
      partial?: boolean,
    ) => Promise<unknown>;
    complete: (success: boolean) => Promise<unknown>;
    notice?: string;
    aborted?: () => boolean;
    allowEmpty?: () => boolean;
  },
) {
  let text = "";
  let usage: unknown;
  let terminal = false;
  let failed = false;
  let failedMessage = "";
  let finished = false;
  if (options.notice) send({ type: "notice", message: options.notice });
  send({ type: "status", message: "Connecting to your selected model…" });
  try {
    for await (const part of stream) {
      if (part.type === "text-delta" && typeof part.text === "string") {
        text += part.text;
        send({ type: "text", text: part.text });
      } else if (part.type === "tool-call" && part.toolName) {
        send({ type: "activity", tool: part.toolName, status: "running" });
      } else if (part.type === "tool-result" && part.toolName) {
        send({ type: "activity", tool: part.toolName, status: "completed" });
      } else if (part.type === "tool-error" && part.toolName) {
        send({ type: "activity", tool: part.toolName, status: "error" });
      } else if (part.type === "notice" && typeof part.message === "string") {
        send({ type: "notice", message: part.message });
      } else if (part.type === "status" && typeof part.message === "string") {
        send({ type: "status", message: part.message });
      } else if (part.type === "error") {
        failed = true;
        failedMessage = providerErrorMessage(part.error);
        send({ type: "error", error: failedMessage });
      } else if (part.type === "finish") {
        terminal = true;
        usage = part.totalUsage;
        if (part.finishReason === "error" && !failed) {
          failed = true;
          failedMessage =
            "The model ended with an error. Retry or choose another verified model.";
          send({ type: "error", error: failedMessage });
        }
      } else if (part.type === "abort") {
        failed = true;
        failedMessage = options.aborted?.()
          ? "Generation was stopped."
          : "The model timed out. Retry, or choose another verified model.";
        if (failedMessage !== "Generation was stopped.")
          send({ type: "error", error: failedMessage });
      }
    }
    if (!terminal && !failed) {
      failed = true;
      failedMessage =
        "The model connection ended without a final response. Please retry.";
      send({ type: "error", error: failedMessage });
    }
    if (terminal && !text.trim() && !failed && !options.allowEmpty?.()) {
      failed = true;
      failedMessage =
        "The model returned no response. Retry, or choose another verified model.";
      send({ type: "error", error: failedMessage });
    }
  } catch (error) {
    failed = true;
    failedMessage = providerErrorMessage(error);
    send({ type: "error", error: failedMessage });
  } finally {
    if (text.trim()) {
      try {
        await options.save(text, usage, failed);
      } catch (error) {
        console.error(
          "[chat] Could not persist assistant message:",
          providerErrorMessage(error),
        );
        send({
          type: "notice",
          message:
            "The response could not be saved to history. Keep a copy before leaving this page.",
        });
      }
    }
    try {
      await options.complete(
        !failed && (Boolean(text.trim()) || Boolean(options.allowEmpty?.())),
      );
    } catch (error) {
      console.error(
        "[chat] Could not persist completion:",
        providerErrorMessage(error),
      );
    }
    if (!failed) send({ type: "done" });
    else if (failedMessage === "Generation was stopped.")
      send({ type: "done" });
    finished = true;
  }
  return finished && !failed;
}
