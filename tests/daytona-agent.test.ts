import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Sandbox } from "@daytona/sdk";
import type { AgentCommand } from "@/lib/agent";
import {
  ensureSandbox,
  pollAgentCommand,
  startAgentCommand,
} from "@/lib/server/daytona";
import { db } from "@/lib/supabase/server";

const sdk = vi.hoisted(() => ({ create: vi.fn(), get: vi.fn() }));
vi.mock("@daytona/sdk", () => ({
  Daytona: class {
    create = sdk.create;
    get = sdk.get;
  },
}));
vi.mock("@/lib/supabase/server", () => ({ db: vi.fn() }));
vi.mock("@/lib/server/database", () => ({
  tables: {
    settings: "settings",
    projects: "projects",
    sandboxes: "sandboxes",
  },
  updateRow: vi.fn(async () => ({})),
}));

const user = "11111111-1111-4111-8111-111111111111";
const project = "22222222-2222-4222-8222-222222222222";
const sandbox = {
  id: "sandbox-1",
  state: "started",
  labels: { oa_user: user, oa_project: project },
  fs: { createFolder: vi.fn(async () => {}), listFiles: vi.fn(async () => []) },
  process: {
    executeCommand: vi.fn(async () => ({ result: "yes", exitCode: 0 })),
    createSession: vi.fn(async () => {}),
    executeSessionCommand: vi.fn(async () => ({ cmdId: "cmd-1" })),
    getSessionCommand: vi.fn(),
    getSessionCommandLogs: vi.fn(),
    deleteSession: vi.fn(async () => {}),
  },
  start: vi.fn(async () => {}),
  delete: vi.fn(async () => {}),
} as unknown as Sandbox;

let existing: boolean;
function database() {
  return {
    from: (table: string) => {
      const chain = {
        select: () => chain,
        eq: () => chain,
        single: async () =>
          table === "projects"
            ? { data: { id: project, summary: "Known project" } }
            : {
                data: existing
                  ? { id: "session", sandbox_id: "sandbox-1" }
                  : null,
              },
        maybeSingle: async () => ({
          data: existing ? { id: "session", sandbox_id: "sandbox-1" } : null,
        }),
        insert: async () => ({ error: null }),
      };
      return chain;
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  existing = false;
  vi.stubEnv("DAYTONA_API_KEY", "test-key");
  vi.mocked(db).mockResolvedValue(database() as never);
  sdk.create.mockResolvedValue(sandbox);
  sdk.get.mockResolvedValue(sandbox);
});

describe("automatic Daytona agent execution", () => {
  it("creates and initializes a sandbox without a manual initialization request", async () => {
    const result = await ensureSandbox(user, project);
    expect(sdk.create).toHaveBeenCalledWith(
      expect.objectContaining({
        image: "node:22-bookworm",
        autoStopInterval: 60,
        labels: expect.objectContaining({ oa_user: user, oa_project: project }),
      }),
      { timeout: 120 },
    );
    expect(result.sandbox.id).toBe("sandbox-1");
    expect(sandbox.fs.createFolder).toHaveBeenCalledWith("/workspace", "755");
  });
  it("reconnects an existing sandbox rather than creating another", async () => {
    existing = true;
    const result = await ensureSandbox(user, project);
    expect(sdk.get).toHaveBeenCalledWith("sandbox-1");
    expect(sdk.create).not.toHaveBeenCalled();
    expect(result.sandbox.id).toBe("sandbox-1");
  });
  it("starts async commands with a bounded long timeout and safe working directory", async () => {
    const result = await startAgentCommand(
      sandbox,
      "npm test",
      "/workspace/repo",
      7200,
    );
    expect(result).toMatchObject({ commandId: "cmd-1", timeout: 3600 });
    expect(sandbox.process.executeSessionCommand).toHaveBeenCalledWith(
      expect.stringMatching(/^oa-/),
      expect.objectContaining({
        command: "cd '/workspace/repo' && npm test",
        runAsync: true,
      }),
      15,
    );
  });
  it("treats a null Daytona exit code as running until timeout", async () => {
    const pending: AgentCommand = {
      id: "command",
      sessionId: "session",
      commandId: "cmd",
      command: "npm test",
      name: "Tests",
      startedAt: new Date().toISOString(),
      timeout: 120,
    };
    vi.mocked(sandbox.process.getSessionCommand).mockResolvedValue({
      exitCode: null,
    } as never);
    vi.mocked(sandbox.process.getSessionCommandLogs).mockResolvedValue({
      stdout: "running",
      stderr: "",
      output: "running",
    } as never);
    const result = await pollAgentCommand(sandbox, pending);
    expect(result).toMatchObject({ running: true, stdout: "running" });
    expect(sandbox.process.deleteSession).not.toHaveBeenCalled();
  });
  it("reports a real exit code and cleans up the command session", async () => {
    const pending: AgentCommand = {
      id: "command",
      sessionId: "session",
      commandId: "cmd",
      command: "npm test",
      name: "Tests",
      startedAt: new Date().toISOString(),
      timeout: 120,
    };
    vi.mocked(sandbox.process.getSessionCommand).mockResolvedValue({
      exitCode: 0,
    } as never);
    vi.mocked(sandbox.process.getSessionCommandLogs).mockResolvedValue({
      stdout: "passed",
      stderr: "",
      output: "passed",
    } as never);
    const result = await pollAgentCommand(sandbox, pending);
    expect(result).toMatchObject({
      running: false,
      exitCode: 0,
      stdout: "passed",
    });
    expect(sandbox.process.deleteSession).toHaveBeenCalledWith("session");
  });
});
