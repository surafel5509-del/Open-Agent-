"use client";
import { useState } from "react";
import {
  Activity,
  ArrowUpRight,
  Check,
  ChevronRight,
  Circle,
  Code2,
  Loader2,
  PanelRightClose,
  Sparkles,
  Terminal,
  TestTube2,
} from "lucide-react";
import { useWorkspace } from "./workspace-context";
import { cn, relativeTime } from "@/lib/utils";
import { Logo } from "./logo";

export function ActivityPanel({ onClose }: { onClose: () => void }) {
  const app = useWorkspace();
  const [tab, setTab] = useState("activity");
  const active = app.events.find((e) => e.status === "running");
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
          Activity <span>{app.events.length}</span>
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
              <strong>{app.sandboxStatus || "Not connected"}</strong>
            </div>
            <div>
              <span>Project</span>
              <strong>{app.project?.name || "Not initialized"}</strong>
            </div>
            {app.project?.summary && <p>{app.project.summary}</p>}
          </div>
        ) : app.events.length ? (
          <div className="event-list">
            {app.events.slice(0, 30).map((e) => (
              <div className="event-item" key={e.id}>
                <div
                  className={cn("event-dot", e.status === "error" && "error")}
                >
                  {e.status === "running" ? (
                    <Loader2 size={12} className="spin" />
                  ) : e.status === "error" ? (
                    <XMark />
                  ) : (
                    <Check size={12} />
                  )}
                </div>
                <div>
                  <strong>{e.agent}</strong>
                  <p>{e.message}</p>
                  <small>{relativeTime(e.created_at)}</small>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="activity-empty">
            <div className="activity-orbit">
              <div />
              <div />
              <Logo size={32} />
            </div>
            <h3>Ready when you are</h3>
            <p>Your agent’s plan, tools, and progress will appear here.</p>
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
          </div>
        )}
        <div className="agent-team">
          <div className="section-label">
            YOUR AGENT TEAM <span>7 agents</span>
          </div>
          {[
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
          ].map((a) => (
            <div className="agent-row" key={a.name}>
              <div className={cn("agent-icon", a.color)}>
                <a.icon size={15} />
              </div>
              <div>
                <strong>{a.name}</strong>
                <span>{a.role}</span>
              </div>
              <span className="agent-ready">Ready</span>
            </div>
          ))}
          <button
            className="text-link"
            onClick={() => setTab(tab === "details" ? "activity" : "details")}
          >
            View all agents <ChevronRight size={13} />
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
            {app.sandboxStatus ? app.sandboxStatus : "No sandbox connected"}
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
function XMark() {
  return <span>×</span>;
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
