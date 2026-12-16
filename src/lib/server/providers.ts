import { createOpenAI } from "@ai-sdk/openai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createGroq } from "@ai-sdk/groq";
import { createCerebras } from "@ai-sdk/cerebras";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import type { LanguageModel } from "ai";
import type { Model, ProviderId } from "@/lib/types";
import { providerInfo } from "@/lib/utils";
import { ApiError, remoteFetch, safeUrl } from "./security";
import { decrypt } from "./crypto";
import { db } from "@/lib/supabase/server";
import { tables } from "./database";

export const providerIds: ProviderId[] = [
  "openrouter",
  "google",
  "groq",
  "cerebras",
  "openai",
  "anthropic",
  "custom",
];
export const publicConnectionFields =
  "id,provider,name,base_url,status,last_tested_at,error_message,key_hint,created_at,catalog_updated_at";
export function priceStatus(pricing: unknown): Model["pricing"] {
  if (!pricing || typeof pricing !== "object") return "unknown";
  const p = pricing as Record<string, unknown>;
  const prompt = p.prompt ?? p.input ?? p.inputTokenPrice;
  const completion = p.completion ?? p.output ?? p.outputTokenPrice;
  if (prompt === undefined || completion === undefined) return "unknown";
  const a = Number(prompt),
    b = Number(completion);
  if (!Number.isFinite(a) || !Number.isFinite(b) || a < 0 || b < 0)
    return "unknown";
  if (
    a === 0 &&
    b === 0 &&
    !["request", "image", "web_search", "internal_reasoning"].some(
      (k) => p[k] !== undefined && Number(p[k]) > 0,
    )
  )
    return "free";
  return "paid";
}
export function capabilities(
  id: string,
  description = "",
  input: unknown,
  features: unknown,
): string[] {
  const list = new Set<string>();
  const text = `${id} ${description}`.toLowerCase();
  if (/code|coder|codestral|devstral|qwen.*coder|starcoder/.test(text))
    list.add("Coding");
  if (/reason|think|deepseek-r|o1|o3|o4|qwq/.test(text)) list.add("Reasoning");
  if (/mini|flash|fast|instant|small|haiku|turbo/.test(text)) list.add("Fast");
  if (
    (Array.isArray(input) && input.includes("image")) ||
    /vision|multimodal|image/.test(text)
  )
    list.add("Vision");
  if (Array.isArray(features))
    for (const f of features)
      if (
        typeof f === "string" &&
        [
          "tools",
          "tool_choice",
          "function_calling",
          "structured_outputs",
        ].includes(f)
      )
        list.add("Tools");
  return [...list];
}
function normalize(
  item: Record<string, unknown>,
  provider: ProviderId,
  connectionId?: string,
): Model | null {
  const id = String(item.id || item.name || "");
  if (!id) return null;
  const name = String(
    item.name && provider === "google"
      ? item.displayName || item.name
      : item.name || item.display_name || item.id,
  );
  const architecture = item.architecture as Record<string, unknown> | undefined;
  const desc = String(item.description || "");
  const context =
    Number(
      item.context_length || item.context_window || item.inputTokenLimit || 0,
    ) || undefined;
  const rawId = provider === "google" ? id.replace(/^models\//, "") : id;
  return {
    id: rawId,
    name,
    provider,
    connectionId,
    pricing: priceStatus(item.pricing),
    contextLength: context,
    capabilities: capabilities(
      rawId,
      desc,
      architecture?.input_modalities || item.input_modalities,
      item.supported_parameters || item.supportedGenerationMethods,
    ),
    availability: item.active === false ? "unavailable" : "available",
    description: desc,
  };
}
export async function discoverModels(
  provider: ProviderId,
  key: string,
  baseUrl?: string,
  connectionId?: string,
): Promise<Model[]> {
  let url = baseUrl || providerInfo[provider].base;
  if (provider === "custom" && !url)
    throw new ApiError("Set a base URL for your custom provider.");
  url = await safeUrl(url);
  const headers: Record<string, string> = { Accept: "application/json" };
  if (provider === "google") headers["x-goog-api-key"] = key;
  else headers.Authorization = `Bearer ${key}`;
  if (provider === "anthropic") {
    delete headers.Authorization;
    headers["x-api-key"] = key;
    headers["anthropic-version"] = "2023-06-01";
  }
  if (provider === "openrouter") {
    headers["HTTP-Referer"] =
      process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
    headers["X-Title"] = "Open Agent AI";
  }
  const endpoint = `${url}/models`;
  const response = await remoteFetch(endpoint, { headers });
  let data;
  try {
    data = await response.json();
  } catch {
    throw new ApiError(
      "The provider returned an empty or invalid model catalog. Retry or reconnect it in Settings.",
      502,
    );
  }
  const items = data?.data || data?.models || (Array.isArray(data) ? data : []);
  if (!Array.isArray(items) || !items.length)
    throw new ApiError(
      "The provider returned an empty or invalid model catalog. Retry or reconnect it in Settings.",
      502,
    );
  const models = items
    .filter(
      (item: unknown): item is Record<string, unknown> =>
        Boolean(item) && typeof item === "object",
    )
    .map((item) => normalize(item, provider, connectionId))
    .filter(
      (item: Model | null): item is Model =>
        Boolean(item) &&
        (provider !== "google" ||
          !Array.isArray(
            (
              items.find(
                (x: Record<string, unknown>) =>
                  String(x.name).replace(/^models\//, "") === item!.id,
              ) as Record<string, unknown>
            )?.supportedGenerationMethods,
          ) ||
          (
            (
              items.find(
                (x: Record<string, unknown>) =>
                  String(x.name).replace(/^models\//, "") === item!.id,
              ) as Record<string, unknown>
            )?.supportedGenerationMethods as string[]
          ).includes("generateContent")),
    );
  if (!models.length)
    throw new ApiError(
      "The provider returned no usable models. Retry or reconnect it in Settings.",
      502,
    );
  return models;
}
export async function testProvider(
  provider: ProviderId,
  key: string,
  baseUrl?: string,
): Promise<void> {
  if (provider === "openrouter") {
    const res = await remoteFetch("https://openrouter.ai/api/v1/key", {
      headers: { Authorization: `Bearer ${key}` },
    });
    let data;
    try {
      data = await res.json();
    } catch {
      throw new ApiError(
        "OpenRouter returned an invalid key validation response. Retry in a moment.",
        502,
      );
    }
    if (!data?.data)
      throw new ApiError(
        "OpenRouter did not validate this key. Reconnect it in Settings.",
        401,
      );
  } else await discoverModels(provider, key, baseUrl);
}
export async function getModel(
  provider: ProviderId,
  modelId: string,
  key: string,
  baseUrl?: string,
): Promise<LanguageModel> {
  if (provider === "openrouter")
    return createOpenRouter({
      apiKey: key,
      compatibility: "strict",
      headers: {
        "HTTP-Referer":
          process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000",
        "X-Title": "Open Agent AI",
      },
    }).chat(modelId);
  if (provider === "google")
    return createGoogleGenerativeAI({ apiKey: key }).languageModel(modelId);
  if (provider === "anthropic")
    return createAnthropic({ apiKey: key }).languageModel(modelId);
  if (provider === "groq")
    return createGroq({ apiKey: key }).languageModel(modelId);
  if (provider === "cerebras")
    return createCerebras({ apiKey: key }).languageModel(modelId);
  if (provider === "openai")
    return createOpenAI({ apiKey: key }).languageModel(modelId);
  return createOpenAICompatible({
    name: "custom",
    baseURL: baseUrl!,
    apiKey: key,
    supportsStructuredOutputs: false,
  }).chatModel(modelId);
}
export async function getConnection(userId: string, id: string) {
  const supabase = await db();
  const { data, error } = await supabase
    .from(tables.providers)
    .select("*")
    .eq("id", id)
    .eq("user_id", userId)
    .single();
  if (error || !data)
    throw new ApiError(
      "Provider connection not found. Reconnect it in Settings.",
      404,
    );
  try {
    return { ...data, key: decrypt(data.encrypted_key) };
  } catch {
    throw new ApiError(
      "The saved provider key could not be decrypted. Reconnect the provider in Settings; no model was changed.",
      503,
    );
  }
}
