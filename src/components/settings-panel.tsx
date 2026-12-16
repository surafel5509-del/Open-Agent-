"use client";
import { Github } from "./icons";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronRight,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LockKeyhole,
  LogOut,
  Plug,
  Plus,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trash2,
  Unplug,
  User,
} from "lucide-react";
import { useWorkspace } from "./workspace-context";
import { Button } from "./ui/button";
import { Dialog } from "./ui/dialog";
import { Input, Textarea } from "./ui/input";
import { EmptyState } from "./ui/empty-state";
import { api, cn, providerInfo } from "@/lib/utils";
import type { MCPConnection, ProviderId } from "@/lib/types";
import { supabaseBrowser } from "@/lib/supabase/client";

const sections = [
  { id: "account", label: "Account", icon: User },
  { id: "providers", label: "AI Providers", icon: Sparkles },
  { id: "keys", label: "API Keys", icon: KeyRound },
  { id: "github", label: "GitHub", icon: Github },
  { id: "daytona", label: "Daytona", icon: Terminal },
  { id: "mcp", label: "MCP Servers", icon: Plug },
  { id: "memory", label: "Memory", icon: Settings },
  { id: "security", label: "Security", icon: ShieldCheck },
];
export function SettingsPanel() {
  const app = useWorkspace();
  const section = app.page.split("/")[1] || "providers";
  const [provider, setProvider] = useState<ProviderId | null>(null);
  return (
    <div className="settings-layout">
      <aside className="settings-nav">
        <div className="section-label">WORKSPACE SETTINGS</div>
        {sections.map((s) => (
          <button
            key={s.id}
            className={cn(section === s.id && "active")}
            onClick={() =>
              app.navigate(s.id === "memory" ? "memory" : `settings/${s.id}`)
            }
          >
            <s.icon size={17} />
            <span>{s.label}</span>
            <ChevronRight size={14} />
          </button>
        ))}
        <div className="settings-security">
          <ShieldCheck size={19} />
          <strong>Secure by design</strong>
          <p>
            Your credentials are encrypted on the server and never returned to
            the browser.
          </p>
        </div>
      </aside>
      <div className="settings-content">
        <div className="page-heading">
          <div>
            <span className="eyebrow">YOUR WORKSPACE, YOUR RULES</span>
            <h1>
              {section === "providers"
                ? "AI Providers"
                : section === "keys"
                  ? "API Keys"
                  : section === "github"
                    ? "GitHub connection"
                    : section === "daytona"
                      ? "Daytona sandboxes"
                      : section === "mcp"
                        ? "MCP servers"
                        : section === "account"
                          ? "Account"
                          : section === "security"
                            ? "Security"
                            : "Settings"}
            </h1>
            <p>
              {section === "providers"
                ? "Bring your own models. Discover what’s available, including verified free options."
                : section === "github"
                  ? "Give your agent access to the repositories you choose."
                  : section === "daytona"
                    ? "Run code in isolated cloud workspaces, not on the application server."
                    : section === "mcp"
                      ? "Extend your agent with authorized tools from remote MCP servers."
                      : section === "account"
                        ? "Manage your profile and personal workspace."
                        : "Manage credentials, permissions, and workspace security."}
            </p>
          </div>
          {section === "providers" && (
            <Button onClick={() => setProvider("custom")}>
              <Plus size={15} /> Add provider
            </Button>
          )}
        </div>
        {!app.user && (
          <div className="setup-banner">
            <LockKeyhole size={17} />
            <div>
              <strong>You’re exploring a preview workspace.</strong>
              <span>
                Sign in to securely save connections and sync your projects.
              </span>
            </div>
            <Link href="/signin" className="text-link">
              Sign in <ArrowRight size={14} />
            </Link>
          </div>
        )}
        {section === "providers" || section === "keys" ? (
          <>
            <div className="provider-grid">
              {(
                Object.entries(providerInfo) as [
                  ProviderId,
                  (typeof providerInfo)[ProviderId],
                ][]
              ).map(([id, info]) => {
                const connected = app.connections.filter(
                  (c) => c.provider === id,
                );
                return (
                  <div
                    key={id}
                    className={cn(
                      "provider-card",
                      id === "openrouter" && "featured",
                    )}
                  >
                    <div className="provider-card-top">
                      <div
                        className="provider-logo"
                        style={{
                          color: info.color,
                          background: `${info.color}16`,
                        }}
                      >
                        {info.letter}
                      </div>
                      <span
                        className={cn(
                          "status-badge",
                          connected.length && "connected",
                        )}
                      >
                        <i />
                        {connected.length ? "Connected" : "Not connected"}
                      </span>
                    </div>
                    <h3>
                      {info.name}
                      {id === "openrouter" && (
                        <span className="recommended">RECOMMENDED</span>
                      )}
                    </h3>
                    <p>{info.description}</p>
                    <div className="provider-card-bottom">
                      <span>
                        {connected.length
                          ? `${connected.length} connection${connected.length > 1 ? "s" : ""}`
                          : id === "openrouter"
                            ? "Live free model discovery"
                            : "Bring your own API key"}
                      </span>
                      <Button
                        size="sm"
                        variant={connected.length ? "secondary" : "outline"}
                        onClick={() => setProvider(id)}
                      >
                        {connected.length ? "Manage" : "Connect"}
                        <ArrowRight size={13} />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="security-note">
              <ShieldCheck size={17} />
              <div>
                <strong>Your keys stay private.</strong>
                <p>
                  API keys are encrypted with AES-256-GCM on the server. They
                  are never returned to your browser or stored in local storage.
                </p>
              </div>
            </div>
          </>
        ) : section === "github" ? (
          <GitHubSettings />
        ) : section === "daytona" ? (
          <DaytonaSettings />
        ) : section === "mcp" ? (
          <MCPSettings />
        ) : section === "account" ? (
          <AccountSettings />
        ) : (
          <SecuritySettings />
        )}
        {provider && (
          <ProviderDialog
            provider={provider}
            onClose={() => setProvider(null)}
          />
        )}
      </div>
    </div>
  );
}

function ProviderDialog({
  provider,
  onClose,
}: {
  provider: ProviderId;
  onClose: () => void;
}) {
  const app = useWorkspace();
  const info = providerInfo[provider];
  const existing = app.connections.find((c) => c.provider === provider);
  const [key, setKey] = useState("");
  const [name, setName] = useState(existing?.name || info.name);
  const [base, setBase] = useState(existing?.base_url || info.base);
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  async function connect(test = false) {
    if (!app.user) {
      window.location.replace("/signin");
      return;
    }
    setLoading(true);
    setError("");
    setSuccess("");
    try {
      if (test && existing) {
        await api(`providers/${existing.id}`, { method: "POST", body: "{}" });
        setSuccess("Connection verified.");
      } else {
        if (!key) throw new Error("Enter an API key.");
        await api("providers", {
          method: "POST",
          body: JSON.stringify({
            provider,
            name,
            key,
            baseUrl: base || undefined,
            id: existing?.id,
          }),
        });
        setSuccess("Connected. Live model catalog updated.");
        setKey("");
      }
      await app.refresh();
      await app.refreshModels(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Connection failed.");
    } finally {
      setLoading(false);
    }
  }
  async function disconnect() {
    if (!existing) return;
    setLoading(true);
    try {
      await api(`providers/${existing.id}`, { method: "DELETE" });
      await app.refresh();
      onClose();
      app.notify("Provider disconnected", info.name);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Disconnect failed.");
    } finally {
      setLoading(false);
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`Connect ${info.name}`}
      description={info.description}
    >
      <div className="connection-dialog">
        <div className="connection-provider">
          <div
            className="provider-logo"
            style={{ color: info.color, background: `${info.color}16` }}
          >
            {info.letter}
          </div>
          <div>
            <strong>{info.name}</strong>
            <span>
              {existing
                ? `Connected · ${existing.key_hint || "Key saved"}`
                : "Not connected"}
            </span>
          </div>
          {info.url && (
            <a href={info.url} target="_blank" rel="noreferrer">
              Get an API key <ArrowUpRight size={13} />
            </a>
          )}
        </div>
        <label className="field">
          Connection name
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={info.name}
          />
        </label>
        <label className="field">
          API key
          <div className="input-icon">
            <KeyRound size={16} />
            <Input
              type={show ? "text" : "password"}
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder={
                existing
                  ? "Enter a new key to replace it"
                  : "Enter your API key"
              }
              autoComplete="off"
            />
            <button
              type="button"
              onClick={() => setShow(!show)}
              aria-label={show ? "Hide key" : "Show key"}
            >
              {show ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </label>
        {provider === "custom" && (
          <label className="field">
            Base URL
            <Input
              value={base}
              onChange={(e) => setBase(e.target.value)}
              placeholder="https://your-provider.com/v1"
            />
          </label>
        )}
        <div className="security-note compact">
          <ShieldCheck size={16} />
          <p>
            Encrypted at rest. Your key is never shown again after connecting.
          </p>
        </div>
        {error && <div className="inline-error">{error}</div>}
        {success && (
          <div className="inline-success">
            <CheckCircle2 size={16} />
            {success}
          </div>
        )}
        <div className="dialog-actions">
          {existing && (
            <Button
              variant="danger"
              onClick={() => void disconnect()}
              disabled={loading}
            >
              <Unplug size={14} /> Disconnect
            </Button>
          )}
          <div />
          {existing && (
            <Button
              variant="secondary"
              onClick={() => void connect(true)}
              disabled={loading}
            >
              <RefreshCw size={14} /> Test connection
            </Button>
          )}
          <Button onClick={() => void connect()} disabled={loading}>
            {loading ? (
              <Loader2 size={15} className="spin" />
            ) : (
              <Plug size={15} />
            )}{" "}
            {app.user
              ? existing
                ? "Update key"
                : "Connect"
              : "Sign in to connect"}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

function GitHubSettings() {
  const app = useWorkspace();
  const [key, setKey] = useState("");
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  async function action(action: string) {
    if (!app.user) {
      window.location.replace("/signin");
      return;
    }
    setLoading(true);
    setError("");
    try {
      await api("github", {
        method: "POST",
        body: JSON.stringify({ action, key }),
      });
      setKey("");
      await app.refresh();
      app.notify(
        action === "disconnect" ? "GitHub disconnected" : "GitHub connected",
        action === "disconnect"
          ? "Your token was removed."
          : "Your repositories are now available.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "GitHub connection failed.");
    } finally {
      setLoading(false);
    }
  }
  return (
    <div className="settings-card">
      <div className="settings-card-header">
        <div className="provider-logo">
          <Github size={23} />
        </div>
        <div>
          <h3>GitHub personal access token</h3>
          <p>
            {app.github?.username
              ? `Connected as @${app.github.username}`
              : "Connect a fine-grained or classic personal access token."}
          </p>
        </div>
        <span className={cn("status-badge", app.github && "connected")}>
          <i />
          {app.github ? "Connected" : "Not connected"}
        </span>
      </div>
      <label className="field">
        Personal access token
        <div className="input-icon">
          <KeyRound size={16} />
          <Input
            type={show ? "text" : "password"}
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder="github_pat_…"
            autoComplete="off"
          />
          <button
            onClick={() => setShow(!show)}
            aria-label="Toggle token visibility"
          >
            {show ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
      </label>
      <div className="permission-grid">
        <div>
          <strong>Metadata</strong>
          <span>Read</span>
        </div>
        <div>
          <strong>Contents</strong>
          <span>Read & Write for pushing</span>
        </div>
        <div>
          <strong>Repository access</strong>
          <span>Only selected repositories</span>
        </div>
      </div>
      <p className="muted">
        Use a fine-grained token with access to the repositories you want to
        work on. GitHub App and OAuth support can be added through the
        connection adapter.
      </p>
      <a
        className="text-link"
        href="https://github.com/settings/personal-access-tokens/new"
        target="_blank"
        rel="noreferrer"
      >
        Create a fine-grained token <ArrowUpRight size={13} />
      </a>
      {error && <div className="inline-error">{error}</div>}
      <div className="dialog-actions">
        {app.github && (
          <Button
            variant="danger"
            onClick={() => void action("disconnect")}
            disabled={loading}
          >
            <Unplug size={14} /> Disconnect
          </Button>
        )}
        <div />
        {app.github && (
          <Button
            variant="secondary"
            onClick={() => void action("test")}
            disabled={loading}
          >
            <RefreshCw size={14} /> Test connection
          </Button>
        )}
        <Button
          onClick={() => void action("connect")}
          disabled={loading || (!key && !!app.user)}
        >
          {loading ? (
            <Loader2 className="spin" size={15} />
          ) : (
            <Github size={15} />
          )}{" "}
          {app.user ? "Connect GitHub" : "Sign in to connect"}
        </Button>
      </div>
    </div>
  );
}

function DaytonaSettings() {
  const app = useWorkspace();
  const [key, setKey] = useState("");
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  async function action(test = false) {
    if (!app.user) {
      window.location.replace("/signin");
      return;
    }
    setLoading(true);
    setError("");
    setMessage("");
    try {
      if (key && !test) {
        await api("settings", {
          method: "PATCH",
          body: JSON.stringify({ daytona_key: key }),
        });
        setKey("");
      }
      await api("sandbox", {
        method: "POST",
        body: JSON.stringify({ action: "test" }),
      });
      setMessage("Daytona connection verified.");
      await app.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Daytona connection failed.");
    } finally {
      setLoading(false);
    }
  }
  return (
    <div className="settings-card">
      <div className="settings-card-header">
        <div className="provider-logo daytona">
          <Terminal size={23} />
        </div>
        <div>
          <h3>Daytona cloud sandboxes</h3>
          <p>
            Isolated execution for Python, JavaScript, TypeScript, and shell
            commands.
          </p>
        </div>
        <span
          className={cn("status-badge", app.daytonaConfigured && "configured")}
        >
          <i />
          {app.daytonaConfigured ? "Key configured" : "Not configured"}
        </span>
      </div>
      <div className="resource-grid">
        <div>
          <strong>2 vCPU</strong>
          <span>CPU limit</span>
        </div>
        <div>
          <strong>4 GiB</strong>
          <span>Memory limit</span>
        </div>
        <div>
          <strong>10 GiB</strong>
          <span>Storage limit</span>
        </div>
        <div>
          <strong>60 min</strong>
          <span>Auto-stop</span>
        </div>
      </div>
      <label className="field">
        Personal Daytona API key
        <div className="input-icon">
          <KeyRound size={16} />
          <Input
            type={show ? "text" : "password"}
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder="dtn_…"
            autoComplete="off"
          />
          <button
            onClick={() => setShow(!show)}
            aria-label="Toggle Daytona key visibility"
          >
            {show ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
      </label>
      <p className="muted">
        A server-configured organization key can be used when no personal key is
        set. Once configured, the agent automatically creates or reconnects a
        sandbox when it needs to edit files, install packages, or run tests.
        Rotate any credential shared in chat.
      </p>
      <a
        href="https://www.daytona.io/docs/en/api-keys/"
        target="_blank"
        rel="noreferrer"
        className="text-link"
      >
        Daytona API key documentation <ArrowUpRight size={13} />
      </a>
      {error && <div className="inline-error">{error}</div>}
      {message && (
        <div className="inline-success">
          <CheckCircle2 size={16} />
          {message}
        </div>
      )}
      <div className="dialog-actions">
        <div />
        <Button
          variant="secondary"
          onClick={() => void action(true)}
          disabled={loading}
        >
          <RefreshCw size={14} /> Test connection
        </Button>
        <Button onClick={() => void action()} disabled={loading}>
          {loading ? (
            <Loader2 className="spin" size={15} />
          ) : (
            <Plug size={15} />
          )}{" "}
          {app.user ? "Save & test" : "Sign in to connect"}
        </Button>
      </div>
    </div>
  );
}

function MCPSettings() {
  const app = useWorkspace();
  const [connections, setConnections] = useState<MCPConnection[]>([]);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [key, setKey] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    if (!app.user) return;
    try {
      const d = await api<{ connections: MCPConnection[] }>("mcp");
      setConnections(d.connections);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load MCP servers.");
    }
  }, [app.user]);
  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [app.user, load]);
  async function connect() {
    if (!app.user) {
      window.location.replace("/signin");
      return;
    }
    setLoading(true);
    setError("");
    try {
      await api("mcp", {
        method: "POST",
        body: JSON.stringify({ name, url, key }),
      });
      setOpen(false);
      setKey("");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Connection failed.");
    } finally {
      setLoading(false);
    }
  }
  async function toggle(c: MCPConnection, tool?: string) {
    try {
      const enabled_tools = tool
        ? c.enabled_tools.includes(tool)
          ? c.enabled_tools.filter((t) => t !== tool)
          : [...c.enabled_tools, tool]
        : c.enabled_tools;
      await api("mcp", {
        method: "POST",
        body: JSON.stringify({
          action: "toggle",
          id: c.id,
          name: c.name,
          url: c.url,
          type: c.type,
          enabled: tool ? c.enabled : !c.enabled,
          enabled_tools,
        }),
      });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Update failed.");
    }
  }
  return (
    <>
      <div className="section-toolbar">
        <div>
          <strong>Connected servers</strong>
          <span>{connections.length} configured</span>
        </div>
        <Button size="sm" onClick={() => setOpen(true)}>
          <Plus size={14} /> Add server
        </Button>
      </div>
      {connections.length ? (
        connections.map((c) => (
          <div className="settings-card mcp-card" key={c.id}>
            <div className="settings-card-header">
              <div className="provider-logo">
                <Plug size={20} />
              </div>
              <div>
                <h3>{c.name}</h3>
                <p>{c.url}</p>
              </div>
              <button
                className={cn("toggle", c.enabled && "on")}
                onClick={() => void toggle(c)}
                aria-label={`Toggle ${c.name}`}
              >
                <i />
              </button>
              <button
                className="icon-button"
                onClick={async () => {
                  await api(`mcp/${c.id}`, { method: "DELETE" });
                  await load();
                }}
                aria-label={`Delete ${c.name}`}
              >
                <Trash2 size={16} />
              </button>
            </div>
            <div className="mcp-tools">
              {c.available_tools.map((t) => (
                <label key={t}>
                  <input
                    type="checkbox"
                    checked={c.enabled_tools.includes(t)}
                    onChange={() => void toggle(c, t)}
                  />
                  {t}
                </label>
              ))}
            </div>
          </div>
        ))
      ) : (
        <div className="settings-card">
          <EmptyState
            icon={Plug}
            title="Extend your agent’s capabilities"
            description="Connect hosted MCP servers for GitHub, Playwright, Context7, Fetch, Supabase, or your own tools."
          >
            <Button onClick={() => setOpen(true)}>
              <Plus size={15} /> Add your first server
            </Button>
          </EmptyState>
        </div>
      )}
      <div className="security-note">
        <ShieldCheck size={17} />
        <div>
          <strong>Explicit permissions. No surprises.</strong>
          <p>
            Tools are disabled by default. Local stdio servers must be exposed
            through a trusted hosted HTTPS endpoint. Destructive tools require
            explicit authorization.
          </p>
        </div>
      </div>
      {error && <div className="inline-error">{error}</div>}
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="Add an MCP server"
        description="Connect a remote server using Streamable HTTP or SSE."
      >
        <label className="field">
          Server name
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Playwright"
          />
        </label>
        <label className="field">
          Server URL
          <Input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://your-server.example/mcp"
          />
        </label>
        <label className="field">
          Bearer token (optional)
          <Input
            type="password"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder="Optional authentication token"
          />
        </label>
        {error && <div className="inline-error">{error}</div>}
        <div className="dialog-actions">
          <div />
          <Button
            onClick={() => void connect()}
            disabled={loading || !name || !url}
          >
            {loading ? (
              <Loader2 className="spin" size={15} />
            ) : (
              <Plug size={15} />
            )}{" "}
            Connect & inspect tools
          </Button>
        </div>
      </Dialog>
    </>
  );
}

function AccountSettings() {
  const app = useWorkspace();
  const [name, setName] = useState(app.user?.name || "");
  const [bio, setBio] = useState("");
  const [saving, setSaving] = useState(false);
  async function save() {
    if (!app.user) {
      window.location.replace("/signin");
      return;
    }
    setSaving(true);
    try {
      await api("profile", {
        method: "PATCH",
        body: JSON.stringify({ display_name: name, bio }),
      });
      app.notify("Profile updated");
    } catch (e) {
      app.notify(
        "Could not save profile",
        e instanceof Error ? e.message : "",
        "error",
      );
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="settings-card">
      <h3>Profile</h3>
      <p className="muted">
        This information is only visible in your workspace.
      </p>
      <label className="field">
        Display name
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Your name"
        />
      </label>
      <label className="field">
        Email
        <Input
          value={app.user?.email || ""}
          disabled
          placeholder="Sign in to manage your account"
        />
      </label>
      <label className="field">
        Bio
        <Textarea
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          placeholder="What are you building?"
        />
      </label>
      <div className="dialog-actions">
        <div />
        <Button onClick={() => void save()} disabled={saving}>
          {saving ? (
            <Loader2 className="spin" size={15} />
          ) : (
            <Check size={15} />
          )}{" "}
          Save changes
        </Button>
      </div>
    </div>
  );
}
function SecuritySettings() {
  return (
    <div className="settings-card">
      <h3>Security & sessions</h3>
      <p className="muted">
        Your workspace uses Supabase Auth sessions and PostgreSQL Row Level
        Security.
      </p>
      <div className="security-row">
        <ShieldCheck size={21} />
        <div>
          <strong>Encrypted credentials</strong>
          <span>AES-256-GCM encryption for API keys and tokens.</span>
        </div>
        <CheckCircle2 size={18} />
      </div>
      <div className="security-row">
        <LockKeyhole size={21} />
        <div>
          <strong>Row Level Security</strong>
          <span>Every user-owned table is isolated by your account.</span>
        </div>
        <CheckCircle2 size={18} />
      </div>
      <div className="dialog-actions">
        <Link href="/forgot-password">
          <Button variant="secondary">Reset password</Button>
        </Link>
        <Button
          variant="danger"
          onClick={async () => {
            await supabaseBrowser()?.auth.signOut();
            window.location.replace("/");
          }}
        >
          <LogOut size={15} /> Sign out
        </Button>
      </div>
    </div>
  );
}
