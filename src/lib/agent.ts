export type AgentPhase =
  | "thinking"
  | "planning"
  | "sandbox"
  | "installing"
  | "reading"
  | "creating"
  | "editing"
  | "deleting"
  | "testing"
  | "verifying"
  | "passed"
  | "failed"
  | "completed"
  | "working"
  | "blocked"
  | "retrying";

export type AgentActivity = {
  id: string;
  tool: string;
  status: "running" | "completed" | "error";
  phase: AgentPhase;
  agent: string;
  message: string;
  detail?: string;
  created_at: string;
};

export type AgentTask = {
  id: string;
  title: string;
  agent: string;
  status: "pending" | "running" | "completed" | "failed";
};

export type AgentCheck = {
  id: string;
  name: string;
  command: string;
  status: "running" | "passed" | "failed";
  exitCode?: number;
  output?: string;
  checkedAt?: string;
};

export type AgentCommand = {
  id: string;
  sessionId: string;
  commandId: string;
  command: string;
  name: string;
  startedAt: string;
  timeout: number;
  output?: string;
};

export type AgentRun = {
  id: string;
  status:
    | "running"
    | "waiting"
    | "needs_input"
    | "completed"
    | "failed"
    | "stopped"
    | "blocked";
  phase: AgentPhase;
  round: number;
  maxRounds: number;
  steps: number;
  actionSteps?: number;
  plan: AgentTask[];
  checks: AgentCheck[];
  changes: { created: number; edited: number; deleted: number };
  commands: number;
  pendingCommand?: AgentCommand;
  verificationQueue?: { name: string; command: string }[];
  verificationUnavailable?: boolean;
  lastChangeAt?: string;
  projectId?: string;
  sandboxReady?: boolean;
  toolsRejected?: boolean;
  lastError?: string;
  lastActivity?: string;
  assistantMessageId?: string;
  assistantText?: string;
  startedAt: string;
  updatedAt: string;
  finishedAt?: string;
};

export const phaseLabels: Record<AgentPhase, string> = {
  thinking: "Thinking",
  planning: "Planning",
  sandbox: "Preparing sandbox",
  installing: "Installing packages",
  reading: "Reading files",
  creating: "Creating file",
  editing: "Editing file",
  deleting: "Deleting file",
  testing: "Running tests",
  verifying: "Verifying changes",
  passed: "Passed",
  failed: "Failed",
  completed: "Completed",
  working: "Working",
  blocked: "Needs attention",
  retrying: "Retrying",
};

export function createAgentRun(id: string, projectId?: string): AgentRun {
  const now = new Date().toISOString();
  return {
    id,
    status: "running",
    phase: "thinking",
    round: 0,
    maxRounds: 12,
    steps: 0,
    actionSteps: 0,
    plan: [],
    checks: [],
    changes: { created: 0, edited: 0, deleted: 0 },
    commands: 0,
    projectId,
    startedAt: now,
    updatedAt: now,
  };
}

export function normalizeAgentRun(value: unknown): AgentRun | null {
  if (!value || typeof value !== "object") return null;
  const run = value as Partial<AgentRun>;
  if (
    typeof run.id !== "string" ||
    !run.id ||
    typeof run.status !== "string" ||
    ![
      "running",
      "waiting",
      "needs_input",
      "completed",
      "failed",
      "stopped",
      "blocked",
    ].includes(run.status) ||
    typeof run.startedAt !== "string" ||
    !run.startedAt ||
    !Array.isArray(run.plan) ||
    !Array.isArray(run.checks)
  )
    return null;
  if (
    !run.changes ||
    typeof run.changes.created !== "number" ||
    typeof run.changes.edited !== "number" ||
    typeof run.changes.deleted !== "number"
  )
    return null;
  return {
    ...createAgentRun(run.id),
    ...run,
    phase: run.phase || "working",
  } as AgentRun;
}

export function activeAgentRun(run: AgentRun | null | undefined) {
  return Boolean(run && (run.status === "running" || run.status === "waiting"));
}

export function taskProgress(run: AgentRun | null | undefined) {
  if (!run?.plan.length) return 0;
  return Math.round(
    (run.plan.filter((task) => task.status === "completed").length /
      run.plan.length) *
      100,
  );
}

export function changedFiles(run: AgentRun) {
  return run.changes.created + run.changes.edited + run.changes.deleted;
}

export function unresolvedTasks(run: AgentRun) {
  return run.plan.filter((task) => task.status !== "completed");
}

export function failedChecks(run: AgentRun) {
  return run.checks.filter((check) => check.status === "failed");
}

export function freshCheck(run: AgentRun, check: AgentCheck) {
  return (
    check.status === "passed" &&
    (!run.lastChangeAt ||
      Boolean(
        check.checkedAt &&
        new Date(check.checkedAt).getTime() >=
          new Date(run.lastChangeAt).getTime(),
      ))
  );
}

