"use client";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  Check,
  Cpu,
  RefreshCw,
  Search,
  Sparkles,
  Zap,
} from "lucide-react";
import { Dialog } from "./ui/dialog";
import { Button } from "./ui/button";
import { useWorkspace } from "./workspace-context";
import { cn, contextLabel, providerInfo } from "@/lib/utils";

export function ModelSelector() {
  const app = useWorkspace();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("Free");
  const refreshModels = app.refreshModels;
  useEffect(() => {
    if (app.modelOpen) void refreshModels();
  }, [app.modelOpen, refreshModels]);
  const filters = [
    "All",
    "Free",
    "Paid",
    "Coding",
    "Reasoning",
    "Fast",
    "Vision",
  ];
  const models = app.models.filter((m) => {
    const matches =
      filter === "All" ||
      (filter === "Free" && m.pricing === "free") ||
      (filter === "Paid" && m.pricing === "paid") ||
      m.capabilities.includes(filter);
    return (
      matches &&
      `${m.name} ${m.id} ${providerInfo[m.provider].name}`
        .toLowerCase()
        .includes(search.toLowerCase())
    );
  });
  const groups = Object.entries(providerInfo)
    .map(([id, info]) => ({
      id,
      info,
      models: models.filter((m) => m.provider === id),
    }))
    .filter((g) => g.models.length);
  return (
    <Dialog
      open={app.modelOpen}
      onOpenChange={app.setModelOpen}
      title="Choose your model"
      description="Live models from your connected providers. Free is selected by default."
      className="model-dialog"
    >
      <div className="model-search">
        <Search size={17} />
        <input
          autoFocus
          placeholder="Search models, providers, or capabilities…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <button
          className="icon-button"
          title="Refresh model catalog"
          onClick={() => void app.refreshModels(true)}
        >
          <RefreshCw size={16} className={app.modelsLoading ? "spin" : ""} />
        </button>
      </div>
      <div className="model-filters">
        {filters.map((f) => (
          <button
            key={f}
            className={cn(filter === f && "active")}
            onClick={() => setFilter(f)}
          >
            {f === "Free" && <Zap size={12} />} {f}
          </button>
        ))}
      </div>
      <div className="model-list">
        {app.modelsLoading ? (
          <div className="model-empty">
            <RefreshCw className="spin" size={25} />
            <h3>Discovering models…</h3>
            <p>Fetching current catalogs from your providers.</p>
          </div>
        ) : groups.length ? (
          groups.map((g) => (
            <div className="model-group" key={g.id}>
              <div className="model-group-heading">
                <span style={{ color: g.info.color }}>{g.info.letter}</span>
                {g.info.name}
                <small>{g.models.length} models</small>
              </div>
              {g.models.map((m) => (
                <button
                  key={`${m.connectionId}:${m.id}`}
                  className={cn(
                    "model-row",
                    app.selectedModel?.id === m.id &&
                      app.selectedModel.connectionId === m.connectionId &&
                      "selected",
                  )}
                  onClick={() => {
                    app.selectModel(m);
                    app.setModelOpen(false);
                  }}
                >
                  <div className="model-row-icon">
                    <Cpu size={17} />
                  </div>
                  <div>
                    <strong>{m.name}</strong>
                    <span>{m.id}</span>
                    <div className="model-tags">
                      {m.contextLength && (
                        <small>{contextLabel(m.contextLength)}</small>
                      )}
                      {m.capabilities.slice(0, 3).map((c) => (
                        <small key={c}>{c}</small>
                      ))}
                    </div>
                  </div>
                  <span className={cn("model-price", m.pricing)}>
                    {m.pricing === "free"
                      ? "Free"
                      : m.pricing === "paid"
                        ? "Paid"
                        : "Unknown"}
                  </span>
                  {app.selectedModel?.id === m.id && <Check size={16} />}
                </button>
              ))}
            </div>
          ))
        ) : (
          <div className="model-empty">
            <div className="empty-icon">
              <Sparkles size={25} />
            </div>
            <h3>
              {app.connections.length
                ? "No matching models"
                : "Connect a provider to get started"}
            </h3>
            <p>
              {app.connections.length
                ? "No models match this filter. Try All to see models with unverified pricing."
                : "Add your own API key to discover live models. We never hardcode model availability."}
            </p>
            {!app.connections.length ? (
              <Button
                onClick={() => {
                  app.setModelOpen(false);
                  app.navigate("settings/providers");
                }}
              >
                Connect a provider <ArrowRight size={15} />
              </Button>
            ) : (
              <Button variant="secondary" onClick={() => setFilter("All")}>
                Show all models
              </Button>
            )}
          </div>
        )}
      </div>
      {app.modelErrors.map((e, i) => (
        <div className="inline-error" key={i}>
          {e.provider}: {e.error}
        </div>
      ))}
      <div className="model-footer">
        <span>
          <Zap size={13} /> Free availability and rate limits can change.
        </span>
        <span>Never silently switches to paid.</span>
      </div>
    </Dialog>
  );
}
