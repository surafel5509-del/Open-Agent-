"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Menu,
  PanelRightOpen,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { WorkspaceContext, type User } from "./workspace-context";
import { Sidebar } from "./sidebar";
import { ChatPanel } from "./chat-panel";
import { ActivityPanel } from "./activity-panel";
import { ModelSelector } from "./model-selector";
import { RepoSelector, BranchSelector } from "./repo-selector";
import { SettingsPanel } from "./settings-panel";
import { ProjectsPanel } from "./projects-panel";
import { MemoryPanel } from "./memory-panel";
import { ActivityPage } from "./activity-page";
import { EditorPanel } from "./editor-panel";
import { Dialog } from "./ui/dialog";
import { api, cn, initials } from "@/lib/utils";
import {
  normalizeAgentRun,
  type AgentActivity,
  type AgentRun,
} from "@/lib/agent";
import type {
  Activity,
  Connection,
  Conversation,
  Model,
  Project,
  Repository,
  Toast,
} from "@/lib/types";

function conversationStorage(action: "get" | "set" | "remove", id?: string) {
  try {
    if (action === "get")
      return sessionStorage.getItem("open-agent-conversation");
    if (action === "set" && id)
      sessionStorage.setItem("open-agent-conversation", id);
    if (action === "remove")
      sessionStorage.removeItem("open-agent-conversation");
  } catch {
    /* storage may be disabled */
  }
  return null;
}

