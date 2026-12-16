import { beforeEach, describe, expect, it, vi } from "vitest";
import { agentRuntime } from "@/lib/server/agent-runtime";
import { createAgentRun } from "@/lib/agent";
import { event, updateRow } from "@/lib/server/database";

vi.mock("@/lib/server/database", () => ({
  tables: { conversations: "oa_conversations" },
  event: vi.fn(async () => ({})),
  updateRow: vi.fn(async () => ({})),
}));
const id = "11111111-1111-4111-8111-111111111111";
const conversation = "22222222-2222-4222-8222-222222222222";
beforeEach(() => vi.clearAllMocks());

describe("agent runtime checkpoints", () => {
  it("sends and persists live run and activity updates", async () => {
    const send = vi.fn();
    const runtime = agentRuntime({
      userId: id,
      conversationId: conversation,
      run: createAgentRun(id),
      send,
      workspace: vi.fn(),
    });
    await runtime.emit({
      tool: "create_file",
      phase: "creating",
      agent: "Coding",
      message: "Creating src/app/page.tsx",
      status: "running",
    });
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "activity",
        phase: "creating",
        status: "running",
      }),
    );
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "run",
        run: expect.objectContaining({
          phase: "creating",
          lastActivity: "Creating src/app/page.tsx",
        }),
      }),
    );
    expect(updateRow).toHaveBeenCalledWith(
      "oa_conversations",
      conversation,
      expect.objectContaining({
        agent_run: expect.objectContaining({ phase: "creating" }),
      }),
    );
    expect(event).toHaveBeenCalledWith(
      id,
      "Coding",
      "creating",
      "Creating src/app/page.tsx",
      expect.objectContaining({
        conversationId: conversation,
        status: "running",
      }),
    );
  });
  it("clears an active phase after a completed operation without clearing blockers", async () => {
    const send = vi.fn();
    const runtime = agentRuntime({
      userId: id,
      conversationId: conversation,
      run: createAgentRun(id),
      send,
      workspace: vi.fn(),
    });
    await runtime.emit({
      tool: "edit_file",
      phase: "editing",
      agent: "Coding",
      message: "Editing",
      status: "running",
    });
    await runtime.emit({
      tool: "edit_file",
      phase: "editing",
      agent: "Coding",
      message: "Edited",
      status: "completed",
    });
    expect(runtime.run).toMatchObject({
      phase: "working",
      lastActivity: "Edited",
    });
    await runtime.update({ status: "needs_input", phase: "blocked" });
    await runtime.emit({
      tool: "request_input",
      phase: "blocked",
      agent: "Orchestrator",
      message: "Provide requirements",
      status: "completed",
    });
    expect(runtime.run).toMatchObject({
      status: "needs_input",
      phase: "blocked",
    });
  });
});
