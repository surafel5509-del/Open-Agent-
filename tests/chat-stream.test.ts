import { describe, expect, it, vi } from "vitest";
import {
  parseChatFrame,
  readChatStream,
  responseError,
} from "@/lib/chat-stream";
import {
  encodeChatEvent,
  providerErrorMessage,
  relayAgentStream,
  toolCallingRejected,
  withToolFallback,
  type AgentStreamPart,
} from "@/lib/server/chat";

function response(
  chunks: (string | Uint8Array)[],
  headers = { "Content-Type": "text/event-stream" },
) {
  const encoder = new TextEncoder();
  return new Response(
    new ReadableStream({
      start(controller) {
        for (const chunk of chunks)
          controller.enqueue(
            typeof chunk === "string" ? encoder.encode(chunk) : chunk,
          );
        controller.close();
      },
    }),
    { headers },
  );
}
async function* parts(items: AgentStreamPart[]) {
  for (const item of items) yield item;
}

describe("chat HTTP and SSE handling", () => {
  it("never exposes the native empty JSON error", async () => {
    expect(await responseError(new Response(null, { status: 500 }))).toMatch(
      /service returned an error/i,
    );
    expect(await responseError(new Response(null, { status: 503 }))).toMatch(
      /temporarily unavailable|timed out/i,
    );
    expect(await responseError(new Response(null, { status: 401 }))).toMatch(
      /sign in/i,
    );
    expect(
      await responseError(
        new Response("<html>Gateway error</html>", { status: 502 }),
      ),
    ).not.toMatch(/<html>|json/i);
  });
  it("returns actionable API errors and plain text errors", async () => {
    expect(
      await responseError(
        new Response(JSON.stringify({ error: "Reconnect your provider." }), {
          status: 400,
        }),
      ),
    ).toBe("Reconnect your provider.");
    expect(
      await responseError(
        new Response(JSON.stringify({ error: { message: "Rate limited" } }), {
          status: 429,
        }),
      ),
    ).toBe("Rate limited");
    expect(
      await responseError(
        new Response("Try later", {
          status: 503,
          headers: { "Content-Type": "text/plain" },
        }),
      ),
    ).toBe("Try later");
  });
  it("decodes split UTF-8, CRLF and multiline event data", async () => {
    const event = encodeChatEvent({ type: "text", text: "Hello 🌍" }).replace(
      /\n/g,
      "\r\n",
    );
    const bytes = new TextEncoder().encode(event);
    const cut = bytes.findIndex((byte) => byte === 0xf0) + 2;
    const collected: string[] = [];
    await readChatStream(
      response([
        bytes.slice(0, 1),
        bytes.slice(1, cut),
        bytes.slice(cut),
        ": keepalive\r\n\r\n",
        'data: {"type":"done"}\r\n\r\n',
      ]),
      (e) => {
        if (e.type === "text") collected.push(e.text);
      },
    );
    expect(collected).toEqual(["Hello 🌍"]);
    expect(parseChatFrame('data: {"type":"text",\ndata: "text":"ok"}')).toEqual(
      { type: "text", text: "ok" },
    );
  });
  it("ignores heartbeats and rejects premature completion or malformed frames", async () => {
    await expect(
      readChatStream(
        response(['data: {"type":"ping"}\n\n', 'data: {"type":"done"}\n\n']),
        () => {},
      ),
    ).resolves.toBeUndefined();
    await expect(
      readChatStream(
        response(['data: {"type":"text","text":"partial"}\n\n']),
        () => {},
      ),
    ).rejects.toThrow(/ended before completion/i);
    await expect(
      readChatStream(response(["data: broken\n\n"]), () => {}),
    ).rejects.toThrow(/stream was interrupted/i);
  });
  it("rejects unexpected response types without exposing HTML", async () => {
    await expect(
      readChatStream(
        response(["<html>"], { "Content-Type": "text/html" }),
        () => {},
      ),
    ).rejects.toThrow(/unexpected response/i);
  });
});

