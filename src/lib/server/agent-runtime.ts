import type { AgentActivity, AgentRun } from "@/lib/agent";
import type { ChatEvent } from "@/lib/chat-stream";
import type { Sandbox } from "@daytona/sdk";
import { event, tables, updateRow } from "./database";

export type AgentWorkspace = {
  projectId: string;
  repo?: string;
  sandbox: Sandbox;
};
export type AgentRuntime = {
  run: AgentRun;
  workspace: () => Promise<AgentWorkspace>;
  emit: (
    activity: Omit<AgentActivity, "id" | "created_at"> & { id?: string },
  ) => Promise<void>;
  update: (patch: Partial<AgentRun>) => Promise<void>;
  checkpoint: () => Promise<void>;
};

export function agentRuntime(options: {
  userId: string;
  conversationId: string;
  run: AgentRun;
  send: (event: ChatEvent) => void;
  workspace: () => Promise<AgentWorkspace>;
}): AgentRuntime {
  const runtime: AgentRuntime = {
    run: options.run,
    workspace: options.workspace,
    async update(patch) {
      runtime.run = {
        ...runtime.run,
        ...patch,
        updatedAt: new Date().toISOString(),
      };
      options.send({ type: "run", run: { ...runtime.run } });
      await runtime.checkpoint();
    },
    async checkpoint() {
      try {
        await updateRow(tables.conversations, options.conversationId, {
          agent_run: runtime.run,
        });
      } catch (error) {
        console.error(
          "[agent] Could not checkpoint run:",
          error instanceof Error ? error.message : "unknown",
        );
      }
    },
    async emit(activity) {
      const id = activity.id || crypto.randomUUID();
      const now = new Date().toISOString();
      options.send({ type: "activity", ...activity, id, created_at: now });
      runtime.run = {
        ...runtime.run,
        lastActivity: activity.message.slice(0, 300),
        updatedAt: now,
      };
      if (activity.status === "running" && activity.phase !== "working") {
        runtime.run = { ...runtime.run, phase: activity.phase, updatedAt: now };
      }
      if (activity.status === "error") {
        runtime.run = {
          ...runtime.run,
          phase: "failed",
          lastError: activity.message,
          updatedAt: now,
        };
      }
      if (activity.status === "completed" && activity.phase === "passed")
        runtime.run = { ...runtime.run, phase: "passed" };
      if (
        activity.status === "completed" &&
        runtime.run.phase === activity.phase &&
        !["working", "blocked", "failed", "passed", "completed"].includes(
          activity.phase,
        )
      )
        runtime.run = { ...runtime.run, phase: "working" };
      options.send({ type: "run", run: { ...runtime.run } });
      await runtime.checkpoint();
      await event(
        options.userId,
        activity.agent,
        activity.phase,
        activity.message,
        {
          projectId: runtime.run.projectId,
          conversationId: options.conversationId,
          status: activity.status,
          metadata: {
            run_id: runtime.run.id,
            tool: activity.tool,
            phase: activity.phase,
            detail: activity.detail,
            activity_id: id,
          },
        },
      );
    },
  };
  return runtime;
}
