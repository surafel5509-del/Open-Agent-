"use client";
import { Github } from "./icons";
import { useState } from "react";
import {
  ArrowRight,
  Folder,
  GitBranch,
  Plus,
  Search,
  Terminal,
} from "lucide-react";
import { useWorkspace } from "./workspace-context";
import { Button } from "./ui/button";
import { Dialog } from "./ui/dialog";
import { Input } from "./ui/input";
import { EmptyState } from "./ui/empty-state";
import { api, relativeTime } from "@/lib/utils";

export function ProjectsPanel() {
  const app = useWorkspace();
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  async function create() {
    if (!app.user) {
      window.location.replace("/signin");
      return;
    }
    setLoading(true);
    try {
      const d = await api<{ project: import("@/lib/types").Project }>(
        "projects",
        { method: "POST", body: JSON.stringify({ name }) },
      );
      app.selectProject(d.project);
      await app.refresh();
      setOpen(false);
      app.navigate("workspace");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create project.");
    } finally {
      setLoading(false);
    }
  }
  return (
    <div className="page-content">
      <div className="page-heading">
        <div>
          <span className="eyebrow">YOUR WORK, ORGANIZED</span>
          <h1>Projects</h1>
          <p>
            Persistent workspaces for your repositories, sandboxes, and project
            memory.
          </p>
        </div>
        <Button onClick={() => setOpen(true)}>
          <Plus size={15} /> New project
        </Button>
      </div>
      <div className="page-toolbar">
        <div className="search-field">
          <Search size={16} />
          <input
            placeholder="Search projects…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <span>{app.projects.length} projects</span>
      </div>
      {app.projects.length ? (
        <div className="project-grid">
          {app.projects
            .filter((p) => p.name.toLowerCase().includes(search.toLowerCase()))
            .map((p) => (
              <button
                key={p.id}
                className="project-card"
                onClick={() => {
                  app.selectProject(p);
                  app.navigate("workspace");
                }}
              >
                <div className="project-card-top">
                  <div className="project-icon">
                    <Folder size={23} />
                  </div>
                  <span>{relativeTime(p.updated_at)}</span>
                </div>
                <h3>{p.name}</h3>
                <p>
                  {p.description ||
                    p.summary ||
                    "Your project workspace is ready."}
                </p>
                <div className="project-meta">
                  {p.repo_full_name ? (
                    <>
                      <Github size={13} />
                      {p.repo_full_name}
                    </>
                  ) : (
                    <>
                      <Terminal size={13} /> Local project
                    </>
                  )}
                  {p.branch && (
                    <span>
                      <GitBranch size={12} />
                      {p.branch}
                    </span>
                  )}
                </div>
                <div className="project-card-footer">
                  <span>
                    {p.frameworks?.join(" · ") || "No framework detected"}
                  </span>
                  <ArrowRight size={16} />
                </div>
              </button>
            ))}
        </div>
      ) : (
        <div className="large-empty">
          <EmptyState
            icon={Folder}
            title="A home for your next big idea"
            description="Create a project or connect a GitHub repository. Your sandbox, files, and memories stay together."
          >
            <div className="empty-actions">
              <Button onClick={() => setOpen(true)}>
                <Plus size={15} /> New project
              </Button>
              <Button variant="secondary" onClick={() => app.setRepoOpen(true)}>
                <Github size={15} /> Connect repository
              </Button>
            </div>
          </EmptyState>
        </div>
      )}
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="Create a project"
        description="Start a new workspace, or connect a repository for existing code."
      >
        <label className="field">
          Project name
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="My next big idea"
          />
        </label>
        {error && <div className="inline-error">{error}</div>}
        <div className="dialog-actions">
          <Button
            variant="secondary"
            onClick={() => {
              setOpen(false);
              app.setRepoOpen(true);
            }}
          >
            <Github size={15} /> Connect repository
          </Button>
          <Button onClick={() => void create()} disabled={!name || loading}>
            <Plus size={15} /> Create project
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