describe("agent stream lifecycle", () => {
  it("relays tool activity, saves final output once and emits done", async () => {
    const events: unknown[] = [];
    const saves: unknown[] = [];
    const completion: boolean[] = [];
    await relayAgentStream(
      parts([
        { type: "tool-call", toolName: "plan" },
        { type: "tool-result", toolName: "plan" },
        { type: "text-delta", text: "What " },
        { type: "text-delta", text: "will you build?" },
        {
          type: "finish",
          finishReason: "stop",
          totalUsage: { inputTokens: 3 },
        },
      ]),
      (e) => events.push(e),
      {
        save: async (...args) => {
          saves.push(args);
        },
        complete: async (success) => {
          completion.push(success);
        },
      },
    );
    expect(events).toEqual(
      expect.arrayContaining([
        { type: "activity", tool: "plan", status: "running" },
        { type: "activity", tool: "plan", status: "completed" },
        { type: "done" },
      ]),
    );
    expect(saves).toEqual([
      ["What will you build?", { inputTokens: 3 }, false],
    ]);
    expect(completion).toEqual([true]);
  });
  it("reports provider objects, retains partial output and does not emit success", async () => {
    const events: unknown[] = [];
    const saves: unknown[] = [];
    await relayAgentStream(
      parts([
        { type: "text-delta", text: "Partial" },
        { type: "error", error: { code: 429, message: "Rate limit" } },
      ]),
      (e) => events.push(e),
      {
        save: async (...args) => {
          saves.push(args);
        },
        complete: async () => {},
      },
    );
    expect(events).toContainEqual({
      type: "error",
      error: expect.stringMatching(/rate limit/i),
    });
    expect(events).not.toContainEqual({ type: "done" });
    expect(saves).toEqual([["Partial", undefined, true]]);
  });
  it("detects empty, aborted and prematurely closed streams", async () => {
    for (const items of [
      [],
      [{ type: "finish", finishReason: "stop" }],
      [{ type: "abort" }],
    ]) {
      const events: unknown[] = [];
      await relayAgentStream(parts(items), (e) => events.push(e), {
        save: async () => {},
        complete: async () => {},
        aborted: () => items[0]?.type === "abort",
      });
      if (items[0]?.type === "abort")
        expect(events).toContainEqual({ type: "done" });
      else
        expect(events).toContainEqual({
          type: "error",
          error: expect.any(String),
        });
    }
  });
  it("reports internal SDK timeouts instead of treating them as user stops", async () => {
    const events: unknown[] = [];
    await relayAgentStream(
      parts([{ type: "abort", reason: "timeout" }]),
      (e) => events.push(e),
      { save: async () => {}, complete: async () => {}, aborted: () => false },
    );
    expect(events).toContainEqual({
      type: "error",
      error: expect.stringMatching(/timed out/i),
    });
    expect(events).not.toContainEqual({ type: "done" });
  });
  it("sanitizes provider errors and never suggests a paid fallback", () => {
    expect(providerErrorMessage({ code: 402, message: "No credits" })).toMatch(
      /no paid model was substituted/i,
    );
    expect(providerErrorMessage({ message: "key sk-abc123" })).toBe(
      "key [redacted]",
    );
    expect(
      providerErrorMessage({
        error: { code: 429, message: "Too many requests" },
      }),
    ).toMatch(/rate limit/i);
  });
  it("retries the same model without tools only for explicit tool rejection before output", async () => {
    const retry = vi.fn(() =>
      parts([
        { type: "text-delta", text: "Here are a few questions." },
        { type: "finish", finishReason: "stop" },
      ]),
    );
    const events: AgentStreamPart[] = [];
    for await (const event of withToolFallback(
      parts([
        {
          type: "error",
          error: {
            code: 404,
            message: "No endpoints found that support tool use.",
          },
        },
      ]),
      retry,
      true,
    ))
      events.push(event);
    expect(events).toContainEqual({
      type: "notice",
      message: expect.stringMatching(/same model without tools/i),
    });
    expect(events).toContainEqual({
      type: "text-delta",
      text: "Here are a few questions.",
    });
    expect(retry).toHaveBeenCalledOnce();
    expect(
      toolCallingRejected({
        message: "No endpoints found that support tool use.",
      }),
    ).toBe(true);
  });
  it("does not retry a rate limit or duplicate output after a tool call", async () => {
    const retry = vi.fn(() => parts([]));
    for await (const _ of withToolFallback(
      parts([{ type: "error", error: { code: 429, message: "Rate limit" } }]),
      retry,
      true,
    ))
      void _;
    for await (const _ of withToolFallback(
      parts([
        { type: "tool-call", toolName: "plan" },
        { type: "error", error: { message: "Invalid tools" } },
      ]),
      retry,
      true,
    ))
      void _;
    expect(retry).not.toHaveBeenCalled();
  });
});
