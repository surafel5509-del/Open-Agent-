import type { ModelMessage } from "ai";
import type { AgentRun } from "@/lib/agent";
import {
  asksForInput,
  changedFiles,
  continuationReason,
  failedChecks,
  needsVerification,
  unresolvedTasks,
} from "@/lib/agent";
import type { AgentStreamPart } from "./chat";

export type AgentRound = {
  stream: AsyncIterable<AgentStreamPart>;
  response?: PromiseLike<{ messages: ModelMessage[] }>;
};
export type AutonomousOptions = {
  getRun: () => AgentRun;
  update: (patch: Partial<AgentRun>) => Promise<void>;
  messages: ModelMessage[];
  supportsTools: boolean;
  actionable?: boolean;
  startRound: (messages: ModelMessage[], round: number) => AgentRound;
  poll?: () => Promise<unknown>;
  verify?: () => Promise<unknown>;
  maxRoundsPerRequest?: number;
  maxTimeMs?: number;
};

function outputSummary(value: unknown) {
  if (!value || typeof value !== "object") return "";
  const result = value as {
    stdout?: string;
    stderr?: string;
    exitCode?: number;
    running?: boolean;
    message?: string;
    checks?: unknown[];
  };
  if (result.running) return "Command is still running.";
  if (result.exitCode !== undefined)
    return `Exit ${result.exitCode}. ${[result.stdout, result.stderr].filter(Boolean).join("\n").slice(-2500)}`;
  if (result.message) return result.message;
  if (result.checks)
    return `Verification checks: ${JSON.stringify(result.checks).slice(-2500)}`;
  return "";
}

