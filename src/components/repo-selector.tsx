"use client";
import { Github } from "./icons";
import { useCallback, useEffect, useState } from "react";
import {
  ArrowRight,
  Check,
  GitBranch,
  LockKeyhole,
  Plus,
  RefreshCw,
  Search,
} from "lucide-react";
import { Dialog } from "./ui/dialog";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { useWorkspace } from "./workspace-context";
import { api, cn } from "@/lib/utils";
import type { Branch, Repository } from "@/lib/types";

export function RepoSelector() {
  const app = useWorkspace();
  const [repos, setRepos] = useState<Repository[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    if (!app.user) return;
    setLoading(true);
    setError("");
    try {
      const data = await api<{ repositories: Repository[] }>("github/repos");
      setRepos(data.repositories);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load repositories.");
    } finally {
      setLoading(false);
    }
  }, [app.user]);
  useEffect(() => {
    if (!app.repoOpen) return;
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [app.repoOpen, load]);
  return (
    <Dialog
      open={app.repoOpen}
      onOpenChange={app.setRepoOpen}
      title="Connect a repository"
      description="Choose a GitHub repository to give your agent real project context."
      className="repo-dialog"
    >
      <div className="model-search">
        <Search size={17} />
        <input
          placeholder="Search repositories…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <button
          className="icon-button"
          title="Refresh repositories"
          onClick={() => void load()}
        >
          <RefreshCw size={16} className={loading ? "spin" : ""} />
        </button>
      </div>
      <div className="repo-list">
        {!app.user ? (
          <div className="model-empty">
            <Github size={30} />
            <h3>Connect your GitHub account</h3>
            <p>
              Sign in, then add a personal access token in Settings. Only
              repositories your token can access are shown.
            </p>
            <Button
              onClick={() => {
                app.setRepoOpen(false);
                app.navigate("settings/github");
              }}
            >
              Connect GitHub <ArrowRight size={15} />
            </Button>
          </div>
        ) : loading ? (
          <div className="model-empty">
            <RefreshCw className="spin" size={24} />
            <p>Loading your repositories…</p>
          </div>
        ) : error ? (
          <div className="model-empty">
            <Github size={28} />
            <h3>GitHub is not connected</h3>
            <p>{error}</p>
            <Button
              onClick={() => {
                app.setRepoOpen(false);
                app.navigate("settings/github");
              }}
            >
              Open GitHub settings
            </Button>
          </div>
        ) : repos.length ? (
          repos
            .filter((r) =>
              r.full_name.toLowerCase().includes(search.toLowerCase()),
            )
            .map((r) => (
              <button
                key={r.id}
                className={cn("repo-row", app.repo?.id === r.id && "selected")}
                onClick={async () => {
                  await app.selectRepo(r);
                  app.setRepoOpen(false);
                }}
              >
                <div className="repo-icon">
                  <Github size={19} />
                </div>
                <div>
                  <strong>{r.full_name}</strong>
                  <span>{r.description || "No description"}</span>
                  <small>
                    <GitBranch size={12} />
                    {r.default_branch}
                  </small>
                </div>
                <span className="repo-visibility">
                  {r.private ? (
                    <>
                      <LockKeyhole size={11} /> Private
                    </>
                  ) : (
                    "Public"
                  )}
                </span>
                {app.repo?.id === r.id && <Check size={16} />}
              </button>
            ))
        ) : (
          <div className="model-empty">
            <Github size={28} />
            <h3>No repositories found</h3>
            <p>
              Your token may need repository access, or you haven’t created a
              repository yet.
            </p>
          </div>
        )}
      </div>
      <div className="model-footer">
        <span>
          <LockKeyhole size={13} /> Fine-grained tokens are supported.
        </span>
        <span>Metadata: Read · Contents: Read/Write</span>
      </div>
    </Dialog>
  );
}

export function BranchSelector() {
  const app = useWorkspace();
  const [branches, setBranches] = useState<Branch[]>([]);
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    if (!app.repo) return;
    setLoading(true);
    setError("");
    try {
      const data = await api<{ branches: Branch[] }>(
        `github/branches?repo=${encodeURIComponent(app.repo.full_name)}`,
      );
      setBranches(data.branches);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load branches.");
    } finally {
      setLoading(false);
    }
  }, [app.repo]);
  useEffect(() => {
    if (!app.branchOpen) return;
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [app.branchOpen, app.repo, load]);
  async function create() {
    if (!app.repo || !name) return;
    try {
      await api("github/branches", {
        method: "POST",
        body: JSON.stringify({
          repo: app.repo.full_name,
          branch: name,
          from: app.branch || app.repo.default_branch,
        }),
      });
      await app.selectBranch(name);
      setName("");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create branch.");
    }
  }
  return (
    <Dialog
      open={app.branchOpen}
      onOpenChange={app.setBranchOpen}
      title="Select a branch"
      description={app.repo?.full_name || "Select a repository first."}
    >
      <div className="branch-create">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="feature/my-new-branch"
        />
        <Button size="sm" onClick={() => void create()} disabled={!name}>
          <Plus size={14} /> Create
        </Button>
        <button
          className="icon-button"
          title="Refresh branches"
          onClick={() => void load()}
        >
          <RefreshCw size={16} className={loading ? "spin" : ""} />
        </button>
      </div>
      {error && <div className="inline-error">{error}</div>}
      <div className="repo-list">
        {loading ? (
          <div className="model-empty">
            <RefreshCw className="spin" size={24} />
          </div>
        ) : (
          branches.map((b) => (
            <button
              key={b.name}
              className={cn("branch-row", app.branch === b.name && "selected")}
              onClick={async () => {
                await app.selectBranch(b.name);
                app.setBranchOpen(false);
              }}
            >
              <GitBranch size={16} />
              <span>{b.name}</span>
              {b.name === app.repo?.default_branch && <small>default</small>}
              {app.branch === b.name && <Check size={15} />}
            </button>
          ))
        )}
      </div>
    </Dialog>
  );
}
