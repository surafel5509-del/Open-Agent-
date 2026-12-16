export type ProviderId =
  | "openrouter"
  | "google"
  | "groq"
  | "cerebras"
  | "openai"
  | "anthropic"
  | "custom";
export type Model = {
  id: string;
  name: string;
  provider: ProviderId;
  connectionId?: string;
  pricing: "free" | "paid" | "unknown";
  contextLength?: number;
  capabilities: string[];
  availability: string;
  description?: string;
};
export type Connection = {
  id: string;
  provider: ProviderId;
  name: string;
  base_url?: string;
  status: string;
  last_tested_at?: string;
  error_message?: string;
  has_key?: boolean;
  key_hint?: string;
  created_at?: string;
};
export type Repository = {
  id: number;
  name: string;
  full_name: string;
  private: boolean;
  default_branch: string;
  description?: string;
  html_url: string;
  clone_url: string;
  owner: { login: string };
};
export type Branch = {
  name: string;
  protected?: boolean;
  commit?: { sha: string };
};
export type Conversation = {
  id: string;
  title: string;
  model_id?: string;
  provider?: ProviderId;
  connection_id?: string;
  project_id?: string;
  agent_run?: unknown;
  updated_at: string;
};
export type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  created_at?: string;
};
export type Project = {
  id: string;
  name: string;
  description?: string;
  repo_full_name?: string;
  branch?: string;
  summary?: string;
  languages?: string[];
  frameworks?: string[];
  updated_at: string;
};
export type SandboxSession = {
  id: string;
  sandbox_id: string;
  status: string;
  project_id: string;
  updated_at: string;
};
export type Activity = {
  id: string;
  agent: string;
  type: string;
  message: string;
  status: string;
  created_at: string;
  conversation_id?: string;
  metadata?: Record<string, unknown>;
};
export type Memory = {
  id: string;
  title: string;
  content: string;
  kind: string;
  project_id?: string;
  created_at: string;
};
export type MCPConnection = {
  id: string;
  name: string;
  url: string;
  type: string;
  enabled: boolean;
  enabled_tools: string[];
  available_tools: string[];
  allow_destructive?: boolean;
  status: string;
  error_message?: string;
};
export type FileEntry = {
  name: string;
  path: string;
  isDir: boolean;
  size?: number;
};
export type GitChange = { path: string; status: string };
export type Toast = {
  id: number;
  title: string;
  description?: string;
  tone?: "success" | "error" | "info";
};