export async function* autonomousAgentStream(
  options: AutonomousOptions,
): AsyncIterable<AgentStreamPart> {
  const transcript = [...options.messages];
  const start = Date.now();
  let rounds = 0;
  let noProgress = 0;
  let noActionRounds = 0;
  const maxRounds = options.maxRoundsPerRequest ?? 2;
  const maxTime = options.maxTimeMs ?? 210000;
  const waiting = async () => {
    await options.update({
      status: "waiting",
      phase: options.getRun().pendingCommand ? "working" : "thinking",
    });
  };
  while (true) {
    let run = options.getRun();
    if (
      run.status === "stopped" ||
      run.status === "failed" ||
      run.status === "needs_input" ||
      run.status === "blocked"
    ) {
      yield { type: "finish", finishReason: "stop" };
      return;
    }
    if (run.pendingCommand && options.poll) {
      const result = await options.poll();
      run = options.getRun();
      if (run.pendingCommand) {
        yield {
          type: "status",
          message: `Still running: ${run.pendingCommand.name}. The agent will continue automatically.`,
        };
        await waiting();
        yield { type: "finish", finishReason: "stop" };
        return;
      }
      const summary = outputSummary(result);
      if (summary)
        transcript.push({
          role: "user",
          content: `Sandbox command completed. ${summary}`,
        });
    }
    if (
      run.verificationQueue?.length &&
      options.verify &&
      !run.pendingCommand &&
      !failedChecks(run).length
    ) {
      const result = await options.verify();
      run = options.getRun();
      if (run.pendingCommand) {
        yield {
          type: "status",
          message: `Running verification: ${run.pendingCommand.name}`,
        };
        await waiting();
        yield { type: "finish", finishReason: "stop" };
        return;
      }
      const summary = outputSummary(result);
      if (summary)
        transcript.push({
          role: "user",
          content: `Verification update. ${summary}`,
        });
      if (run.verificationQueue?.length) continue;
    }
    if (run.round >= run.maxRounds) {
      const unfinished = Boolean(
        unresolvedTasks(run).length ||
        failedChecks(run).length ||
        needsVerification(run),
      );
      if (
        unfinished &&
        run.maxRounds < 48 &&
        (run.actionSteps || run.commands || changedFiles(run))
      ) {
        await options.update({
          maxRounds: run.maxRounds + 12,
          status: "waiting",
          phase: "thinking",
        });
        yield {
          type: "status",
          message:
            "Progress saved. Extending the autonomous work limit and continuing automatically…",
        };
        yield { type: "finish", finishReason: "stop" };
        return;
      }
      if (unfinished) {
        await options.update({
          status: "blocked",
          phase: "blocked",
          lastError:
            "The autonomous step limit was reached. Review the remaining plan or failed checks, then resume.",
        });
        yield {
          type: "notice",
          message:
            "The autonomous step limit was reached. The work is saved; review the remaining tasks or failed checks and resume when ready.",
        };
      } else if (
        options.actionable &&
        !changedFiles(run) &&
        !run.commands &&
        !run.actionSteps &&
        !run.verificationUnavailable
      ) {
        await options.update({
          status: "blocked",
          phase: "blocked",
          lastError:
            "The autonomous step limit was reached without an executed action. Resume or select another tool-capable model.",
        });
        yield {
          type: "notice",
          message:
            "No action was executed before the step limit. The work is saved; resume or select another tool-capable model.",
        };
      } else
        await options.update({
          status: "completed",
          phase: "completed",
          finishedAt: new Date().toISOString(),
        });
      yield { type: "finish", finishReason: "stop" };
      return;
    }
    if (rounds >= maxRounds || Date.now() - start >= maxTime) {
      await waiting();
      yield {
        type: "status",
        message: "Progress saved. Continuing the task automatically…",
      };
      yield { type: "finish", finishReason: "stop" };
      return;
    }
    rounds++;
    const round = run.round + 1;
    await options.update({ round, status: "running", phase: "thinking" });
    const result = options.startRound(transcript, round);
    let text = "";
    let finishReason = "";
    let terminal = false;
    let calls = 0;
    let actionCalls = 0;
    for await (const part of result.stream) {
      if (part.type === "finish") {
        terminal = true;
        finishReason = part.finishReason || "stop";
        if (finishReason === "error") {
          yield part;
          return;
        }
        continue;
      }
      if (part.type === "error") {
        yield part;
        return;
      }
      if (part.type === "text-delta" && typeof part.text === "string")
        text += part.text;
      if (part.type === "tool-call") {
        calls++;
        if (
          part.toolName &&
          ![
            "plan",
            "update_task",
            "request_input",
            "delegate",
            "remember",
          ].includes(part.toolName)
        )
          actionCalls++;
      }
      if (part.type === "tool-error") {
        await options.update({
          phase: "failed",
          lastError: `${part.toolName || "Tool"} failed. Inspect the tool output and retry.`,
        });
      }
      if (
        part.type === "notice" &&
        typeof part.message === "string" &&
        part.message.includes("same model without tools")
      )
        await options.update({ toolsRejected: true });
      yield part;
    }
    if (!terminal) return;
    run = options.getRun();
    if (calls)
      await options.update({
        steps: run.steps + calls,
        actionSteps: (run.actionSteps || 0) + actionCalls,
      });
    run = options.getRun();
    if (run.status === "needs_input") {
      yield { type: "finish", finishReason: "stop" };
      return;
    }
    if (
      asksForInput(text) &&
      options.supportsTools &&
      !run.toolsRejected &&
      !changedFiles(run) &&
      !failedChecks(run).length &&
      !run.pendingCommand &&
      finishReason === "stop"
    ) {
      await options.update({ status: "needs_input", phase: "blocked" });
      yield { type: "finish", finishReason: "stop" };
      return;
    }
    if (run.toolsRejected || !options.supportsTools) {
      await options.update(
        options.actionable
          ? {
              status: "blocked",
              phase: "blocked",
              lastError:
                "This model cannot execute tools. Select a tool-capable model to complete the requested work.",
            }
          : {
              status: "completed",
              phase: "completed",
              finishedAt: new Date().toISOString(),
            },
      );
      yield { type: "finish", finishReason: "stop" };
      return;
    }
    if (
      needsVerification(run) &&
      !run.pendingCommand &&
      !failedChecks(run).length &&
      options.verify
    ) {
      const verification = await options.verify();
      run = options.getRun();
      const summary = outputSummary(verification);
      if (summary)
        transcript.push({
          role: "user",
          content: `Automatic verification. ${summary}`,
        });
      if (run.pendingCommand) {
        await waiting();
        yield {
          type: "status",
          message: `Verification is running: ${run.pendingCommand.name}. The agent will continue automatically.`,
        };
        yield { type: "finish", finishReason: "stop" };
        return;
      }
    }
    let reason = continuationReason(run, finishReason);
    if (
      !reason &&
      options.actionable &&
      !actionCalls &&
      !changedFiles(run) &&
      !run.commands &&
      !run.actionSteps &&
      !run.verificationUnavailable &&
      !run.pendingCommand &&
      finishReason === "stop"
    ) {
      noActionRounds++;
      if (noActionRounds >= 3 || run.round >= 3) {
        await options.update({
          status: "blocked",
          phase: "blocked",
          lastError:
            "The model did not execute the requested work after repeated prompts. Resume or select another tool-capable model.",
        });
        yield {
          type: "notice",
          message:
            "The model did not execute the requested work after repeated prompts. The run is saved; resume or choose another tool-capable model.",
        };
        yield { type: "finish", finishReason: "stop" };
        return;
      }
      reason =
        "The requested implementation or execution has not started. Use the available tools to inspect, implement, or execute the actual task; do not only describe what you would do.";
    } else if (
      actionCalls ||
      changedFiles(run) ||
      run.commands ||
      run.actionSteps ||
      run.verificationUnavailable
    )
      noActionRounds = 0;
    if (!reason) {
      await options.update({
        status: "completed",
        phase: "completed",
        finishedAt: new Date().toISOString(),
      });
      yield { type: "finish", finishReason };
      return;
    }
    if (!calls && !text.trim() && !changedFiles(run)) noProgress++;
    else noProgress = 0;
    if (noProgress >= 2) {
      await options.update({
        status: "blocked",
        phase: "blocked",
        lastError:
          "The selected model stopped making progress. Resume or choose another model.",
      });
      yield {
        type: "notice",
        message:
          "The selected model stopped making progress. The work is saved; resume or choose another model.",
      };
      yield { type: "finish", finishReason: "stop" };
      return;
    }
    if (result.response) {
      try {
        const response = await result.response;
        if (response.messages?.length) transcript.push(...response.messages);
      } catch {
        if (text.trim()) transcript.push({ role: "assistant", content: text });
      }
    } else if (text.trim())
      transcript.push({ role: "assistant", content: text });
    transcript.push({
      role: "user",
      content: `Continue autonomously. ${reason} Keep the same model and do not repeat completed work. If genuinely blocked by missing user input or external access, say exactly what is needed.`,
    });
    if (rounds >= maxRounds || Date.now() - start >= maxTime) {
      await waiting();
      yield {
        type: "status",
        message: "Progress saved. Continuing the task automatically…",
      };
      yield { type: "finish", finishReason: "stop" };
      return;
    }
    yield { type: "status", message: "Continuing unfinished work…" };
  }
}
