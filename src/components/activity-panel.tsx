"use client";
import { useState } from "react";
import {
  Activity,
  ArrowUpRight,
  Brain,
  Bug,
  ChevronRight,
  Circle,
  Code2,
  FolderKanban,
  Globe,
  PanelRightClose,
  Search,
  Sparkles,
  Terminal,
  TestTube2,
  X,
} from "lucide-react";
import { useWorkspace } from "./workspace-context";
import { cn, relativeTime } from "@/lib/utils";
import {
  activeAgentRun,
  phaseLabels,
  type AgentActivity,
  type AgentPhase,
} from "@/lib/agent";
import { AgentPhaseIcon } from "./agent-run-panel";
import { Logo } from "./logo";

const team = [
  {
    name: "Orchestrator",
    role: "Plans & coordinates",
    icon: Sparkles,
    color: "orange",
  },
  {
    name: "Coding Agent",
    role: "Writes & edits code",
    icon: Code2,
    color: "blue",
  },
  {
    name: "Testing Agent",
    role: "Validates your work",
    icon: TestTube2,
    color: "green",
  },
  {
    name: "Research Agent",
    role: "Finds trusted sources",
    icon: Search,
    color: "purple",
  },
  {
    name: "Debugging Agent",
    role: "Fixes root causes",
    icon: Bug,
    color: "orange",
  },
  {
    name: "Browser Agent",
    role: "Inspects live interfaces",
    icon: Globe,
    color: "blue",
  },
  {
    name: "Project Manager",
    role: "Tracks the plan",
    icon: FolderKanban,
    color: "purple",
  },
  {
    name: "Memory Agent",
    role: "Keeps useful context",
    icon: Brain,
    color: "green",
  },
];

