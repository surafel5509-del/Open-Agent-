import type { AgentActivity, AgentRun } from "./agent";

export type ChatEvent =
  | { type: "text"; text: string }
  | ({
      type: "activity";
      tool: string;
      status: string;
    } & Partial<AgentActivity>)
  | { type: "notice"; message: string }
  | { type: "status"; message: string }
  | { type: "run"; run: AgentRun }
  | { type: "project"; projectId: string }
  | { type: "error"; error: string }
  | { type: "done" }
  | { type: "ping" };

export async function responseError(
  response: Response,
  fallback = "The agent could not start. Please retry.",
): Promise<string> {
  const body = await response.text().catch(() => "");
  if (body.trim()) {
    try {
      const data = JSON.parse(body);
      const message =
        typeof data?.error === "string"
          ? data.error
          : typeof data?.error?.message === "string"
            ? data.error.message
            : typeof data?.message === "string"
              ? data.message
              : "";
      if (message) return message.slice(0, 500);
    } catch {
      if (
        response.headers.get("content-type")?.includes("text/plain") &&
        body.length < 500 &&
        !body.includes("<")
      )
        return body.trim();
    }
  }
  if (response.status === 401)
    return "Your session expired. Sign in again and retry.";
  if (response.status === 403)
    return "The request was blocked. Refresh the page and try again.";
  if (response.status === 429)
    return "The provider or workspace is rate-limited. Wait a moment and retry.";
  if (
    response.status === 502 ||
    response.status === 503 ||
    response.status === 504
  )
    return "The AI service is temporarily unavailable or timed out. Try again, or choose another verified model.";
  if (response.status >= 500)
    return "The agent service returned an error. Please retry; if it continues, reconnect your provider in Settings.";
  return response.status === 200
    ? fallback
    : `${fallback} (HTTP ${response.status})`;
}

export function parseChatFrame(frame: string): ChatEvent | null {
  const lines = frame.split(/\r\n|\n|\r/);
  const data = lines
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).replace(/^ /, ""))
    .join("\n");
  if (!data.trim()) return null;
  try {
    const event = JSON.parse(data);
    if (!event || typeof event !== "object" || typeof event.type !== "string")
      return null;
    if (event.type === "text" && typeof event.text === "string") return event;
    if (
      event.type === "activity" &&
      typeof event.tool === "string" &&
      typeof event.status === "string"
    )
      return event;
    if (
      (event.type === "notice" || event.type === "status") &&
      typeof event.message === "string"
    )
      return event;
    if (
      event.type === "run" &&
      event.run &&
      typeof event.run.id === "string" &&
      typeof event.run.status === "string"
    )
      return event;
    if (event.type === "project" && typeof event.projectId === "string")
      return event;
    if (event.type === "error" && typeof event.error === "string") return event;
    if (event.type === "done" || event.type === "ping") return event;
  } catch {
    throw new Error("The agent stream was interrupted. Please retry.");
  }
  return null;
}

export async function readChatStream(
  response: Response,
  onEvent: (event: ChatEvent) => void,
) {
  if (!response.body)
    throw new Error("Streaming is unavailable. Please retry.");
  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("text/event-stream")) {
    if (contentType.includes("application/json"))
      throw new Error(
        await responseError(
          response,
          "The agent returned an unexpected response. Please retry.",
        ),
      );
    throw new Error("The agent returned an unexpected response. Please retry.");
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finished = false;
  const process = (frame: string) => {
    const event = parseChatFrame(frame);
    if (!event) return;
    if (event.type === "done") finished = true;
    onEvent(event);
  };
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const frames = buffer.split(/\r\n\r\n|\r\n\n|\n\r\n|\n\n|\r\r/);
      buffer = frames.pop() || "";
      for (const frame of frames) process(frame);
    }
    buffer += decoder.decode();
    if (buffer.trim()) process(buffer);
    if (!finished)
      throw new Error(
        "The agent connection ended before completion. Any partial response is kept; please retry.",
      );
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
}
