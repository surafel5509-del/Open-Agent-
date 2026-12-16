"use client";
import { Github } from "./icons";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Bug,
  Check,
  ChevronDown,
  Code2,
  Copy,
  FileCode2,
  GitBranch,
  Paperclip,
  RefreshCw,
  Rocket,
  Sparkles,
  Square,
  TestTube2,
  WandSparkles,
  X,
} from "lucide-react";
import { useWorkspace } from "./workspace-context";
import { Logo } from "./logo";
import { Markdown } from "./markdown";
import { api, cn } from "@/lib/utils";
import { readChatStream, responseError } from "@/lib/chat-stream";
import {
  normalizeAgentRun,
  toolPhase,
  type AgentActivity,
  type AgentRun,
} from "@/lib/agent";
import type { Project } from "@/lib/types";
import { AgentRunPanel } from "./agent-run-panel";

const suggestions = [
  {
    title: "Build an application",
    description: "Turn your idea into working code.",
    icon: Rocket,
    color: "orange",
    prompt:
      "Help me build a new application. First, ask me a few questions about the idea and stack, then create a plan.",
  },
  {
    title: "Debug an issue",
    description: "Find the bug. Fix the root cause.",
    icon: Bug,
    color: "purple",
    prompt:
      "Help me debug an issue in my project. Inspect the relevant files and tests, identify the root cause, and propose a fix.",
  },
  {
    title: "Refactor my code",
    description: "Make it cleaner, faster, better.",
    icon: WandSparkles,
    color: "blue",
    prompt:
      "Review my project and suggest a focused refactor to improve maintainability. Inspect existing code before making changes.",
  },
  {
    title: "Write & run tests",
    description: "Ship with confidence.",
    icon: TestTube2,
    color: "green",
    prompt:
      "Inspect my project, identify missing test coverage, write appropriate tests, and run them in the sandbox.",
  },
];
export function ChatPanel() {
  const app = useWorkspace();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [retryRegenerate, setRetryRegenerate] = useState(false);
  const [notice, setNotice] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const runRef = useRef<AgentRun | null>(null);
  const sendRef = useRef<
    ((regenerate?: boolean, resume?: boolean) => Promise<void>) | null
  >(null);
  const [attachments, setAttachments] = useState<
    { name: string; content: string }[]
  >([]);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const abort = useRef<AbortController | null>(null);
  const activeRequest = useRef<{
    controller: AbortController;
    conversationId: string | null;
    external: boolean;
  } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const pendingCommandId = app.agentRun?.pendingCommand?.commandId;
  const runStatus = app.agentRun?.status;
  const runUpdatedAt = app.agentRun?.updatedAt;
  useEffect(() => {
    scroll.current?.scrollTo({
      top: scroll.current.scrollHeight,
      behavior: "smooth",
    });
  }, [app.messages, loading]);
  useEffect(() => {
    if (textarea.current) {
      textarea.current.style.height = "auto";
      textarea.current.style.height = `${Math.min(textarea.current.scrollHeight, 150)}px`;
    }
  }, [app.prompt]);
  async function send(regenerate = false, resume = false) {
    if (loading) return;
    const resumeInput =
      !regenerate &&
      !resume &&
      app.agentRun?.status === "needs_input" &&
      Boolean(app.prompt.trim());
    if (resumeInput) resume = true;
    const prompt =
      regenerate || (resume && !resumeInput)
        ? [...app.messages].reverse().find((m) => m.role === "user")?.content
        : app.prompt.trim();
    if (!prompt) return;
    if (!app.user) {
      app.notify(
        "Sign in to start building",
        "Connect your own AI provider and keep your conversations in sync.",
        "info",
      );
      window.location.replace("/signin");
      return;
    }
    if (!app.selectedModel?.connectionId) {
      app.setModelOpen(true);
      return;
    }
    setError("");
    setNotice("");
    setStatusMessage("");
    setRetryRegenerate(false);
    if (!resume && !regenerate) {
      app.setAgentRun(null);
      app.clearLiveActivities();
      runRef.current = null;
    }
    setLoading(true);
    const controller = new AbortController();
    abort.current = controller;
    activeRequest.current = {
      controller,
      conversationId: app.conversationId,
      external: false,
    };
    const previous = app.messages;
    let started = resume && Boolean(app.conversationId);
    let received = false;
    let succeeded = false;
    const base = regenerate
      ? app.messages.filter(
          (m, i) => !(m.role === "assistant" && i === app.messages.length - 1),
        )
      : resume && !resumeInput
        ? app.messages.filter(
            (m, i) =>
              !(m.role === "assistant" && i === app.messages.length - 1),
          )
        : [
            ...app.messages,
            { id: crypto.randomUUID(), role: "user" as const, content: prompt },
          ];
    if (!resume) app.setMessages(base);
    if (!regenerate && (!resume || resumeInput)) app.setPrompt("");
    const existingAssistant =
      resume && !resumeInput && app.messages.at(-1)?.role === "assistant"
        ? app.messages.at(-1)
        : null;
    const assistant = existingAssistant
      ? { ...existingAssistant }
      : { id: crypto.randomUUID(), role: "assistant" as const, content: "" };
    app.setMessages([...base, assistant]);
    let firstText = true;
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationId: app.conversationId || undefined,
          message: prompt,
          modelId: app.selectedModel.id,
          connectionId: app.selectedModel.connectionId,
          projectId: app.project?.id,
          pricing: app.selectedModel.pricing,
          attachments: attachments.length ? attachments : undefined,
          regenerate,
          continueRun: resume,
          newInput: resumeInput,
          runId: resume ? runRef.current?.id || app.agentRun?.id : undefined,
        }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(await responseError(response));
      received = true;
      const id = response.headers.get("x-conversation-id");
      if (id) {
        if (activeRequest.current?.controller === controller)
          activeRequest.current.conversationId = id;
        app.setConversationId(id);
        started = true;
      }
      await readChatStream(response, (event) => {
        if (event.type === "text") {
          if (
            firstText &&
            resume &&
            !resumeInput &&
            assistant.content &&
            !/\s$/.test(assistant.content)
          )
            assistant.content += "\n\n";
          firstText = false;
          assistant.content += event.text;
          app.setMessages([...base, { ...assistant }]);
        }
        if (event.type === "notice") setNotice(event.message);
        if (event.type === "status") setStatusMessage(event.message);
        if (event.type === "error") throw new Error(event.error);
        if (event.type === "run") {
          const run = normalizeAgentRun(event.run);
          if (run) {
            runRef.current = run;
            app.setAgentRun(run);
          }
        }
        if (event.type === "project")
          void api<{ project: Project }>(`projects/${event.projectId}`)
            .then((data) => app.selectProject(data.project))
            .catch(() => {});
        if (event.type === "activity") {
          const detailed = Boolean(event.id);
          const activity: AgentActivity = {
            id: event.id || `generic-${event.tool}-${Date.now()}`,
            tool: event.tool,
            status:
              event.status === "error"
                ? "error"
                : event.status === "completed"
                  ? "completed"
                  : "running",
            phase: event.phase || toolPhase(event.tool),
            agent: event.agent || "Orchestrator",
            message: event.message || event.tool.replace(/_/g, " "),
            detail: event.detail,
            created_at: event.created_at || new Date().toISOString(),
          };
          app.addLiveActivity(activity, detailed);
          if (event.phase === "sandbox" && event.status === "completed")
            app.setSandboxStatus("started");
        }
        if (event.type === "done") succeeded = true;
      });
    } catch (e) {
      if (activeRequest.current?.external) return;
      if (e instanceof Error && e.name !== "AbortError") {
        setError(e.message);
        setRetryRegenerate(started);
        if (!started) app.setMessages(previous);
        else if (!assistant.content) app.setMessages(base);
        if (
          !regenerate &&
          (!resume || resumeInput) &&
          (!started || (resumeInput && !received))
        )
          app.setPrompt(prompt);
      } else if (controller.signal.aborted) {
        app.notify(
          "Generation stopped",
          "Any partial response is kept in this conversation.",
        );
        setRetryRegenerate(started);
        if (runRef.current || app.agentRun)
          app.setAgentRun({
            ...(runRef.current || app.agentRun)!,
            status: "stopped",
            phase: "blocked",
            finishedAt: new Date().toISOString(),
          });
        if (!started) app.setMessages(previous);
        else if (!assistant.content) app.setMessages(base);
      }
    } finally {
      if (activeRequest.current?.controller === controller)
        activeRequest.current = null;
      setLoading(false);
      if (
        succeeded &&
        !assistant.content &&
        ["waiting", "needs_input", "blocked"].includes(
          runRef.current?.status || "",
        )
      )
        app.setMessages(base);
      if (succeeded) setAttachments([]);
      await app.refresh();
      await app.refreshActivity();
    }
  }
  useEffect(() => {
    sendRef.current = send;
  });
  useEffect(() => {
    runRef.current = app.agentRun;
  }, [app.agentRun]);
  useEffect(() => {
    const request = activeRequest.current;
    if (request && request.conversationId !== app.conversationId) {
      request.external = true;
      request.controller.abort();
    }
  }, [app.conversationId]);
  useEffect(() => {
    if (
      loading ||
      error ||
      !runStatus ||
      !["waiting", "running"].includes(runStatus) ||
      !app.conversationId ||
      !app.selectedModel?.connectionId
    )
      return;
    const staleDelay =
      runStatus === "running"
        ? Math.max(
            1000,
            60000 -
              (Date.now() - new Date(runUpdatedAt || Date.now()).getTime()),
          )
        : 0;
    const timer = setTimeout(
      () => void sendRef.current?.(false, true),
      staleDelay || (pendingCommandId ? 3000 : 700),
    );
    return () => clearTimeout(timer);
  }, [
    loading,
    error,
    runStatus,
    runUpdatedAt,
    pendingCommandId,
    app.conversationId,
    app.selectedModel?.connectionId,
  ]);
  async function attach(files: FileList | null) {
    if (!files) return;
    const added = [];
    for (const file of Array.from(files).slice(0, 5 - attachments.length)) {
      if (file.size > 100000) {
        app.notify(
          "File is too large",
          "Attach text or code files up to 100 KB.",
          "error",
        );
        continue;
      }
      if (
        file.type &&
        !/text|json|javascript|typescript|xml|yaml|csv/.test(file.type) &&
        !file.name.match(
          /\.(md|txt|py|ts|tsx|js|jsx|json|yaml|yml|css|html|sql|go|rs|toml)$/i,
        )
      ) {
        app.notify(
          "Unsupported attachment",
          "Use text or code files.",
          "error",
        );
        continue;
      }
      added.push({ name: file.name, content: await file.text() });
    }
    setAttachments([...attachments, ...added]);
  }
  return (
    <div className="chat-panel">
      <div className="chat-toolbar">
        <div className="chat-tabs">
          <button className="active">
            <MessageIcon /> Chat
          </button>
          <button onClick={() => app.navigate("workspace")}>
            <Code2 size={15} /> Workspace
          </button>
        </div>
        <div className="context-controls">
          <button
            className="context-button model-context"
            onClick={() => app.setModelOpen(true)}
          >
            <Sparkles size={14} />
            <span>{app.selectedModel?.name || "Select model"}</span>
            <ChevronDown size={12} />
          </button>
          <button
            className={cn("context-button", app.repo && "selected")}
            onClick={() => app.setRepoOpen(true)}
          >
            <Github size={15} />
            <span>{app.repo ? app.repo.name : "Repo"}</span>
            <ChevronDown size={12} />
          </button>
          <button
            className={cn("context-button", !app.repo && "muted")}
            onClick={() =>
              app.repo ? app.setBranchOpen(true) : app.setRepoOpen(true)
            }
          >
            <GitBranch size={15} />
            <span>{app.branch || "Branch"}</span>
            <ChevronDown size={12} />
          </button>
        </div>
      </div>
      <div className="chat-scroll" ref={scroll}>
        {(loading || app.agentRun) && (
          <div className="run-container">
            <AgentRunPanel
              run={app.agentRun}
              loading={loading}
              onResume={() => void send(false, true)}
            />
          </div>
        )}
        {app.messages.length ? (
          <div className="messages">
            {app.messages.map((m, i) => (
              <div className={cn("message", m.role)} key={m.id}>
                <div className="message-avatar">
                  {m.role === "assistant" ? (
                    <Logo size={23} />
                  ) : (
                    <span>{app.user?.name?.[0]?.toUpperCase() || "Y"}</span>
                  )}
                </div>
                <div className="message-body">
                  <div className="message-author">
                    <strong>
                      {m.role === "assistant" ? "Open Agent" : "You"}
                    </strong>
                    {m.role === "assistant" && <span>AI</span>}
                  </div>
                  {m.content ? (
                    <Markdown content={m.content} />
                  ) : loading && i === app.messages.length - 1 ? (
                    <div className="thinking">
                      <i />
                      <i />
                      <i />
                      <span>{statusMessage || "Thinking"}</span>
                    </div>
                  ) : null}
                  {m.role === "assistant" && m.content && (
                    <div className="message-actions">
                      <button
                        onClick={async () => {
                          await navigator.clipboard.writeText(m.content);
                          setCopied(m.id);
                          setTimeout(() => setCopied(null), 1500);
                        }}
                      >
                        {copied === m.id ? (
                          <Check size={13} />
                        ) : (
                          <Copy size={13} />
                        )}{" "}
                        {copied === m.id ? "Copied" : "Copy"}
                      </button>
                      {i === app.messages.length - 1 && (
                        <button
                          onClick={() => void send(true)}
                          disabled={loading}
                        >
                          <RefreshCw size={13} /> Regenerate
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="welcome">
            <div className="welcome-badge">
              <Sparkles size={12} />
              <span>YOUR AUTONOMOUS ENGINEERING PARTNER</span>
            </div>
            <div className="welcome-logo">
              <Logo size={58} />
              <i className="welcome-orbit" />
              <i className="welcome-orbit second" />
            </div>
            <h1>
              What will you build today<span>?</span>
            </h1>
            <p>
              From idea to production. Plan, code, test, and ship with an AI
              team
              <br className="desktop-break" /> that works alongside you.
            </p>
            <div className="welcome-features">
              <span>
                <Sparkles size={12} /> Autonomous execution
              </span>
              <i />
              <span>
                <TestTube2 size={12} /> Live verification
              </span>
              <i />
              <span>
                <Code2 size={12} /> Daytona sandbox
              </span>
            </div>
            <div className="suggestion-grid">
              {suggestions.map((s) => (
                <button
                  key={s.title}
                  className="suggestion-card"
                  onClick={() => {
                    app.setPrompt(s.prompt);
                    textarea.current?.focus();
                  }}
                >
                  <div className={cn("suggestion-icon", s.color)}>
                    <s.icon size={19} />
                  </div>
                  <div>
                    <strong>{s.title}</strong>
                    <span>{s.description}</span>
                  </div>
                  <ArrowUpRight size={15} />
                </button>
              ))}
            </div>
            <button
              className="welcome-repo"
              onClick={() => app.setRepoOpen(true)}
            >
              <Github size={16} />
              <span>
                Give your agent context. <strong>Connect a repository</strong>
              </span>
              <ArrowRight size={14} />
            </button>
          </div>
        )}
        {notice && (
          <div className="chat-notice" role="status">
            {notice}
          </div>
        )}
        {error && (
          <div className="inline-error chat-error" role="alert">
            <span>{error}</span>
            <button
              onClick={() =>
                void send(
                  app.agentRun?.status === "failed" ||
                    app.agentRun?.status === "blocked"
                    ? false
                    : retryRegenerate,
                  app.agentRun?.status === "failed" ||
                    app.agentRun?.status === "blocked",
                )
              }
              disabled={loading}
            >
              <RefreshCw size={13} /> Retry
            </button>
          </div>
        )}
      </div>
      <div className="composer-wrap">
        <div className={cn("composer", loading && "generating")}>
          {attachments.length > 0 && (
            <div className="attachments">
              {attachments.map((a, i) => (
                <span key={i}>
                  <FileCode2 size={13} />
                  {a.name}
                  <button
                    onClick={() =>
                      setAttachments(attachments.filter((_, n) => n !== i))
                    }
                    aria-label={`Remove ${a.name}`}
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          )}
          <textarea
            ref={textarea}
            value={app.prompt}
            onChange={(e) => app.setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                void send();
              }
            }}
            placeholder="Describe what you want to build, or ask anything…"
            rows={2}
            maxLength={16000}
            aria-label="Message composer"
          />
          <div className="composer-actions">
            <div className="composer-left">
              <button
                className="icon-button attach-button"
                title="Attach text or code files"
                onClick={() => fileInput.current?.click()}
              >
                <Paperclip size={17} />
              </button>
              <input
                ref={fileInput}
                type="file"
                multiple
                hidden
                onChange={(e) => void attach(e.target.files)}
              />
              <span className="composer-divider" />
              <button
                className={cn("model-button", app.selectedModel && "selected")}
                onClick={() => app.setModelOpen(true)}
              >
                <Sparkles size={15} />
                <span>{app.selectedModel?.name || "Select model"}</span>
                <ChevronDown size={12} />
                {!app.selectedModel && <small>Free</small>}
              </button>
              <button
                className="agent-mode"
                onClick={() =>
                  app.notify(
                    "Agent mode",
                    "Autonomous mode plans, edits, installs dependencies, runs tests, and continues unfinished work. Daytona starts automatically when needed.",
                  )
                }
              >
                <span /> Agent
              </button>
            </div>
            <div className="composer-right">
              <span className="keyboard-hint">⌘ ↵</span>
              {loading ? (
                <button
                  className="send-button stop"
                  onClick={() => abort.current?.abort()}
                  aria-label="Stop generation"
                >
                  <Square size={15} />
                </button>
              ) : (
                <button
                  className="send-button"
                  onClick={() => void send()}
                  disabled={!app.prompt.trim()}
                  aria-label="Send message"
                >
                  <ArrowUp size={19} />
                </button>
              )}
            </div>
          </div>
        </div>
        <div className="composer-footer">
          <span>
            Open Agent can make mistakes. Review changes before committing.
          </span>
          <span>
            <ShieldIcon /> Your code stays yours.
          </span>
        </div>
      </div>
    </div>
  );
}
function MessageIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
    >
      <path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z" />
    </svg>
  );
}
function ShieldIcon() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
    >
      <path d="M12 3 4 6v6c0 5 8 9 8 9s8-4 8-9V6l-8-3Z" />
      <path d="m8 12 3 3 5-6" />
    </svg>
  );
}
