import { Daytona, type Sandbox } from "@daytona/sdk";
import { db } from "@/lib/supabase/server";
import { tables, updateRow } from "./database";
import type { AgentCommand } from "@/lib/agent";
import { ApiError, assert, bounded, safePath, shellQuote } from "./security";
import { githubToken } from "./github";

export const workspacePath = "/workspace";
export async function daytonaClient(userId: string) {
  const supabase = await db();
  const { data } = await supabase
    .from(tables.settings)
    .select("daytona_key")
    .eq("user_id", userId)
    .maybeSingle();
  const key = data?.daytona_key
    ? (await import("./crypto")).decrypt(data.daytona_key)
    : process.env.DAYTONA_API_KEY;
  if (!key)
    throw new ApiError(
      "Connect Daytona in Settings or set DAYTONA_API_KEY on the server.",
      400,
    );
  return new Daytona({
    apiKey: key,
    apiUrl: process.env.DAYTONA_API_URL || "https://app.daytona.io/api",
    requestTimeoutMs: 120000,
  });
}
export async function sandboxFor(userId: string, projectId: string) {
  const supabase = await db();
  const { data: session } = await supabase
    .from(tables.sandboxes)
    .select("*")
    .eq("project_id", projectId)
    .eq("user_id", userId)
    .single();
  if (!session)
    throw new ApiError(
      "Initialize a Daytona sandbox for this project first.",
      400,
    );
  const daytona = await daytonaClient(userId);
  const sandbox = await daytona.get(session.sandbox_id);
  if (
    sandbox.labels?.oa_user !== userId ||
    sandbox.labels?.oa_project !== projectId
  )
    throw new ApiError("Sandbox ownership verification failed.", 403);
  if (sandbox.state !== "started") await sandbox.start(60);
  return { sandbox, session };
}
export async function createSandbox(userId: string, projectId: string) {
  const supabase = await db();
  const { data: project } = await supabase
    .from(tables.projects)
    .select("*")
    .eq("id", projectId)
    .eq("user_id", userId)
    .single();
  if (!project) throw new ApiError("Project not found.", 404);
  const { data: existing } = await supabase
    .from(tables.sandboxes)
    .select("*")
    .eq("project_id", projectId)
    .single();
  if (existing) {
    const found = await sandboxFor(userId, projectId);
    return found.sandbox;
  }
  const daytona = await daytonaClient(userId);
  const sandbox = await daytona.create(
    {
      image: "node:22-bookworm",
      language: "typescript",
      labels: { oa_user: userId, oa_project: projectId, oa_app: "open-agent" },
      resources: { cpu: 2, memory: 4, disk: 10 },
      autoStopInterval: 60,
      autoArchiveInterval: 10080,
    },
    { timeout: 120 },
  );
  const { error } = await supabase.from(tables.sandboxes).insert({
    user_id: userId,
    project_id: projectId,
    sandbox_id: sandbox.id,
    status: sandbox.state || "started",
    workspace_path: workspacePath,
  });
  if (error) {
    await sandbox.delete().catch(() => {});
    throw new ApiError(error.message, 500);
  }
  await sandbox.fs.createFolder(workspacePath, "755");
  return sandbox;
}
export async function ensureSandbox(userId: string, projectId: string) {
  const supabase = await db();
  const { data: project } = await supabase
    .from(tables.projects)
    .select("*")
    .eq("id", projectId)
    .eq("user_id", userId)
    .single();
  if (!project) throw new ApiError("Project not found.", 404);
  const { data: session } = await supabase
    .from(tables.sandboxes)
    .select("id")
    .eq("project_id", projectId)
    .eq("user_id", userId)
    .maybeSingle();
  const sandbox = session
    ? (await sandboxFor(userId, projectId)).sandbox
    : await createSandbox(userId, projectId);
  const root = project.repo_full_name
    ? await cloneRepository(userId, projectId, sandbox)
    : projectRoot();
  if (!project.repo_full_name) {
    const check = await sandbox.process.executeCommand(
      `test -d ${shellQuote(`${root}/.git`)} && echo yes || echo no`,
      root,
      undefined,
      10,
    );
    if (check.result.trim() !== "yes") {
      const init = await sandbox.process.executeCommand(
        "git init -q",
        root,
        undefined,
        15,
      );
      assert(
        init.exitCode === 0,
        "Could not initialize the local project repository.",
      );
    }
  }
  if (!session || !project.summary) {
    const info = await inspectProject(sandbox, root || projectRoot());
    await updateRow(tables.projects, projectId, {
      summary: info.summary,
      languages: info.languages,
      frameworks: info.frameworks,
      updated_at: new Date().toISOString(),
    });
  }
  return { sandbox, project, root: root || projectRoot() };
}
export async function cloneRepository(
  userId: string,
  projectId: string,
  sandbox: Sandbox,
) {
  const supabase = await db();
  const { data: project } = await supabase
    .from(tables.projects)
    .select("*")
    .eq("id", projectId)
    .eq("user_id", userId)
    .single();
  if (!project?.repo_full_name) return;
  const token = await githubToken(userId);
  const root = `${workspacePath}/${project.repo_full_name.split("/")[1]}`;
  const check = await sandbox.process.executeCommand(
    `test -d ${shellQuote(root + "/.git")} && echo yes || echo no`,
    workspacePath,
    undefined,
    10,
  );
  if (check.result.trim() === "yes") {
    await sandbox.git.checkoutBranch(root, project.branch || "main");
    return root;
  }
  const url = `https://github.com/${project.repo_full_name}.git`;
  const branch = project.branch
    ? ` --branch ${shellQuote(project.branch)}`
    : "";
  const clone = await sandbox.process.executeCommand(
    `git clone --depth 1${branch} ${shellQuote(url)} ${shellQuote(root)}`,
    workspacePath,
    {
      GIT_CONFIG_COUNT: "1",
      GIT_CONFIG_KEY_0: "http.https://github.com/.extraheader",
      GIT_CONFIG_VALUE_0: `Authorization: Basic ${Buffer.from(`${token.username}:${token.key}`).toString("base64")}`,
    },
    120,
  );
  assert(
    clone.exitCode === 0,
    "Repository clone failed. Check the GitHub connection and branch.",
  );
  return root;
}
export function projectRoot(repo?: string) {
  return repo ? `${workspacePath}/${repo.split("/")[1]}` : workspacePath;
}
export async function inspectProject(sandbox: Sandbox, root: string) {
  const files = await sandbox.fs.listFiles(root);
  const names = files.map((f) => f.name);
  const languages: string[] = [];
  const frameworks: string[] = [];
  if (names.includes("package.json")) {
    const raw = await sandbox.fs.downloadFile(`${root}/package.json`, 10);
    const pkg = JSON.parse(raw.toString());
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    if (deps.next) frameworks.push("Next.js");
    if (deps.react) frameworks.push("React");
    if (deps.vue) frameworks.push("Vue");
    if (deps.express) frameworks.push("Express");
    if (deps.typescript || names.includes("tsconfig.json"))
      languages.push("TypeScript");
    else languages.push("JavaScript");
  }
  if (names.some((n) => /requirements|pyproject|Pipfile/.test(n)))
    languages.push("Python");
  if (names.includes("go.mod")) languages.push("Go");
  if (names.includes("Cargo.toml")) languages.push("Rust");
  const summary = `Repository contains ${names.length} top-level entries. Languages: ${languages.join(", ") || "not detected"}. Frameworks: ${frameworks.join(", ") || "not detected"}. Top-level: ${names.slice(0, 25).join(", ")}.`;
  return { summary, languages, frameworks, files: names.slice(0, 50) };
}
export async function runCommand(
  sandbox: Sandbox,
  command: string,
  root: string,
  timeout = 60,
) {
  assert(command.length <= 5000, "Command is too long.");
  const seconds = Math.min(
    Math.max(timeout, 1),
    Number(process.env.SANDBOX_TIMEOUT || 120),
  );
  const res = await sandbox.process.executeCommand(
    command,
    root,
    undefined,
    seconds,
  );
  return {
    stdout: bounded(res.result || "", 30000),
    stderr: bounded(
      (res as unknown as { stderr?: string }).stderr || "",
      10000,
    ),
    exitCode: res.exitCode,
  };
}
export async function fileExists(sandbox: Sandbox, root: string, path: string) {
  safePath(path);
  const result = await sandbox.process.executeCommand(
    `test -e ${shellQuote(`${root}/${path}`)} && printf yes || printf no`,
    root,
    undefined,
    10,
  );
  return result.result.trim() === "yes";
}
export async function deleteFile(
  sandbox: Sandbox,
  root: string,
  path: string,
  recursive = false,
) {
  safePath(path);
  if (path === "." || path === "")
    throw new ApiError("The project root cannot be deleted.");
  await sandbox.fs.deleteFile(`${root}/${path}`, recursive);
}
export async function startAgentCommand(
  sandbox: Sandbox,
  command: string,
  root: string,
  timeout = 120,
) {
  assert(command.length <= 5000, "Command is too long.");
  const sessionId = `oa-${crypto.randomUUID()}`;
  await sandbox.process.createSession(sessionId);
  const response = await sandbox.process.executeSessionCommand(
    sessionId,
    {
      command: `cd ${shellQuote(root)} && ${command}`,
      runAsync: true,
      suppressInputEcho: true,
    },
    15,
  );
  if (!response.cmdId) {
    await sandbox.process.deleteSession(sessionId).catch(() => {});
    throw new ApiError("Daytona did not return a command ID.", 502);
  }
  return {
    sessionId,
    commandId: response.cmdId,
    timeout: Math.min(Math.max(timeout, 1), 3600),
  };
}
export async function pollAgentCommand(
  sandbox: Sandbox,
  command: AgentCommand,
) {
  const status = await sandbox.process.getSessionCommand(
    command.sessionId,
    command.commandId,
  );
  const logs = await sandbox.process.getSessionCommandLogs(
    command.sessionId,
    command.commandId,
  );
  const stdout = logs.stdout || logs.output || "";
  const stderr = logs.stderr || "";
  const expired =
    Date.now() - new Date(command.startedAt).getTime() >=
    command.timeout * 1000;
  if (status.exitCode == null && !expired)
    return {
      running: true as const,
      stdout: bounded(stdout, 30000),
      stderr: bounded(stderr, 10000),
    };
  const exitCode = status.exitCode ?? 124;
  await sandbox.process.deleteSession(command.sessionId).catch(() => {});
  return {
    running: false as const,
    exitCode,
    stdout: bounded(stdout, 30000),
    stderr: bounded(
      expired && status.exitCode == null
        ? `${stderr}\nCommand timed out after ${command.timeout} seconds.`
        : stderr,
      10000,
    ),
  };
}
export async function listFiles(sandbox: Sandbox, root: string, path = "") {
  const relative = safePath(path || ".");
  const target = relative === "." ? root : `${root}/${relative}`;
  const files = await sandbox.fs.listFiles(target);
  return files
    .filter(
      (f) =>
        ![
          ".git",
          "node_modules",
          ".next",
          ".venv",
          "dist",
          "coverage",
        ].includes(f.name),
    )
    .map((f) => ({
      name: f.name,
      path: relative === "." ? f.name : `${relative}/${f.name}`,
      isDir: f.isDir,
      size: f.size,
    }));
}
export async function readFile(sandbox: Sandbox, root: string, path: string) {
  safePath(path);
  const info = await sandbox.fs.getFileDetails(`${root}/${path}`);
  if (info.size > 1024 * 1024)
    throw new ApiError("File is too large to open (1 MB limit).");
  const data = await sandbox.fs.downloadFile(`${root}/${path}`, 30);
  return data.toString("utf8");
}
export async function writeFile(
  sandbox: Sandbox,
  root: string,
  path: string,
  content: string,
) {
  safePath(path);
  if (Buffer.byteLength(content) > 1024 * 1024)
    throw new ApiError("File exceeds the 1 MB limit.");
  const parts = path.split("/");
  if (parts.length > 1)
    await sandbox.fs.createFolder(
      `${root}/${parts.slice(0, -1).join("/")}`,
      "755",
    );
  await sandbox.fs.uploadFile(Buffer.from(content), `${root}/${path}`, 30);
}
export async function sandboxStatus(userId: string, projectId: string) {
  const { sandbox, session } = await sandboxFor(userId, projectId);
  await sandbox.refreshData();
  await updateRow(tables.sandboxes, session.id, {
    status: sandbox.state,
    last_activity_at: new Date().toISOString(),
  });
  return {
    id: sandbox.id,
    status: sandbox.state,
    cpu: sandbox.cpu,
    memory: sandbox.memory,
    disk: sandbox.disk,
  };
}
