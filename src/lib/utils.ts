import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
export function initials(name?: string) {
  return (name || "Open Agent")
    .split(/[\s@]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0].toUpperCase())
    .join("");
}
export function relativeTime(date?: string) {
  if (!date) return "Never";
  const minutes = Math.max(
    0,
    Math.floor((Date.now() - new Date(date).getTime()) / 60000),
  );
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ago`;
  return `${Math.floor(minutes / 1440)}d ago`;
}
export function contextLabel(n?: number) {
  return n ? `${n >= 1000 ? `${Math.round(n / 1000)}k` : n} context` : "";
}
export async function api<T = Record<string, unknown>>(
  path: string,
  options?: RequestInit,
): Promise<T> {
  const res = await fetch(`/api/${path}`, {
    ...options,
    headers: { "Content-Type": "application/json", ...options?.headers },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data as T;
}
export const providerInfo = {
  openrouter: {
    name: "OpenRouter",
    letter: "↗",
    color: "#f47a53",
    description: "One key. Hundreds of models.",
    url: "https://openrouter.ai/keys",
    base: "https://openrouter.ai/api/v1",
  },
  google: {
    name: "Google Gemini",
    letter: "✦",
    color: "#79a7fa",
    description: "Multimodal intelligence from Google.",
    url: "https://aistudio.google.com/apikey",
    base: "https://generativelanguage.googleapis.com/v1beta",
  },
  groq: {
    name: "Groq",
    letter: "G",
    color: "#f47a53",
    description: "Fast inference, low latency.",
    url: "https://console.groq.com/keys",
    base: "https://api.groq.com/openai/v1",
  },
  cerebras: {
    name: "Cerebras",
    letter: "C",
    color: "#b49aff",
    description: "High-speed inference at scale.",
    url: "https://cloud.cerebras.ai/",
    base: "https://api.cerebras.ai/v1",
  },
  openai: {
    name: "OpenAI",
    letter: "◎",
    color: "#e1e6e9",
    description: "Build with the latest OpenAI models.",
    url: "https://platform.openai.com/api-keys",
    base: "https://api.openai.com/v1",
  },
  anthropic: {
    name: "Anthropic",
    letter: "A",
    color: "#dba786",
    description: "Claude for thoughtful engineering.",
    url: "https://console.anthropic.com/settings/keys",
    base: "https://api.anthropic.com/v1",
  },
  custom: {
    name: "Custom provider",
    letter: "⌘",
    color: "#9da8bc",
    description: "Any OpenAI-compatible endpoint.",
    url: "",
    base: "",
  },
} as const;
