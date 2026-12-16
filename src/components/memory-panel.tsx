"use client";
import { useCallback, useEffect, useState } from "react";
import { Brain, Plus, Search, Trash2 } from "lucide-react";
import { useWorkspace } from "./workspace-context";
import { Button } from "./ui/button";
import { Dialog } from "./ui/dialog";
import { Input, Textarea } from "./ui/input";
import { EmptyState } from "./ui/empty-state";
import { api, relativeTime } from "@/lib/utils";
import type { Memory } from "@/lib/types";

export function MemoryPanel() {
  const app = useWorkspace();
  const [memories, setMemories] = useState<Memory[]>([]);
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [kind, setKind] = useState("decision");
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    if (!app.user) return;
    try {
      const d = await api<{ memories: Memory[] }>("memories");
      setMemories(d.memories);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load memories.");
    }
  }, [app.user]);
  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [app.user, load]);
  async function save() {
    if (!app.user) {
      window.location.replace("/signin");
      return;
    }
    try {
      await api("memories", {
        method: "POST",
        body: JSON.stringify({
          title,
          content,
          kind,
          projectId: app.project?.id,
        }),
      });
      setOpen(false);
      setTitle("");
      setContent("");
      await load();
      app.notify("Memory saved");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save memory.");
    }
  }
  return (
    <div className="page-content">
      <div className="page-heading">
        <div>
          <span className="eyebrow">CONTEXT THAT COMPOUNDS</span>
          <h1>Project memory</h1>
          <p>
            Decisions, preferences, and project knowledge your agents can use
            later.
          </p>
        </div>
        <Button onClick={() => setOpen(true)}>
          <Plus size={15} /> Add memory
        </Button>
      </div>
      <div className="page-toolbar">
        <div className="search-field">
          <Search size={16} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search memories…"
          />
        </div>
        <span>{memories.length} saved memories</span>
      </div>
      {memories.length ? (
        <div className="memory-list">
          {memories
            .filter((m) =>
              `${m.title} ${m.content}`
                .toLowerCase()
                .includes(search.toLowerCase()),
            )
            .map((m) => (
              <div className="memory-card" key={m.id}>
                <div className="memory-icon">
                  <Brain size={19} />
                </div>
                <div>
                  <div>
                    <strong>{m.title}</strong>
                    <span className="memory-kind">{m.kind}</span>
                  </div>
                  <p>{m.content}</p>
                  <small>{relativeTime(m.created_at)}</small>
                </div>
                <button
                  className="icon-button"
                  aria-label={`Delete ${m.title}`}
                  onClick={async () => {
                    if (window.confirm(`Delete memory “${m.title}”?`)) {
                      await api(`memories/${m.id}`, { method: "DELETE" });
                      await load();
                    }
                  }}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
        </div>
      ) : (
        <div className="large-empty">
          <EmptyState
            icon={Brain}
            title="Give your agents a long-term memory"
            description="Save important decisions and coding preferences. Relevant memories are retrieved before your agent starts working."
          >
            <Button onClick={() => setOpen(true)}>
              <Plus size={15} /> Add your first memory
            </Button>
          </EmptyState>
        </div>
      )}
      {error && <div className="inline-error">{error}</div>}
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="Save a memory"
        description="Keep useful project context for future conversations."
      >
        <label className="field">
          Title
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Use pnpm for this project"
          />
        </label>
        <label className="field">
          Type
          <select
            className="input"
            value={kind}
            onChange={(e) => setKind(e.target.value)}
          >
            <option value="decision">Decision</option>
            <option value="preference">Preference</option>
            <option value="structure">Project structure</option>
            <option value="error">Error & solution</option>
            <option value="task">Active task</option>
          </select>
        </label>
        <label className="field">
          Memory
          <Textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="What should your agent remember?"
            rows={5}
          />
        </label>
        <div className="dialog-actions">
          <div />
          <Button onClick={() => void save()} disabled={!title || !content}>
            Save memory
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
