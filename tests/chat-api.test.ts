import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { streamText } from "ai";
import { POST } from "@/app/api/[...path]/route";
import {
  getConnection,
  discoverModels,
  getModel,
} from "@/lib/server/providers";
import { agentTools } from "@/lib/server/orchestrator";
import { createAgentRun } from "@/lib/agent";
import {
  insertRow,
  listRows,
  deleteRow,
  updateRow,
} from "@/lib/server/database";
import { owned } from "@/lib/supabase/server";
import { ApiError } from "@/lib/server/security";

vi.mock("@/lib/supabase/server", () => ({
  db: vi.fn(async () => ({})),
  requireUser: vi.fn(async () => ({
    id: "11111111-1111-4111-8111-111111111111",
  })),
  owned: vi.fn(),
}));
vi.mock("@/lib/server/database", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  listRows: vi.fn(),
  insertRow: vi.fn(),
  updateRow: vi.fn(),
  deleteRow: vi.fn(),
  event: vi.fn(async () => {}),
}));
vi.mock("@/lib/server/providers", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getConnection: vi.fn(),
  discoverModels: vi.fn(),
  getModel: vi.fn(),
}));
vi.mock("@/lib/server/orchestrator", () => ({
  agentTools: vi.fn(async () => ({ plan: {} })),
  pollPendingCommand: vi.fn(async () => null),
  verifyProject: vi.fn(async () => ({ checks: [] })),
}));
vi.mock("@/lib/server/memory", () => ({
  retrieveMemories: vi.fn(async () => []),
  memoryContext: vi.fn(() => ""),
}));
vi.mock("ai", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  streamText: vi.fn(),
}));