export function ActivityPanel({ onClose }: { onClose: () => void }) {
  const app = useWorkspace();
  const [tab, setTab] = useState("activity");
  const [allAgents, setAllAgents] = useState(false);
  const active = activeAgentRun(app.agentRun);
  const stored = app.events
    .filter(
      (event) =>
        !app.conversationId ||
        !event.conversation_id ||
        event.conversation_id === app.conversationId,
    )
    .map((event): AgentActivity => ({
      id: String(event.metadata?.activity_id || event.id),
      tool: String(event.metadata?.tool || event.type),
      status:
        event.status === "error"
          ? "error"
          : event.status === "running"
            ? "running"
            : "completed",
      phase: (String(event.metadata?.phase || event.type) in phaseLabels
        ? String(event.metadata?.phase || event.type)
        : "working") as AgentPhase,
      agent: event.agent,
      message: event.message,
      detail:
        typeof event.metadata?.detail === "string"
          ? event.metadata.detail
          : undefined,
      created_at: event.created_at,
    }));
  const merged = new Map<string, AgentActivity>();
  for (const event of [...stored, ...app.liveActivities])
    merged.set(event.id, event);
  const events = [...merged.values()].sort(
    (a, b) =>
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  );
  return (
    <aside className="activity-panel">
      <div className="activity-header">
        <div>
          <Activity size={17} />
          <strong>Agent activity</strong>
        </div>
        <button
          className="icon-button"
          onClick={onClose}
          aria-label="Hide activity panel"
        >
          <PanelRightClose size={16} />
        </button>
      </div>
      <div className="activity-tabs">
        <button
          className={cn(tab === "activity" && "active")}
          onClick={() => setTab("activity")}
        >
          Activity <span>{events.length}</span>
        </button>
        <button
          className={cn(tab === "details" && "active")}
          onClick={() => setTab("details")}
        >
          Details
        </button>
        <div className="live-indicator">
          <i className={active ? "live" : ""} />
          {active ? "Live" : "Idle"}
        </div>
      </div>
      <div className="activity-scroll">
        {tab === "details" ? (
          <div className="details-content">
            <h4>PROJECT CONTEXT</h4>
            <div>
              <span>Repository</span>
              <strong>{app.repo?.full_name || "Not selected"}</strong>
            </div>
            <div>
              <span>Branch</span>
              <strong>{app.branch || "—"}</strong>
            </div>
            <div>
              <span>Model</span>
              <strong>{app.selectedModel?.name || "Not selected"}</strong>
            </div>
            <div>
              <span>Sandbox</span>
              <strong>
                {app.sandboxStatus ||
                  (app.agentRun?.sandboxReady
                    ? "started"
                    : "Auto-starts when needed")}
              </strong>
            </div>
            <div>
              <span>Project</span>
              <strong>{app.project?.name || "Auto-created when needed"}</strong>
            </div>
            <div>
              <span>Run status</span>
              <strong>{app.agentRun?.status || "Ready"}</strong>
            </div>
            <div>
              <span>Tool steps</span>
              <strong>{app.agentRun?.steps || 0}</strong>
            </div>
            <div>
              <span>Checks passed</span>
              <strong>
                {app.agentRun?.checks.filter(
                  (check) => check.status === "passed",
                ).length || 0}
              </strong>
            </div>
            {app.project?.summary && <p>{app.project.summary}</p>}
          </div>
        ) : events.length ? (
          <div className="event-list">
            {events.slice(0, 35).map((event) => (
              <div
                className={cn(
                  "event-item",
                  event.status === "running" && "is-running",
                  event.status === "error" && "is-error",
                )}
                key={event.id}
                data-phase={event.phase}
              >
                <div
                  className={cn(
                    "event-dot",
                    event.status === "error" && "error",
                    event.phase,
                  )}
                >
                  {event.status === "error" ? (
                    <X size={12} />
                  ) : (
                    <AgentPhaseIcon phase={event.phase} size={12} />
                  )}
                </div>
                <div>
                  <strong>
                    {event.agent}{" "}
                    <span>{phaseLabels[event.phase] || event.tool}</span>
                  </strong>
                  <p>{event.message}</p>
                  {event.detail && (
                    <small className="event-detail" title={event.detail}>
                      {event.detail}
                    </small>
                  )}
                  <small>{relativeTime(event.created_at)}</small>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="activity-empty">
            <div className={cn("activity-orbit", active && "running")}>
              <div />
              <div />
              <Logo size={32} />
            </div>
            <h3>{active ? "Your agent is working" : "Ready when you are"}</h3>
            <p>
              {active
                ? "Live file changes, commands, and verification will appear here."
                : "Your agent’s plan, tools, and progress will appear here."}
            </p>
            <div className="activity-stages">
              <span>
                <Circle size={10} /> Plan
              </span>
              <i />
              <span>
                <Circle size={10} /> Build
              </span>
              <i />
              <span>
                <Circle size={10} /> Test
              </span>
            </div>
            {active && (
              <div className="activity-skeleton" aria-hidden="true">
                <span />
                <span />
                <span />
              </div>
            )}
          </div>
        )}
        <div className="agent-team">
          <div className="section-label">
            YOUR AGENT TEAM <span>7 specialists</span>
          </div>
          {team.slice(0, allAgents ? team.length : 3).map((agent) => (
            <div className="agent-row" key={agent.name}>
              <div className={cn("agent-icon", agent.color)}>
                <agent.icon size={15} />
              </div>
              <div>
                <strong>{agent.name}</strong>
                <span>{agent.role}</span>
              </div>
              <span
                className={cn(
                  "agent-ready",
                  active &&
                    (agent.name === "Orchestrator" ||
                      agent.name === `${app.liveActivities[0]?.agent} Agent`) &&
                    "busy",
                )}
              >
                {active &&
                (agent.name === "Orchestrator" ||
                  agent.name === `${app.liveActivities[0]?.agent} Agent`)
                  ? "Working"
                  : "Ready"}
              </span>
            </div>
          ))}
          <button
            className="text-link"
            onClick={() => setAllAgents(!allAgents)}
          >
            {allAgents ? "Show fewer agents" : "View all agents"}{" "}
            <ChevronRight size={13} />
          </button>
        </div>
      </div>
      <div className="sandbox-card">
        <div className="sandbox-icon">
          <Terminal size={19} />
        </div>
        <div>
          <strong>Daytona sandbox</strong>
          <span>
            {app.sandboxStatus ||
              (app.agentRun?.sandboxReady
                ? "started"
                : app.daytonaConfigured
                  ? "Auto-starts when needed"
                  : "Connect to enable execution")}
          </span>
        </div>
        <button
          className="icon-button"
          onClick={() => app.navigate("settings/daytona")}
          aria-label="Configure Daytona"
        >
          <ArrowUpRight size={17} />
        </button>
      </div>
      <div className="activity-footer">
        <ShieldIcon />
        <span>Isolated execution. Your code stays yours.</span>
      </div>
    </aside>
  );
}
function ShieldIcon() {
  return (
    <svg
      width="13"
      height="13"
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