export function Workspace({
  initialUser,
  configured,
  initialPage = "chat",
  initialDaytonaConfigured = false,
}: {
  initialUser: User | null;
  configured: boolean;
  initialPage?: string;
  initialDaytonaConfigured?: boolean;
}) {
  const [page, setPage] = useState(initialPage);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [activityOpen, setActivityOpen] = useState(true);
  const [help, setHelp] = useState(false);
  const [connections, setConnections] = useState<Connection[]>([]);
  const [github, setGithub] = useState<{
    username?: string;
    status?: string;
    last_tested_at?: string;
    key_hint?: string;
  } | null>(null);
  const [daytonaConfigured, setDaytonaConfigured] = useState(
    initialDaytonaConfigured,
  );
  const [models, setModels] = useState<Model[]>([]);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelErrors, setModelErrors] = useState<
    { provider?: string; error: string }[]
  >([]);
  const [selectedModel, setSelectedModel] = useState<Model | null>(null);
  const modelChosen = useRef(false);
  const savedModel = useRef<{ id: string; connectionId?: string } | null>(null);
  const [repo, setRepo] = useState<Repository | null>(null);
  const [branch, setBranch] = useState("");
  const [project, setProject] = useState<Project | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [bootstrapped, setBootstrapped] = useState(false);
  const restoredConversation = useRef(false);
  const [messages, setMessages] = useState<
    { id: string; role: "user" | "assistant"; content: string }[]
  >([]);
  const [events, setEvents] = useState<Activity[]>([]);
  const [liveActivities, setLiveActivities] = useState<AgentActivity[]>([]);
  const [agentRun, setAgentRun] = useState<AgentRun | null>(null);
  const [sandboxStatus, setSandboxStatus] = useState("");
  const addLiveActivity = useCallback(
    (activity: AgentActivity, detailed = true) => {
      setLiveActivities((current) => {
        const existing = current.find((item) => item.id === activity.id);
        if (existing)
          return current.map((item) =>
            item.id === activity.id ? activity : item,
          );
        const generic = current.find(
          (item) =>
            item.tool === activity.tool && item.id.startsWith("generic-"),
        );
        if (detailed && generic)
          return current.map((item) =>
            item.id === generic.id ? activity : item,
          );
        if (
          !detailed &&
          current.some(
            (item) =>
              item.tool === activity.tool &&
              !item.id.startsWith("generic-") &&
              item.status === activity.status,
          )
        )
          return current;
        return [activity, ...current].slice(0, 100);
      });
    },
    [],
  );
  const clearLiveActivities = useCallback(() => setLiveActivities([]), []);
  const [modelOpen, setModelOpen] = useState(false);
  const [repoOpen, setRepoOpen] = useState(false);
  const [branchOpen, setBranchOpen] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [toasts, setToasts] = useState<Toast[]>([]);
  const notify = useCallback(
    (title: string, description?: string, tone: Toast["tone"] = "info") => {
      const id = Date.now() + Math.random();
      setToasts((prev) => [...prev, { id, title, description, tone }]);
      setTimeout(
        () => setToasts((prev) => prev.filter((t) => t.id !== id)),
        5500,
      );
    },
    [],
  );
  const refresh = useCallback(async () => {
    if (!initialUser) return;
    try {
      const d = await api<{
        connections: Connection[];
        github: typeof github;
        daytonaConfigured: boolean;
        conversations: Conversation[];
        projects: Project[];
      }>("bootstrap");
      setConnections(d.connections);
      setGithub(d.github);
      setDaytonaConfigured(d.daytonaConfigured);
      setConversations(d.conversations);
      setProjects(d.projects);
    } catch (e) {
      console.error(e);
    } finally {
      setBootstrapped(true);
    }
  }, [initialUser]);
  const refreshModels = useCallback(
    async (force = false) => {
      if (!initialUser || !connections.length) {
        setModels([]);
        return;
      }
      setModelsLoading(true);
      try {
        const d = await api<{
          models: Model[];
          errors: { provider?: string; error: string }[];
        }>(`models${force ? "?refresh=1" : ""}`);
        setModels(d.models);
        setSelectedModel((current) => {
          if (current) return current;
          if (savedModel.current)
            return (
              d.models.find(
                (m) =>
                  m.id === savedModel.current?.id &&
                  m.connectionId === savedModel.current?.connectionId,
              ) || null
            );
          if (modelChosen.current) return current;
          const free = d.models.filter(
            (m) => m.pricing === "free" && m.availability !== "unavailable",
          );
          return (
            free.find((m) => m.capabilities.includes("Tools")) ||
            free[0] ||
            current
          );
        });
        setModelErrors(d.errors || []);
      } catch (e) {
        setModelErrors([
          { error: e instanceof Error ? e.message : "Model discovery failed." },
        ]);
      } finally {
        setModelsLoading(false);
      }
    },
    [initialUser, connections],
  );
  const refreshActivity = useCallback(async () => {
    if (!initialUser) return;
    try {
      const d = await api<{ events: Activity[] }>("activity");
      setEvents(d.events);
    } catch {
      /* activity is optional */
    }
  }, [initialUser]);
  useEffect(() => {
    const timer = setTimeout(() => {
      void refresh();
      void refreshActivity();
    }, 0);
    return () => clearTimeout(timer);
  }, [refresh, refreshActivity]);
  useEffect(() => {
    if (initialUser && connections.length) {
      const timer = setTimeout(() => void refreshModels(), 0);
      return () => clearTimeout(timer);
    }
  }, [connections.length, initialUser, refreshModels]);
  useEffect(() => {
    if (!initialUser) return;
    const timer = setInterval(() => void refreshActivity(), 8000);
    return () => clearInterval(timer);
  }, [initialUser, refreshActivity]);
  const navigate = useCallback(
    (next: string) => {
      setPage(next);
      const path = initialUser
        ? next === "chat"
          ? "/dashboard"
          : `/${next}`
        : next === "chat"
          ? "/"
          : `/?view=${encodeURIComponent(next)}`;
      window.history.replaceState({}, "", path);
    },
    [initialUser],
  );
  function newChat() {
    restoredConversation.current = true;
    savedModel.current = null;
    modelChosen.current = false;
    conversationStorage("remove");
    setConversationId(null);
    setMessages([]);
    setAgentRun(null);
    clearLiveActivities();
    setPrompt("");
    navigate("chat");
  }
  const selectProject = useCallback((next: Project) => {
    setProject(next);
    if (next.repo_full_name) {
      setRepo({
        id: 0,
        name: next.repo_full_name.split("/")[1],
        full_name: next.repo_full_name,
        private: false,
        default_branch: next.branch || "main",
        html_url: `https://github.com/${next.repo_full_name}`,
        clone_url: `https://github.com/${next.repo_full_name}.git`,
        owner: { login: next.repo_full_name.split("/")[0] },
      });
      setBranch(next.branch || "main");
    } else {
      setRepo(null);
      setBranch("");
    }
  }, []);
  const loadConversation = useCallback(
    async (id: string, navigateToChat = true) => {
      if (navigateToChat) restoredConversation.current = true;
      try {
        const d = await api<{
          conversation: Conversation;
          messages: {
            id: string;
            role: "user" | "assistant";
            content: string;
          }[];
        }>("conversations/" + id);
        setConversationId(id);
        setMessages(d.messages);
        setAgentRun(normalizeAgentRun(d.conversation.agent_run));
        clearLiveActivities();
        savedModel.current = d.conversation.model_id
          ? {
              id: d.conversation.model_id,
              connectionId: d.conversation.connection_id,
            }
          : null;
        const model = models.find(
          (m) =>
            m.id === d.conversation.model_id &&
            m.connectionId === d.conversation.connection_id,
        );
        if (savedModel.current) {
          modelChosen.current = true;
          setSelectedModel(model || null);
        }
        if (d.conversation.project_id) {
          const p =
            projects.find((p) => p.id === d.conversation.project_id) ||
            (
              await api<{ project: Project }>(
                `projects/${d.conversation.project_id}`,
              ).catch(() => null)
            )?.project;
          if (p) selectProject(p);
        }
        if (navigateToChat) navigate("chat");
      } catch (e) {
        if (!navigateToChat) {
          conversationStorage("remove");
        }
        notify(
          "Could not load conversation",
          e instanceof Error ? e.message : "",
          "error",
        );
      }
    },
    [models, projects, navigate, notify, selectProject, clearLiveActivities],
  );
  useEffect(() => {
    if (!initialUser || !bootstrapped || restoredConversation.current) return;
    if (connections.length && !models.length && !modelErrors.length) return;
    restoredConversation.current = true;
    const saved = conversationStorage("get");
    if (saved)
      void Promise.resolve().then(() => loadConversation(saved, false));
  }, [
    initialUser,
    bootstrapped,
    connections.length,
    models.length,
    modelErrors.length,
    loadConversation,
  ]);
  useEffect(() => {
    if (!initialUser || !restoredConversation.current) return;
    if (conversationId) conversationStorage("set", conversationId);
  }, [initialUser, conversationId]);
  async function selectRepo(next: Repository, nextBranch?: string) {
    if (!initialUser) {
      navigate("settings/github");
      return;
    }
    setRepo(next);
    setBranch(nextBranch || next.default_branch);
    try {
      const d = await api<{ project: Project }>("projects", {
        method: "POST",
        body: JSON.stringify({
          name: next.name,
          repo: next.full_name,
          branch: nextBranch || next.default_branch,
        }),
      });
      setProject(d.project);
      await refresh();
      notify(
        "Repository selected",
        `${next.full_name} · ${nextBranch || next.default_branch}`,
        "success",
      );
    } catch (e) {
      notify(
        "Could not create project",
        e instanceof Error ? e.message : "",
        "error",
      );
    }
  }
  async function selectBranch(next: string) {
    if (!repo) return;
    await selectRepo(repo, next);
  }
  function selectModel(model: Model) {
    modelChosen.current = true;
    savedModel.current = null;
    setSelectedModel(model);
    if (conversationId)
      void api(`conversations/${conversationId}`, {
        method: "PATCH",
        body: JSON.stringify({
          modelId: model.id,
          provider: model.provider,
          connectionId: model.connectionId,
        }),
      }).catch(() => {});
    notify(
      "Model selected",
      `${model.name} · ${model.pricing === "free" ? "Verified free" : model.pricing === "paid" ? "Paid" : "Pricing unverified"}`,
      "success",
    );
  }
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        restoredConversation.current = true;
        savedModel.current = null;
        modelChosen.current = false;
        conversationStorage("remove");
        setConversationId(null);
        setMessages([]);
        setAgentRun(null);
        clearLiveActivities();
        setPrompt("");
        setPage("chat");
        window.history.replaceState({}, "", initialUser ? "/dashboard" : "/");
      }
      if ((e.metaKey || e.ctrlKey) && e.key === "/") {
        e.preventDefault();
        document
          .querySelector<HTMLInputElement>(".sidebar-search input")
          ?.focus();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [initialUser, clearLiveActivities]);
  const isChat = ["chat", "dashboard"].includes(page);
  const isSettings = page.startsWith("settings");
  const showChat =
    isChat ||
    (!isSettings &&
      !["workspace", "projects", "memory", "activity"].includes(page));
  const title = isChat
    ? "New conversation"
    : page === "workspace"
      ? "Coding workspace"
      : page === "projects"
        ? "Projects"
        : page === "memory"
          ? "Project memory"
          : page === "activity"
            ? "Usage & activity"
            : isSettings
              ? "Settings"
              : "Workspace";
  return (
    <WorkspaceContext.Provider
      value={{
        user: initialUser,
        configured,
        page,
        navigate,
        notify,
        connections,
        github,
        daytonaConfigured,
        refresh,
        models,
        modelsLoading,
        modelErrors,
        refreshModels,
        selectedModel,
        selectModel,
        repo,
        branch,
        project,
        selectRepo,
        selectBranch,
        selectProject,
        conversations,
        conversationId,
        setConversationId,
        newChat,
        loadConversation,
        messages,
        setMessages,
        projects,
        events,
        liveActivities,
        addLiveActivity,
        clearLiveActivities,
        agentRun,
        setAgentRun,
        refreshActivity,
        sandboxStatus,
        setSandboxStatus,
        modelOpen,
        setModelOpen,
        repoOpen,
        setRepoOpen,
        branchOpen,
        setBranchOpen,
        prompt,
        setPrompt,
      }}
    >
      <div className="app-shell">
        <Sidebar mobileOpen={mobileOpen} close={() => setMobileOpen(false)} />
        <div className="main-shell">
          <header className="topbar">
            <div className="breadcrumb">
              <button
                className="icon-button mobile-menu"
                onClick={() => setMobileOpen(true)}
                aria-label="Open navigation"
              >
                <Menu size={20} />
              </button>
              <span>Workspace</span>
              <ChevronRight size={13} />
              <strong>{title}</strong>
              {!initialUser && <span className="preview-badge">Preview</span>}
            </div>
            <div className="topbar-actions">
              <button
                className="agent-pill"
                onClick={() => setActivityOpen(!activityOpen)}
                aria-label="Toggle agent activity"
              >
                <span /> Autonomous <ChevronDown size={12} />
              </button>
              <button className="docs-button" onClick={() => setHelp(true)}>
                <BookOpen size={15} /> Docs <ArrowUpRight size={12} />
              </button>
              <span className="topbar-divider" />
              <button
                className="icon-button"
                title="Toggle activity panel"
                onClick={() => setActivityOpen(!activityOpen)}
              >
                <PanelRightOpen size={18} />
              </button>
              <Link
                href={initialUser ? "/settings/account" : "/signin"}
                className="topbar-avatar"
                aria-label={initialUser ? "Account" : "Sign in"}
              >
                {initialUser
                  ? initials(initialUser.name || initialUser.email)
                  : "G"}
              </Link>
            </div>
          </header>
          <div className={cn("main-body", !activityOpen && "activity-hidden")}>
            <main className="main-content">
              <div className="chat-host" hidden={!showChat}>
                <ChatPanel />
              </div>
              {page === "workspace" ? (
                <EditorPanel />
              ) : page === "projects" ? (
                <ProjectsPanel />
              ) : page === "memory" ? (
                <MemoryPanel />
              ) : page === "activity" ? (
                <ActivityPage />
              ) : isSettings ? (
                <SettingsPanel />
              ) : null}
            </main>
            {activityOpen && (
              <ActivityPanel onClose={() => setActivityOpen(false)} />
            )}
          </div>
          <footer className="statusbar">
            <div>
              <span className="status-dot" /> Workspace ready <i />{" "}
              <span>
                {sandboxStatus
                  ? `Sandbox ${sandboxStatus}`
                  : "Sandbox auto-starts when needed"}
              </span>
            </div>
            <div>
              <ShieldCheck size={12} />
              <span>Secure by design</span>
              <i />
              <span>v0.1.0</span>
            </div>
          </footer>
        </div>
      </div>
      <ModelSelector />
      <RepoSelector />
      <BranchSelector />
      <Dialog
        open={help}
        onOpenChange={setHelp}
        title="Welcome to Open Agent AI"
        description="A connected workspace for autonomous software engineering."
      >
        <div className="help-steps">
          <div>
            <span>1</span>
            <div>
              <strong>Connect your models</strong>
              <p>
                Add an API key in Settings → AI Providers. Free models are
                discovered from live pricing metadata.
              </p>
            </div>
          </div>
          <div>
            <span>2</span>
            <div>
              <strong>Connect GitHub & Daytona</strong>
              <p>
                Select a repository and branch, or start a new project. The
                agent automatically creates and reconnects Daytona sandboxes
                when it needs to run code.
              </p>
            </div>
          </div>
          <div>
            <span>3</span>
            <div>
              <strong>Build, test, and review</strong>
              <p>
                Ask your agent to work, inspect changes in the editor, and
                explicitly approve commits or pushes.
              </p>
            </div>
          </div>
        </div>
        <div className="help-links">
          <a
            href="https://www.daytona.io/docs/en/typescript-sdk/"
            target="_blank"
            rel="noreferrer"
          >
            Daytona docs <ArrowUpRight size={13} />
          </a>
          <a href="https://supabase.com/docs" target="_blank" rel="noreferrer">
            Supabase docs <ArrowUpRight size={13} />
          </a>
          <a href="https://ai-sdk.dev/docs" target="_blank" rel="noreferrer">
            AI SDK docs <ArrowUpRight size={13} />
          </a>
        </div>
      </Dialog>
      <div className="toast-stack">
        {toasts.map((t) => (
          <div className={cn("toast", t.tone)} key={t.id}>
            <div>
              {t.tone === "success" ? (
                <CheckCircle2 size={18} />
              ) : (
                <Sparkles size={18} />
              )}
            </div>
            <div>
              <strong>{t.title}</strong>
              {t.description && <p>{t.description}</p>}
            </div>
            <button
              onClick={() =>
                setToasts((prev) => prev.filter((x) => x.id !== t.id))
              }
              aria-label="Dismiss notification"
            >
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
    </WorkspaceContext.Provider>
  );
}
