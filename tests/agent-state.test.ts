import { describe, expect, it } from "vitest";
import {
  asksForInput,
  changedFiles,
  commandPhase,
  continuationReason,
  createAgentRun,
  executionIntent,
  freshCheck,
  needsVerification,
  normalizeAgentRun,
  taskProgress,
  toolPhase,
} from "@/lib/agent";

const id = "11111111-1111-4111-8111-111111111111";

describe("autonomous agent state", () => {
  it("normalizes durable checkpoints and rejects malformed state", () => {
    const run = createAgentRun(id, "project");
    expect(normalizeAgentRun(JSON.parse(JSON.stringify(run)))).toMatchObject({
      id,
      status: "running",
      round: 0,
      maxRounds: 12,
      projectId: "project",
    });
    expect(normalizeAgentRun({})).toBeNull();
    expect(normalizeAgentRun({ ...run, plan: null })).toBeNull();
    expect(normalizeAgentRun({ ...run, changes: {} })).toBeNull();
  });
  it("tracks real plan progress and changed files", () => {
    const run = createAgentRun(id);
    run.plan = [
      { id: "1", title: "Implement", agent: "Coding", status: "completed" },
      { id: "2", title: "Test", agent: "Testing", status: "running" },
    ];
    run.changes = { created: 2, edited: 1, deleted: 1 };
    expect(taskProgress(run)).toBe(50);
    expect(changedFiles(run)).toBe(4);
    expect(continuationReason(run, "stop")).toMatch(/verify_project/i);
    run.changes = { created: 0, edited: 0, deleted: 0 };
    expect(continuationReason(run, "stop")).toMatch(/unfinished plan/i);
  });
  it("invalidates old checks when files change again", () => {
    const run = createAgentRun(id);
    run.changes.created = 1;
    run.checks = [
      {
        id: "check",
        name: "Tests",
        command: "npm test",
        status: "passed",
        checkedAt: "2026-12-15T10:00:00.000Z",
      },
    ];
    expect(needsVerification(run)).toBe(false);
    run.lastChangeAt = "2026-12-15T10:01:00.000Z";
    expect(freshCheck(run, run.checks[0])).toBe(false);
    expect(needsVerification(run)).toBe(true);
    expect(continuationReason(run, "stop")).toMatch(/verify_project/i);
    run.checks[0].checkedAt = "2026-12-15T10:02:00.000Z";
    expect(needsVerification(run)).toBe(false);
  });
  it("does not complete failed checks or pending commands", () => {
    const run = createAgentRun(id);
    run.checks = [
      { id: "check", name: "Tests", command: "npm test", status: "failed" },
    ];
    expect(continuationReason(run, "stop")).toMatch(/fix and rerun/i);
    run.checks = [];
    run.pendingCommand = {
      id: "command",
      sessionId: "session",
      commandId: "cmd",
      command: "npm test",
      name: "Tests",
      startedAt: new Date().toISOString(),
      timeout: 120,
    };
    expect(continuationReason(run, "stop")).toMatch(/still running/i);
  });
  it("distinguishes actual execution intent from explanation and explicit questions", () => {
    expect(
      executionIntent("Implement a responsive dashboard and run tests."),
    ).toBe(true);
    expect(executionIntent("Explain how to build a dashboard.")).toBe(false);
    expect(
      executionIntent("Help me build an app. First, ask me a few questions."),
    ).toBe(false);
    expect(executionIntent("How do I run tests?")).toBe(false);
    expect(
      executionIntent("Review my project and suggest a focused refactor."),
    ).toBe(false);
    expect(executionIntent("Debug this issue and propose a fix.")).toBe(false);
  });
  it("does not treat routine offers to continue as a blocker", () => {
    expect(asksForInput("What would you like to build?")).toBe(true);
    expect(asksForInput("Please provide the missing API key.")).toBe(true);
    expect(asksForInput("Would you like me to continue?")).toBe(false);
    expect(asksForInput("Should I continue with the implementation?")).toBe(
      false,
    );
  });
  it("maps live operations to their specific animation phases", () => {
    expect(toolPhase("create_file")).toBe("creating");
    expect(toolPhase("edit_file")).toBe("editing");
    expect(toolPhase("delete_file")).toBe("deleting");
    expect(toolPhase("initialize_sandbox")).toBe("sandbox");
    expect(commandPhase("npm install")).toBe("installing");
    expect(commandPhase("npm test")).toBe("testing");
    expect(commandPhase("npm run lint")).toBe("verifying");
  });
});