export function needsVerification(run: AgentRun) {
  return Boolean(
    changedFiles(run) &&
    !run.verificationUnavailable &&
    !run.checks.some((check) => freshCheck(run, check)),
  );
}

export function isVerificationCommand(command: string) {
  return /\b(npm|pnpm|yarn|bun)\s+(run\s+)?(test|check|lint|typecheck|type-check|build|validate|verify)\b|\b(npx|pnpm|yarn|bunx)\s+(vitest|jest|eslint|tsc|playwright)\b|\b(pytest|unittest|ruff|mypy|go test|cargo (test|check|clippy)|git diff --check)\b/i.test(
    command,
  );
}

export function commandPhase(command: string): AgentPhase {
  if (
    /\b(npm|pnpm|yarn|bun)\s+(ci|install|add|i)\b|\bpip(?:3)?\s+install\b|\b(uv|poetry)\s+(add|sync|install)\b|\bgo\s+mod\s+(download|tidy)\b|\bcargo\s+(fetch|add)\b/i.test(
      command,
    )
  )
    return "installing";
  if (/\b(test|vitest|jest|pytest|unittest|playwright)\b/i.test(command))
    return "testing";
  if (isVerificationCommand(command)) return "verifying";
  if (/\bgit\s+(status|diff)\b/i.test(command)) return "verifying";
  return "working";
}

export function toolPhase(tool: string, input?: unknown): AgentPhase {
  if (tool === "plan" || tool === "update_task") return "planning";
  if (tool === "initialize_sandbox" || tool === "sandbox") return "sandbox";
  if (tool === "install_dependencies") return "installing";
  if (tool === "list_files" || tool === "read_file") return "reading";
  if (tool === "write_file" || tool === "edit_file") return "editing";
  if (tool === "create_file") return "creating";
  if (tool === "delete_file") return "deleting";
  if (tool === "verify_project" || tool === "git_status") return "verifying";
  if (tool === "command_status") return "working";
  if (
    tool === "run_command" &&
    input &&
    typeof input === "object" &&
    "command" in input &&
    typeof input.command === "string"
  )
    return commandPhase(input.command);
  return "working";
}

export function toolLabel(tool: string) {
  return tool
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function asksForInput(text: string) {
  const trimmed = text.trim();
  if (
    /(?:would you like me to|do you want me to|would you like (?:a|an|the)|do you want (?:a|an|the)|should I continue|shall I continue|let me know if you (?:want|would like))/i.test(
      trimmed.slice(-650),
    )
  )
    return false;
  return (
    /\?\s*([`*_]|$)/.test(trimmed) ||
    /(?:please (?:provide|share|tell|confirm|clarify)|could you|can you|what (?:would|do|should|is)|which (?:stack|framework|platform|option))/i.test(
      trimmed.slice(-650),
    )
  );
}

export function executionIntent(message: string) {
  if (
    /^\s*(?:please\s+)?(?:explain|describe|summarize)\b/i.test(message) &&
    !/\b(?:then|also)\s+(?:implement|build|create|fix|edit|run|test)\b/i.test(
      message,
    )
  )
    return false;
  return (
    /\b(build|implement|create|develop|make|write|generate|fix|debug|refactor|edit|update|add|delete|remove|install|test|run|deploy|verify|scaffold|setup|set up|code)\b/i.test(
      message,
    ) &&
    !/\b(only (?:explain|plan|suggest)|do not (?:edit|change|implement)|just (?:explain|plan)|first[, ]+ask|ask me (?:a few |some )?questions|propose (?:a )?fix|suggest (?:a )?(?:focused )?(?:refactor|change|fix)|what (?:is|are)|how (?:do|does|can))\b/i.test(
      message,
    )
  );
}

export function continuationReason(run: AgentRun, finishReason?: string) {
  if (
    run.toolsRejected ||
    run.status === "needs_input" ||
    run.status === "stopped" ||
    run.status === "failed"
  )
    return "";
  if (run.pendingCommand)
    return "A sandbox command is still running. Monitor it and continue when it finishes.";
  if (finishReason === "tool-calls" || finishReason === "length")
    return "Continue the same task from the last tool result; do not restart or repeat completed work.";
  if (failedChecks(run).length)
    return `Fix and rerun the failed checks: ${failedChecks(run)
      .map((check) => check.name)
      .join(
        ", ",
      )}. Do not claim completion until they pass or report an external blocker.`;
  if (run.lastError && run.phase === "failed")
    return `Resolve the last failure: ${run.lastError}. Inspect the output, fix the issue, and rerun the affected command before completing.`;
  if (needsVerification(run))
    return "Files were changed. Run verify_project or appropriate tests, then inspect the actual results before completing.";
  if (unresolvedTasks(run).length)
    return `Continue the unfinished plan: ${unresolvedTasks(run)
      .map((task) => task.title)
      .join("; ")}. Mark each task completed only after it is done.`;
  return "";
}
