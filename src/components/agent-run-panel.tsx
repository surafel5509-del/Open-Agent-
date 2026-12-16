"use client";
import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Circle,
  Code2,
  FileCode2,
  FilePlus2,
  Loader2,
  Package,
  Play,
  ShieldCheck,
  Sparkles,
  Terminal,
  TestTube2,
  Trash2,
  X,
} from "lucide-react";
import {
  activeAgentRun,
  changedFiles,
  phaseLabels,
  taskProgress,
  type AgentPhase,
  type AgentRun,
} from "@/lib/agent";
import { cn } from "@/lib/utils";

export function AgentPhaseIcon({
  phase,
  size = 16,
}: {
  phase: AgentPhase;
  size?: number;
}) {
  if (phase === "creating") return <FilePlus2 size={size} />;
  if (phase === "editing") return <Code2 size={size} />;
  if (phase === "deleting") return <Trash2 size={size} />;
  if (phase === "installing") return <Package size={size} />;
  if (phase === "testing") return <TestTube2 size={size} />;
  if (phase === "verifying" || phase === "passed")
    return <ShieldCheck size={size} />;
  if (phase === "failed" || phase === "blocked")
    return <AlertTriangle size={size} />;
  if (phase === "completed") return <CheckCircle2 size={size} />;
  if (phase === "sandbox") return <Terminal size={size} />;
  if (phase === "reading") return <FileCode2 size={size} />;
  if (phase === "planning") return <Sparkles size={size} />;
  return <Sparkles size={size} />;
}

function elapsed(run: AgentRun | null, now: number) {
  if (!run) return "0:00";
  const seconds = Math.max(
    0,
    Math.floor(
      ((run.finishedAt ? new Date(run.finishedAt).getTime() : now) -
        new Date(run.startedAt).getTime()) /
        1000,
    ),
  );
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export function AgentRunPanel({
  run,
  loading,
  onResume,
}: {
  run: AgentRun | null;
  loading: boolean;
  onResume?: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!activeAgentRun(run)) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [run?.status]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!run && !loading) return null;
  const active =
    activeAgentRun(run) ||
    (loading && (!run || run.status === "running" || run.status === "waiting"));
  const status = run?.status || "running";
  const progress = run ? taskProgress(run) : 0;
  const phase = run?.phase || "thinking";
  const label =
    status === "needs_input"
      ? "Waiting for your input"
      : status === "blocked"
        ? "Needs your attention"
        : status === "stopped"
          ? "Stopped"
          : status === "failed"
            ? "Run failed"
            : status === "completed"
              ? "Task completed"
              : status === "waiting"
                ? "Continuing automatically"
                : phaseLabels[phase];
  return (
    <section
      className={cn(
        "agent-run",
        active && "is-active",
        (status === "failed" || status === "blocked" || phase === "failed") &&
          "is-error",
        status === "completed" && "is-complete",
      )}
      aria-label="Agent progress"
      aria-live="polite"
      data-phase={phase}
    >
      <div className="agent-run-top">
        <div className={cn("agent-run-icon", active && "working")}>
          {active ? (
            <AgentPhaseIcon phase={phase} size={19} />
          ) : status === "completed" ? (
            <CheckCircle2 size={19} />
          ) : status === "failed" || status === "blocked" ? (
            <AlertTriangle size={19} />
          ) : (
            <Sparkles size={19} />
          )}
        </div>
        <div className="agent-run-title">
          <strong>{label}</strong>
          <span>
            {run
              ? `Round ${run.round || 1} · ${run.steps} tool ${run.steps === 1 ? "step" : "steps"}`
              : "Preparing the agent and workspace"}
          </span>
        </div>
        <div className="agent-run-time">
          <i className={active ? "live" : ""} />
          {elapsed(run, now)}
        </div>
      </div>
      <div
        className={cn("agent-progress", active && !progress && "indeterminate")}
        role="progressbar"
        aria-label="Task progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress || undefined}
      >
        <span style={{ width: progress ? `${progress}%` : undefined }} />
      </div>
      {run?.plan.length ? (
        <div className="agent-plan">
          {run.plan.slice(0, 6).map((task) => (
            <div key={task.id} className={cn("agent-task", task.status)}>
              <span>
                {task.status === "completed" ? (
                  <Check size={12} />
                ) : task.status === "failed" ? (
                  <X size={12} />
                ) : task.status === "running" ? (
                  <Loader2 size={12} className="spin" />
                ) : (
                  <Circle size={10} />
                )}
              </span>
              <span>{task.title}</span>
              <small>
                {task.status === "running" ? "In progress" : task.status}
              </small>
            </div>
          ))}
        </div>
      ) : active ? (
        <div className="agent-skeleton" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
      ) : null}
      {run?.checks.length || (run && changedFiles(run) > 0) ? (
        <div className="agent-run-meta">
          {run && changedFiles(run) > 0 && (
            <span>
              <Code2 size={12} />
              {changedFiles(run)} file{" "}
              {changedFiles(run) === 1 ? "change" : "changes"}
            </span>
          )}
          {run?.checks.slice(-4).map((check) => (
            <span key={check.id} className={check.status}>
              {check.status === "passed" ? (
                <CheckCircle2 size={12} />
              ) : check.status === "failed" ? (
                <X size={12} />
              ) : (
                <Loader2 size={12} className="spin" />
              )}
              {check.name}
            </span>
          ))}
        </div>
      ) : null}
      {run?.lastError && (status === "blocked" || status === "failed") && (
        <p className="agent-run-error">{run.lastError}</p>
      )}
      {run?.sandboxReady && (
        <div className="agent-sandbox">
          <Terminal size={12} />
          <span>Daytona sandbox ready</span>
          <i />
        </div>
      )}
      {onResume &&
        (status === "blocked" ||
          status === "stopped" ||
          status === "waiting" ||
          status === "failed") &&
        !loading && (
          <button className="agent-resume" onClick={onResume}>
            <Play size={13} /> Resume agent <ArrowRight size={13} />
          </button>
        )}
    </section>
  );
}
