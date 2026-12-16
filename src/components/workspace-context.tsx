"use client";
import { createContext, useContext } from "react";
import type { AgentActivity, AgentRun } from "@/lib/agent";
import type {
  Activity,
  Connection,
  Conversation,
  Model,
  Project,
  Repository,
  Toast,
} from "@/lib/types";
export type User = { id: string; email: string; name: string };
export type WorkspaceState = {
  user: User | null;
  configured: boolean;
  page: string;
  navigate: (page: string) => void;
  notify: (title: string, description?: string, tone?: Toast["tone"]) => void;
  connections: Connection[];
  github: {
    username?: string;
    status?: string;
    last_tested_at?: string;
    key_hint?: string;
  } | null;
  daytonaConfigured: boolean;
  refresh: () => Promise<void>;
  models: Model[];
  modelsLoading: boolean;
  modelErrors: { provider?: string; error: string }[];
  refreshModels: (force?: boolean) => Promise<void>;
  selectedModel: Model | null;
  selectModel: (model: Model) => void;
  repo: Repository | null;
  branch: string;
  project: Project | null;
  selectRepo: (repo: Repository, branch?: string) => Promise<void>;
  selectBranch: (branch: string) => Promise<void>;
  selectProject: (project: Project) => void;
  conversations: Conversation[];
  conversationId: string | null;
  setConversationId: (id: string | null) => void;
  newChat: () => void;
  loadConversation: (id: string) => Promise<void>;
  messages: { id: string; role: "user" | "assistant"; content: string }[];
  setMessages: (
    messages: { id: string; role: "user" | "assistant"; content: string }[],
  ) => void;
  projects: Project[];
  events: Activity[];
  liveActivities: AgentActivity[];
  addLiveActivity: (activity: AgentActivity, detailed?: boolean) => void;
  clearLiveActivities: () => void;
  agentRun: AgentRun | null;
  setAgentRun: (run: AgentRun | null) => void;
  refreshActivity: () => Promise<void>;
  sandboxStatus: string;
  setSandboxStatus: (status: string) => void;
  modelOpen: boolean;
  setModelOpen: (open: boolean) => void;
  repoOpen: boolean;
  setRepoOpen: (open: boolean) => void;
  branchOpen: boolean;
  setBranchOpen: (open: boolean) => void;
  prompt: string;
  setPrompt: (prompt: string) => void;
};
export const WorkspaceContext = createContext<WorkspaceState | null>(null);
export function useWorkspace() {
  const context = useContext(WorkspaceContext);
  if (!context) throw new Error("Workspace context unavailable");
  return context;
}
