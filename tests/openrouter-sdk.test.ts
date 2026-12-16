import { afterEach, describe, expect, it, vi } from "vitest";
import { isStepCount, streamText, tool } from "ai";
import { z } from "zod";
import { getModel } from "@/lib/server/providers";

const modelId = "nvidia/nemotron-3.5-super-vl:free";
function chunk(delta: Record<string, unknown>, finish: string | null = null) {
  return {
    id: "gen-test",
    model: modelId,
    choices: [{ index: 0, delta, finish_reason: finish }],
  };
}
function sse(chunks: Record<string, unknown>[]) {
  return new Response(
    chunks.map((item) => `data: ${JSON.stringify(item)}\n\n`).join("") +
      "data: [DONE]\n\n",
    { headers: { "Content-Type": "text/event-stream" } },
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("OpenRouter SDK compatibility", () => {
  it("streams the selected model and executes an actual SDK tool loop", async () => {
    const execute = vi.fn(async () => ({ tasks: ["Clarify the idea"] }));
    const requests: Record<string, unknown>[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        requests.push(JSON.parse(String(init.body)));
        if (requests.length === 1)
          return sse([
            chunk({
              role: "assistant",
              tool_calls: [
                {
                  index: 0,
                  id: "call_1",
                  type: "function",
                  function: { name: "plan", arguments: '{"tasks":[]}' },
                },
              ],
            }),
            chunk({}, "tool_calls"),
          ]);
        return sse([
          chunk({
            role: "assistant",
            content: "What would you like to build?",
          }),
          chunk({}, "stop"),
        ]);
      }),
    );
    const model = await getModel("openrouter", modelId, "test");
    const result = streamText({
      model,
      instructions: "Ask a few questions.",
      prompt: "Build an application",
      tools: {
        plan: tool({
          description: "Plan",
          inputSchema: z.object({ tasks: z.array(z.string()) }),
          execute,
        }),
      },
      stopWhen: isStepCount(8),
      maxRetries: 0,
    });
    const events = [];
    for await (const event of result.stream) events.push(event);
    expect(events).toContainEqual(
      expect.objectContaining({ type: "tool-call", toolName: "plan" }),
    );
    expect(events).toContainEqual(
      expect.objectContaining({ type: "tool-result", toolName: "plan" }),
    );
    expect(events).toContainEqual(
      expect.objectContaining({
        type: "text-delta",
        text: "What would you like to build?",
      }),
    );
    expect(execute).toHaveBeenCalledOnce();
    expect(requests).toHaveLength(2);
    expect(requests[0]).toMatchObject({
      model: modelId,
      stream: true,
      stream_options: { include_usage: true },
      tools: [{ type: "function", function: { name: "plan" } }],
    });
    expect(requests[1].messages).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ role: "tool", tool_call_id: "call_1" }),
      ]),
    );
  });
});