const user = "11111111-1111-4111-8111-111111111111";
const connection = "22222222-2222-4222-8222-222222222222";
const conversation = "33333333-3333-4333-8333-333333333333";
const model = {
  id: "nvidia/nemotron-3.5-super-vl:free",
  name: "NVIDIA: Nemotron",
  provider: "openrouter",
  pricing: "free",
  capabilities: ["Vision", "Tools"],
  availability: "available",
};
const requestBody = {
  message: "Help me build a new application.",
  modelId: model.id,
  connectionId: connection,
  pricing: "free",
};
let rows: {
  id: string;
  role: string;
  content: string;
  metadata?: Record<string, unknown>;
}[] = [];
function request(body: Record<string, unknown> = requestBody) {
  return new NextRequest("http://localhost:3000/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}
function call(body: Record<string, unknown> = requestBody) {
  return POST(request(body), { params: Promise.resolve({ path: ["chat"] }) });
}
function stream(items: Record<string, unknown>[]) {
  vi.mocked(streamText).mockImplementation(
    () =>
      ({
        stream: (async function* () {
          for (const item of items) yield item;
        })(),
      }) as unknown as ReturnType<typeof streamText>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  rows = [];
  vi.mocked(getConnection).mockResolvedValue({
    id: connection,
    provider: "openrouter",
    key: "test",
    status: "connected",
    catalog: [model],
    catalog_updated_at: new Date().toISOString(),
  });
  vi.mocked(getModel).mockResolvedValue(
    {} as Awaited<ReturnType<typeof getModel>>,
  );
  vi.mocked(owned).mockResolvedValue({ id: conversation });
  vi.mocked(insertRow).mockImplementation(async (table, values) => {
    if (table === "oa_messages") {
      const row = {
        id: `row-${rows.length}`,
        role: String(values.role),
        content: String(values.content),
        metadata: values.metadata as Record<string, unknown>,
      };
      rows.unshift(row);
      return row;
    }
    return { id: conversation, ...values };
  });
  vi.mocked(listRows).mockImplementation(
    async () => rows.map((r) => ({ ...r })) as never,
  );
  vi.mocked(deleteRow).mockImplementation(async (_table, id) => {
    rows = rows.filter((row) => row.id !== id);
  });
  vi.mocked(updateRow).mockImplementation(async (table, id, values) => {
    if (table === "oa_messages")
      rows = rows.map((row) =>
        row.id === id
          ? {
              ...row,
              content: String(values.content ?? row.content),
              metadata: values.metadata as Record<string, unknown>,
            }
          : row,
      );
    return { id, ...values };
  });
  stream([
    { type: "text-delta", text: "What would you like to build?" },
    { type: "finish", finishReason: "stop", totalUsage: { inputTokens: 2 } },
  ]);
});

describe("authenticated chat route", () => {
  it("catches asynchronous chat preflight failures and returns JSON", async () => {
    vi.mocked(getConnection).mockRejectedValue(
      new ApiError(
        "The saved provider key could not be decrypted. Reconnect it in Settings.",
        503,
      ),
    );
    const response = await call();
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      error: expect.stringMatching(/reconnect/i),
    });
  });
  it("returns a JSON error without calling the model when conversation creation fails", async () => {
    vi.mocked(insertRow).mockRejectedValueOnce(
      new ApiError('record "new" has no field "conversation_id"', 500),
    );
    const response = await call();
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      error: 'record "new" has no field "conversation_id"',
    });
    expect(insertRow).toHaveBeenCalledTimes(1);
    expect(insertRow).toHaveBeenCalledWith(
      "oa_conversations",
      expect.objectContaining({
        user_id: user,
        model_id: model.id,
        model_pricing: "free",
      }),
    );
    expect(streamText).not.toHaveBeenCalled();
  });
  it("streams the selected model, saves user and assistant, and emits done", async () => {
    const response = await call();
    expect(response.status).toBe(200);
    expect(response.headers.get("x-conversation-id")).toBe(conversation);
    const body = await response.text();
    expect(body).toContain('"type":"text"');
    expect(body).toContain('"type":"done"');
    expect(rows.map((row) => row.role)).toEqual(["assistant", "user"]);
    expect(rows[0].metadata).toMatchObject({ model: model.id, partial: false });
    expect(agentTools).toHaveBeenCalledWith(
      user,
      undefined,
      conversation,
      {},
      undefined,
      expect.objectContaining({
        run: expect.objectContaining({ id: expect.any(String) }),
      }),
    );
  });
  it("relays actual SDK tool calls without a fake tool result", async () => {
    stream([
      { type: "tool-call", toolName: "plan" },
      { type: "tool-result", toolName: "plan" },
      { type: "text-delta", text: "Plan ready" },
      { type: "finish", finishReason: "stop" },
    ]);
    const response = await call();
    const body = await response.text();
    expect(body).toContain('"tool":"plan","status":"running"');
    expect(body).toContain('"tool":"plan","status":"completed"');
    expect(body).toContain('"type":"done"');
  });
  it("falls back to chat-only when tools are not advertised", async () => {
    vi.mocked(getConnection).mockResolvedValue({
      id: connection,
      provider: "openrouter",
      key: "test",
      status: "connected",
      catalog: [{ ...model, capabilities: ["Vision"] }],
      catalog_updated_at: new Date().toISOString(),
    });
    const response = await call();
    const body = await response.text();
    expect(body).toContain("does not advertise tool calling");
    expect(agentTools).not.toHaveBeenCalled();
  });
  it("returns an actionable SSE provider error without marking success", async () => {
    stream([{ type: "error", error: { code: 429, message: "Rate limit" } }]);
    const response = await call();
    const body = await response.text();
    expect(body).toContain("rate limit");
    expect(body).not.toContain('"type":"done"');
    expect(rows).toHaveLength(1);
  });
  it("retries the same selected model without tools when the provider rejects tool use", async () => {
    vi.mocked(streamText).mockReturnValueOnce({
      stream: (async function* () {
        yield {
          type: "error",
          error: {
            code: 404,
            message: "No endpoints found that support tool use.",
          },
        };
      })(),
    } as unknown as ReturnType<typeof streamText>);
    vi.mocked(streamText).mockReturnValueOnce({
      stream: (async function* () {
        yield { type: "text-delta", text: "What is your idea?" };
        yield { type: "finish", finishReason: "stop" };
      })(),
    } as unknown as ReturnType<typeof streamText>);
    const response = await call();
    const body = await response.text();
    expect(body).toContain("same model without tools");
    expect(body).toContain("What is your idea?");
    expect(body).toContain('"type":"done"');
    expect(streamText).toHaveBeenCalledTimes(2);
    expect(vi.mocked(streamText).mock.calls[1][0]).toMatchObject({
      model: {},
      tools: undefined,
    });
  });
  it("retries a stale catalog without silently switching model", async () => {
    vi.mocked(getConnection).mockResolvedValue({
      id: connection,
      provider: "openrouter",
      key: "test",
      status: "connected",
      catalog: [model],
      catalog_updated_at: null,
    });
    vi.mocked(discoverModels).mockRejectedValue(new Error("network"));
    const response = await call();
    expect(await response.text()).toContain("saved catalog");
    expect(getModel).toHaveBeenCalledWith(
      "openrouter",
      model.id,
      "test",
      undefined,
    );
  });
  it("emits durable run state and a live thinking activity", async () => {
    const response = await call();
    const body = await response.text();
    expect(body).toContain('"type":"run"');
    expect(body).toContain('"type":"activity"');
    expect(body).toContain('"phase":"thinking"');
    expect(updateRow).toHaveBeenCalledWith(
      "oa_conversations",
      conversation,
      expect.objectContaining({
        agent_run: expect.objectContaining({
          id: expect.any(String),
          status: "needs_input",
        }),
      }),
    );
  });
  it("continues a saved run without duplicating the user message", async () => {
    const run = {
      ...createAgentRun("44444444-4444-4444-8444-444444444444"),
      status: "waiting" as const,
      round: 1,
      steps: 1,
      actionSteps: 1,
      assistantMessageId: "assistant",
      assistantText: "Previous update",
    };
    vi.mocked(owned).mockResolvedValue({ id: conversation, agent_run: run });
    rows = [
      { id: "assistant", role: "assistant", content: "Previous update" },
      { id: "user", role: "user", content: requestBody.message },
    ];
    stream([
      { type: "text-delta", text: "Finished." },
      { type: "finish", finishReason: "stop" },
    ]);
    const response = await call({
      ...requestBody,
      conversationId: conversation,
      continueRun: true,
      runId: run.id,
    });
    const body = await response.text();
    expect(body).toContain('"type":"done"');
    expect(rows.filter((row) => row.role === "user")).toHaveLength(1);
    expect(updateRow).toHaveBeenCalledWith(
      "oa_messages",
      "assistant",
      expect.objectContaining({ content: "Previous update\n\nFinished." }),
    );
  });
  it("accepts new input for a saved needs-input run without losing its plan", async () => {
    const run = {
      ...createAgentRun("44444444-4444-4444-8444-444444444444"),
      status: "needs_input" as const,
      plan: [
        {
          id: "task",
          title: "Implement",
          agent: "Coding",
          status: "running" as const,
        },
      ],
    };
    vi.mocked(owned).mockResolvedValue({ id: conversation, agent_run: run });
    rows = [
      {
        id: "assistant",
        role: "assistant",
        content: "What would you like to build?",
      },
      { id: "user", role: "user", content: requestBody.message },
    ];
    stream([
      { type: "text-delta", text: "Working on it." },
      { type: "finish", finishReason: "stop" },
    ]);
    const response = await call({
      ...requestBody,
      message: "Build a dashboard",
      conversationId: conversation,
      continueRun: true,
      newInput: true,
      runId: run.id,
    });
    expect(await response.text()).toContain('"type":"done"');
    expect(rows.filter((row) => row.role === "user")).toHaveLength(2);
    expect(updateRow).toHaveBeenCalledWith(
      "oa_conversations",
      conversation,
      expect.objectContaining({
        agent_run: expect.objectContaining({ id: run.id, plan: run.plan }),
      }),
    );
  });
  it("regeneration does not duplicate the user message", async () => {
    rows = [
      { id: "assistant", role: "assistant", content: "Old response" },
      { id: "user", role: "user", content: requestBody.message },
    ];
    const response = await call({
      ...requestBody,
      conversationId: conversation,
      regenerate: true,
    } as typeof requestBody);
    expect(await response.text()).toContain('"type":"done"');
    expect(rows.filter((row) => row.role === "user")).toHaveLength(1);
    expect(rows.some((row) => row.id === "assistant")).toBe(false);
  });
});
