"use client";
import { Github } from "./icons";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import { loader } from "@monaco-editor/react";
import {
  ChevronDown,
  ChevronRight,
  Code2,
  FileCode2,
  FilePlus2,
  GitBranch,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Save,
  Search,
  Terminal,
  Trash2,
  X,
} from "lucide-react";
import { useWorkspace } from "./workspace-context";
import { Button } from "./ui/button";
import { Dialog } from "./ui/dialog";
import { Input } from "./ui/input";
import { EmptyState } from "./ui/empty-state";
import { api, cn } from "@/lib/utils";
import type { FileEntry } from "@/lib/types";
const Monaco = dynamic(() => import("@monaco-editor/react"), {
  ssr: false,
  loading: () => (
    <div className="editor-loading">
      <Loader2 className="spin" size={22} />
      <span>Loading editor…</span>
    </div>
  ),
});

loader.config({ paths: { vs: "/monaco/vs" } });

type Tab = { path: string; content: string; original: string };
export function EditorPanel() {
  const app = useWorkspace();
  const { project, setSandboxStatus } = app;
  const [files, setFiles] = useState<Record<string, FileEntry[]>>({});
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [active, setActive] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [terminal, setTerminal] = useState("terminal");
  const [command, setCommand] = useState("");
  const [output, setOutput] = useState("");
  const [running, setRunning] = useState(false);
  const [newFile, setNewFile] = useState(false);
  const [newPath, setNewPath] = useState("");
  const [changes, setChanges] = useState<
    { name: string; worktree: string; staging: string }[]
  >([]);
  const [diff, setDiff] = useState("");
  const [review, setReview] = useState<"commit" | "push" | null>(null);
  const [message, setMessage] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const current = tabs.find((t) => t.path === active);
  const dirty = current && current.content !== current.original;
  const load = useCallback(
    async (path = "") => {
      if (!project) return;
      setLoading(true);
      setError("");
      try {
        const d = await api<{ files: FileEntry[] }>(
          `files?projectId=${project.id}&path=${encodeURIComponent(path)}`,
        );
        setFiles((prev) => ({ ...prev, [path]: d.files }));
        setSandboxStatus("started");
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not load files.");
      } finally {
        setLoading(false);
      }
    },
    [project, setSandboxStatus],
  );
  useEffect(() => {
    if (!project) return;
    const timer = setTimeout(() => {
      setFiles({});
      setTabs([]);
      setActive("");
      void load();
    }, 0);
    return () => clearTimeout(timer);
  }, [project, load]);
  async function initialize() {
    if (!app.user) {
      window.location.replace("/signin");
      return;
    }
    if (!app.project) {
      app.setRepoOpen(true);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const d = await api<{
        sandbox: { status: string };
        inspection: { summary: string };
      }>("sandbox", {
        method: "POST",
        body: JSON.stringify({
          action: "initialize",
          projectId: app.project.id,
        }),
      });
      app.setSandboxStatus(d.sandbox.status);
      app.notify("Sandbox initialized", d.inspection.summary);
      await load();
      await app.refresh();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Sandbox initialization failed.",
      );
    } finally {
      setLoading(false);
    }
  }
  async function openFile(path: string) {
    if (!app.project) return;
    if (tabs.some((t) => t.path === path)) {
      setActive(path);
      return;
    }
    try {
      const d = await api<{ content: string }>(
        `files?projectId=${app.project.id}&path=${encodeURIComponent(path)}&read=1`,
      );
      setTabs((prev) => [
        ...prev,
        { path, content: d.content, original: d.content },
      ]);
      setActive(path);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not open file.");
    }
  }
  async function save() {
    if (!app.project || !current) return;
    try {
      await api("files", {
        method: "POST",
        body: JSON.stringify({
          projectId: app.project.id,
          path: current.path,
          content: current.content,
        }),
      });
      setTabs((prev) =>
        prev.map((t) =>
          t.path === current.path ? { ...t, original: t.content } : t,
        ),
      );
      app.notify("File saved", current.path);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save file.");
    }
  }
  async function create() {
    if (!app.project || !newPath) return;
    try {
      await api("files", {
        method: "POST",
        body: JSON.stringify({
          projectId: app.project.id,
          path: newPath,
          content: "",
        }),
      });
      setNewFile(false);
      setNewPath("");
      await load();
      await openFile(newPath);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create file.");
    }
  }
  async function remove(path: string) {
    if (
      !app.project ||
      !window.confirm(`Delete ${path}? This cannot be undone.`)
    )
      return;
    try {
      await api("files", {
        method: "POST",
        body: JSON.stringify({
          projectId: app.project.id,
          path,
          action: "delete",
        }),
      });
      setTabs(tabs.filter((t) => t.path !== path));
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete file.");
    }
  }
  async function run() {
    if (!app.project || !command.trim()) return;
    setRunning(true);
    setOutput((prev) => `${prev}\n$ ${command}\n`);
    try {
      const d = await api<{ stdout: string; stderr: string; exitCode: number }>(
        "execute",
        {
          method: "POST",
          body: JSON.stringify({ projectId: app.project.id, command }),
        },
      );
      setOutput(
        (prev) =>
          `${prev}${d.stdout}${d.stderr ? `\n${d.stderr}` : ""}\n[exit ${d.exitCode}]\n`,
      );
      setCommand("");
    } catch (e) {
      setOutput(
        (prev) =>
          `${prev}${e instanceof Error ? e.message : "Execution failed."}\n`,
      );
    } finally {
      setRunning(false);
    }
  }
  async function git() {
    if (!app.project) return;
    try {
      const d = await api<{
        status: {
          fileStatus: { name: string; worktree: string; staging: string }[];
        };
        diff: string;
      }>(`git?projectId=${app.project.id}`);
      setChanges(d.status.fileStatus);
      setDiff(d.diff);
      setSelected(d.status.fileStatus.map((f) => f.name));
      setTerminal("changes");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load Git status.");
    }
  }
  async function gitAction(action: "commit" | "push") {
    if (!app.project) return;
    try {
      await api("git", {
        method: "POST",
        body: JSON.stringify({
          projectId: app.project.id,
          action,
          message,
          confirm,
          reviewed: confirm,
          files: selected,
        }),
      });
      app.notify(
        action === "push" ? "Changes pushed" : "Changes committed",
        action === "push"
          ? "Your approved changes were pushed to GitHub."
          : "Your reviewed changes were committed locally.",
      );
      setReview(null);
      setConfirm(false);
      await git();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Git operation failed.");
    }
  }
  function renderFiles(path = "", depth = 0): React.ReactNode {
    return (files[path] || [])
      .filter(
        (f) => !search || f.path.toLowerCase().includes(search.toLowerCase()),
      )
      .map((f) => (
        <div key={f.path}>
          <div
            className={cn("file-row", active === f.path && "active")}
            style={{ paddingLeft: 12 + depth * 14 }}
          >
            <button
              onClick={async () => {
                if (f.isDir) {
                  const next = new Set(expanded);
                  if (next.has(f.path)) next.delete(f.path);
                  else {
                    next.add(f.path);
                    await load(f.path);
                  }
                  setExpanded(next);
                } else await openFile(f.path);
              }}
            >
              {f.isDir ? (
                expanded.has(f.path) ? (
                  <ChevronDown size={13} />
                ) : (
                  <ChevronRight size={13} />
                )
              ) : (
                <FileCode2 size={14} />
              )}
              <span>{f.name}</span>
            </button>
            {!f.isDir && (
              <button
                className="icon-button"
                aria-label={`Delete ${f.name}`}
                onClick={() => void remove(f.path)}
              >
                <Trash2 size={12} />
              </button>
            )}
          </div>
          {f.isDir && expanded.has(f.path) && renderFiles(f.path, depth + 1)}
        </div>
      ));
  }
  return (
    <div className="editor-panel">
      <div className="editor-toolbar">
        <div>
          <Code2 size={17} />
          <strong>{app.project?.name || "Coding workspace"}</strong>
          {app.branch && (
            <span>
              <GitBranch size={12} />
              {app.branch}
            </span>
          )}
        </div>
        <div>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void git()}
            disabled={!app.project}
          >
            <GitBranch size={14} /> Changes
          </Button>
          <Button
            size="sm"
            onClick={() => void initialize()}
            disabled={loading}
          >
            {loading ? (
              <Loader2 size={14} className="spin" />
            ) : (
              <Terminal size={14} />
            )}{" "}
            {app.sandboxStatus === "started"
              ? "Sandbox running"
              : app.project
                ? "Reconnect sandbox"
                : "Connect project"}
          </Button>
        </div>
      </div>
      {error && <div className="inline-error editor-error">{error}</div>}
      {!app.project ? (
        <div className="editor-empty">
          <EmptyState
            icon={Code2}
            title="Your code, in context"
            description="Select a GitHub repository or create a local project. Daytona starts automatically when you open files or run commands."
          >
            <Button onClick={() => app.setRepoOpen(true)}>
              <Github size={15} /> Select repository
            </Button>
          </EmptyState>
        </div>
      ) : (
        <>
          <div className="editor-main">
            <aside className="file-explorer">
              <div className="explorer-heading">
                <strong>EXPLORER</strong>
                <div>
                  <button
                    className="icon-button"
                    title="New file"
                    onClick={() => setNewFile(true)}
                  >
                    <FilePlus2 size={15} />
                  </button>
                  <button
                    className="icon-button"
                    title="Refresh files"
                    onClick={() => void load()}
                  >
                    <RefreshCw size={14} />
                  </button>
                </div>
              </div>
              <div className="file-search">
                <Search size={13} />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search files"
                />
              </div>
              <div className="file-tree">
                {loading && !files[""] ? (
                  <div className="editor-loading">
                    <Loader2 size={18} className="spin" />
                  </div>
                ) : (
                  renderFiles()
                )}
              </div>
            </aside>
            <div className="editor-area">
              <div className="editor-tabs">
                {tabs.map((t) => (
                  <button
                    key={t.path}
                    className={cn(active === t.path && "active")}
                    onClick={() => setActive(t.path)}
                  >
                    <FileCode2 size={13} />
                    {t.path.split("/").pop()}
                    {t.content !== t.original && <i />}
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        setTabs(tabs.filter((x) => x.path !== t.path));
                        if (active === t.path)
                          setActive(
                            tabs.find((x) => x.path !== t.path)?.path || "",
                          );
                      }}
                    >
                      <X size={12} />
                    </span>
                  </button>
                ))}
                <button
                  className="save-button"
                  onClick={() => void save()}
                  disabled={!dirty}
                >
                  <Save size={14} /> Save
                </button>
              </div>
              {current ? (
                <Monaco
                  height="100%"
                  path={current.path}
                  language={language(current.path)}
                  value={current.content}
                  onChange={(value) =>
                    setTabs((prev) =>
                      prev.map((t) =>
                        t.path === current.path
                          ? { ...t, content: value || "" }
                          : t,
                      ),
                    )
                  }
                  theme="vs-dark"
                  options={{
                    minimap: { enabled: false },
                    fontSize: 13,
                    fontFamily: "JetBrains Mono Variable",
                    lineNumbersMinChars: 3,
                    padding: { top: 16 },
                    scrollBeyondLastLine: false,
                    automaticLayout: true,
                    tabSize: 2,
                  }}
                />
              ) : (
                <div className="editor-empty">
                  <FileCode2 size={32} />
                  <h3>Open a file to get started</h3>
                  <p>Files are synchronized with your Daytona sandbox.</p>
                </div>
              )}
            </div>
          </div>
          <div className="terminal-panel">
            <div className="terminal-tabs">
              <button
                className={cn(terminal === "terminal" && "active")}
                onClick={() => setTerminal("terminal")}
              >
                <Terminal size={14} /> Terminal
              </button>
              <button
                className={cn(terminal === "changes" && "active")}
                onClick={() => void git()}
              >
                <GitBranch size={14} /> Git changes{" "}
                {changes.length > 0 && <span>{changes.length}</span>}
              </button>
              <button
                className={cn(terminal === "output" && "active")}
                onClick={() => setTerminal("output")}
              >
                Output
              </button>
              <span>Daytona · {app.sandboxStatus || "not connected"}</span>
            </div>
            {terminal === "changes" ? (
              <div className="git-panel">
                <div className="git-files">
                  {changes.length ? (
                    changes.map((c) => (
                      <button
                        key={c.name}
                        onClick={() =>
                          setSelected((prev) =>
                            prev.includes(c.name)
                              ? prev.filter((x) => x !== c.name)
                              : [...prev, c.name],
                          )
                        }
                      >
                        <input
                          type="checkbox"
                          checked={selected.includes(c.name)}
                          readOnly
                        />
                        <span>{c.name}</span>
                        <small>
                          {c.worktree === "Unmodified" ? c.staging : c.worktree}
                        </small>
                      </button>
                    ))
                  ) : (
                    <p>No changed files.</p>
                  )}
                  <div>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setReview("commit");
                        setConfirm(false);
                      }}
                      disabled={!changes.length}
                    >
                      Review & commit
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => {
                        setReview("push");
                        setConfirm(false);
                      }}
                    >
                      Review & push
                    </Button>
                  </div>
                </div>
                <pre className="git-diff">
                  {diff || "Select a changed file to inspect its diff."}
                </pre>
              </div>
            ) : (
              <>
                <pre className="terminal-output">
                  {output ||
                    "Commands run inside your isolated Daytona sandbox. No code executes on the application server."}
                </pre>
                <form
                  className="terminal-input"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void run();
                  }}
                >
                  <span>$</span>
                  <input
                    value={command}
                    onChange={(e) => setCommand(e.target.value)}
                    placeholder="npm test, python main.py, or any shell command…"
                  />
                  <button disabled={running || !command.trim()}>
                    {running ? (
                      <Loader2 size={15} className="spin" />
                    ) : (
                      <Play size={15} />
                    )}{" "}
                    Run
                  </button>
                </form>
              </>
            )}
          </div>
        </>
      )}
      <Dialog
        open={newFile}
        onOpenChange={setNewFile}
        title="Create a file"
        description="Paths are relative to the project root."
      >
        <label className="field">
          File path
          <Input
            value={newPath}
            onChange={(e) => setNewPath(e.target.value)}
            placeholder="src/index.ts"
          />
        </label>
        <div className="dialog-actions">
          <div />
          <Button onClick={() => void create()} disabled={!newPath}>
            <Plus size={14} /> Create file
          </Button>
        </div>
      </Dialog>
      <Dialog
        open={!!review}
        onOpenChange={(o) => !o && setReview(null)}
        title={
          review === "commit"
            ? "Review & commit changes"
            : "Review & push changes"
        }
        description="Nothing is committed or pushed without your explicit approval."
      >
        <pre className="review-diff">
          {diff ||
            "No diff available. Review your local commits before pushing."}
        </pre>
        {review === "commit" && (
          <label className="field">
            Commit message
            <Input
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Describe your changes"
            />
          </label>
        )}
        <label className="confirm-checkbox">
          <input
            type="checkbox"
            checked={confirm}
            onChange={(e) => setConfirm(e.target.checked)}
          />{" "}
          I reviewed these changes and authorize this {review}.
        </label>
        <div className="dialog-actions">
          <div />
          <Button
            onClick={() => void gitAction(review!)}
            disabled={
              !confirm ||
              (review === "commit" && (!message || !selected.length))
            }
          >
            {review === "commit" ? "Commit changes" : "Push changes"}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
function language(path: string) {
  const ext = path.split(".").pop();
  return (
    (
      {
        ts: "typescript",
        tsx: "typescript",
        js: "javascript",
        jsx: "javascript",
        json: "json",
        md: "markdown",
        css: "css",
        html: "html",
        py: "python",
        go: "go",
        rs: "rust",
        sql: "sql",
        yaml: "yaml",
        yml: "yaml",
        sh: "shell",
        toml: "toml",
      } as Record<string, string>
    )[ext || ""] || "plaintext"
  );
}
