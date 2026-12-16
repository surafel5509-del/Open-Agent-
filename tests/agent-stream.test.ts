import { describe, expect, it, vi } from "vitest";
import {
  autonomousAgentStream,
  type AgentRound,
} from "@/lib/server/agent-stream";
import { createAgentRun, type AgentRun } from "@/lib/agent";
import type { AgentStreamPart } from "@/lib/server/chat";

const id = "11111111-1111-4111-8111-111111111111";
function round(parts: AgentStreamPart[] = []): AgentRound {
  return {
    stream: (async function* () {
      yield* parts;
    })(),
  };
}
function fixture(run = createAgentRun(id), actionable = false) {
  let state = run;
  const update = vi.fn(async (patch: Partial<AgentRun>) => {
    state = { ...state, ...patch };
  });
  const startRound = vi.fn(() =>
    round([
      { type: "text-delta", text: "Done." },
      { type: "finish", finishReason: "stop" },
    ]),
  );
  const options = {
    getRun: () => state,
    update,
    messages: [],
    supportsTools: true,
    actionable,
    startRound,
    maxRoundsPerRequest: 3,
  };
  return { options, update, startRound, state: () => state };
}
async function collect(stream: AsyncIterable<AgentStreamPart>) {
  const parts: AgentStreamPart[] = [];
  for await (const part of stream) parts.push(part);
  return parts;
}

describe("autonomous rounds", () => {
  it("continues an actionable request instead of treating prose as completion", async () => {
    const f = fixture(createAgentRun(id), true);
    f.startRound.mockImplementation(() =>
      round([
        { type: "text-delta", text: "I will implement it." },
        { type: "finish", finishReason: "stop" },
      ]),
    );
    const parts = await collect(autonomousAgentStream(f.options));
    expect(f.startRound).toHaveBeenCalledTimes(3);
    expect(f.state().status).toBe("blocked");
    expect(
      parts.some(
        (p) =>
          p.type === "notice" && String(p.message).includes("did not execute"),
      ),
    ).toBe(true);
  });
  it("does not count planning alone as execution", async () => {
    const f = fixture(createAgentRun(id), true);
    f.startRound.mockImplementation(() =>
      round([
        { type: "tool-call", toolName: "plan" },
        { type: "text-delta", text: "Plan ready." },
        { type: "finish", finishReason: "stop" },
      ]),
    );
    await collect(autonomousAgentStream(f.options));
    expect(f.state()).toMatchObject({
      status: "blocked",
      steps: 3,
      actionSteps: 0,
    });
  });
  it("persists waiting between requests without resetting the no-action limit", async () => {
    const f = fixture(createAgentRun(id), true);
    f.options.maxRoundsPerRequest = 1;
    f.startRound.mockImplementation(() =>
      round([
        { type: "text-delta", text: "I will implement it." },
        { type: "finish", finishReason: "stop" },
      ]),
    );
    await collect(autonomousAgentStream(f.options));
    expect(f.state()).toMatchObject({ status: "waiting", round: 1 });
    await collect(autonomousAgentStream(f.options));
    expect(f.state()).toMatchObject({ status: "waiting", round: 2 });
    await collect(autonomousAgentStream(f.options));
    expect(f.state()).toMatchObject({ status: "blocked", round: 3 });
  });
  it("monitors pending commands without rerunning them", async () => {
    const run = createAgentRun(id);
    run.pendingCommand = {
      id: "command",
      sessionId: "session",
      commandId: "cmd",
      command: "npm test",
      name: "Tests",
      startedAt: new Date().toISOString(),
      timeout: 120,
    };
    const f = fixture(run);
    const poll = vi.fn(async () => ({ running: true }));
    const parts = await collect(autonomousAgentStream({ ...f.options, poll }));
    expect(poll).toHaveBeenCalledOnce();
    expect(f.startRound).not.toHaveBeenCalled();
    expect(f.state().status).toBe("waiting");
    expect(
      parts.some(
        (p) =>
          p.type === "status" && String(p.message).includes("Still running"),
      ),
    ).toBe(true);
  });
  it("waits for genuine missing input instead of looping", async () => {
    const f = fixture(createAgentRun(id), true);
    f.startRound.mockImplementation(() =>
      round([
        { type: "text-delta", text: "What would you like to build?" },
        { type: "finish", finishReason: "stop" },
      ]),
    );
    await collect(autonomousAgentStream(f.options));
    expect(f.startRound).toHaveBeenCalledOnce();
    expect(f.state()).toMatchObject({
      status: "needs_input",
      phase: "blocked",
    });
  });
  it("extends the round limit automatically when real work is unfinished", async () => {
    const run = createAgentRun(id);
    run.round = run.maxRounds;
    run.actionSteps = 4;
    run.plan = [
      { id: "task", title: "Implement", agent: "Coding", status: "running" },
    ];
    const f = fixture(run);
    const parts = await collect(autonomousAgentStream(f.options));
    expect(f.state()).toMatchObject({ status: "waiting", maxRounds: 24 });
    expect(
      parts.some(
        (part) =>
          part.type === "status" && String(part.message).includes("Extending"),
      ),
    ).toBe(true);
  });
  it("blocks unresolved plans at the round limit", async () => {
    const run = createAgentRun(id);
    run.round = run.maxRounds;
    run.plan = [
      { id: "task", title: "Implement", agent: "Coding", status: "running" },
    ];
    const f = fixture(run);
    const parts = await collect(autonomousAgentStream(f.options));
    expect(f.state().status).toBe("blocked");
    expect(parts.some((p) => p.type === "notice")).toBe(true);
  });
  it("marks a tool-incapable model blocked for actionable work, not completed", async () => {
    const f = fixture(createAgentRun(id), true);
    f.options.supportsTools = false;
    await collect(autonomousAgentStream(f.options));
    expect(f.state()).toMatchObject({ status: "blocked", phase: "blocked" });
  });
  it("allows an explanatory response to complete normally", async () => {
    const f = fixture();
    await collect(autonomousAgentStream(f.options));
    expect(f.state()).toMatchObject({
      status: "completed",
      phase: "completed",
    });
    expect(f.startRound).toHaveBeenCalledOnce();
  });
});
