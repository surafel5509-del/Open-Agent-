"use client";
import {
  Activity,
  CheckCircle2,
  Clock3,
  Cpu,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { AgentRunPanel } from "./agent-run-panel";
import { useWorkspace } from "./workspace-context";
import { Button } from "./ui/button";
import { EmptyState } from "./ui/empty-state";
import { relativeTime } from "@/lib/utils";
export function ActivityPage() {
  const app = useWorkspace();
  return (
    <div className="page-content">
      <div className="page-heading">
        <div>
          <span className="eyebrow">EVERY ACTION, VISIBLE</span>
          <h1>Usage & activity</h1>
          <p>Track your agent’s work, tool execution, and project progress.</p>
        </div>
        <Button variant="secondary" onClick={() => void app.refreshActivity()}>
          <RefreshCw size={15} /> Refresh
        </Button>
      </div>
      {app.agentRun && (
        <div className="activity-run-summary">
          <AgentRunPanel run={app.agentRun} loading={false} />
        </div>
      )}
      <div className="stats-grid">
        <div>
          <Activity size={20} />
          <strong>{app.events.length}</strong>
          <span>Recorded events</span>
        </div>
        <div>
          <CheckCircle2 size={20} />
          <strong>
            {app.events.filter((e) => e.status === "completed").length}
          </strong>
          <span>Completed actions</span>
        </div>
        <div>
          <Cpu size={20} />
          <strong>{app.projects.length}</strong>
          <span>Projects</span>
        </div>
        <div>
          <ShieldCheck size={20} />
          <strong>
            {app.agentRun?.checks.filter((check) => check.status === "passed")
              .length || 0}
          </strong>
          <span>Checks passed</span>
        </div>
        <div>
          <Clock3 size={20} />
          <strong>{app.conversations.length}</strong>
          <span>Conversations</span>
        </div>
      </div>
      {app.events.length ? (
        <div className="activity-page-list">
          {app.events.map((e) => (
            <div key={e.id}>
              <span className="activity-page-dot" />
              <div>
                <strong>{e.agent}</strong>
                <p>{e.message}</p>
              </div>
              <span className="status-badge">{e.status}</span>
              <small>{relativeTime(e.created_at)}</small>
            </div>
          ))}
        </div>
      ) : (
        <div className="large-empty">
          <EmptyState
            icon={Activity}
            title="Your agent’s work, in real time"
            description="Once you start a conversation, file operations, automatic sandbox setup, commands, and verification results will appear here."
          />
        </div>
      )}
    </div>
  );
}
