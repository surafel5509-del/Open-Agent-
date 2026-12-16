"use client";
import { Github } from "./icons";
import Link from "next/link";
import {
  Activity,
  ArrowUpRight,
  Brain,
  ChevronDown,
  ChevronRight,
  Folder,
  LogOut,
  MessageSquare,
  Plus,
  Search,
  Settings,
  Terminal,
  X,
} from "lucide-react";
import { useState } from "react";
import { useWorkspace } from "./workspace-context";
import { Brand, Logo } from "./logo";
import { cn, initials, relativeTime } from "@/lib/utils";
import { supabaseBrowser } from "@/lib/supabase/client";

export function Sidebar({
  mobileOpen,
  close,
}: {
  mobileOpen: boolean;
  close: () => void;
}) {
  const app = useWorkspace();
  const [search, setSearch] = useState("");
  const nav = [
    { id: "chat", label: "Workspace", icon: MessageSquare },
    { id: "projects", label: "Projects", icon: Folder },
    { id: "memory", label: "Memory", icon: Brain },
    { id: "activity", label: "Usage & activity", icon: Activity },
  ];
  const go = (page: string) => {
    app.navigate(page);
    close();
  };
  const conversations = app.conversations.filter((c) =>
    c.title.toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <>
      <div
        className={cn("sidebar-scrim", mobileOpen && "visible")}
        onClick={close}
      />
      <aside className={cn("sidebar", mobileOpen && "mobile-open")}>
        <div className="sidebar-brand">
          <Link href="/" aria-label="Open Agent home">
            <Brand />
          </Link>
          <button
            className="icon-button mobile-close"
            onClick={close}
            aria-label="Close navigation"
          >
            <X size={18} />
          </button>
        </div>
        <button
          className="workspace-switch"
          onClick={() => go("settings/account")}
        >
          <div className="workspace-avatar">
            <Logo size={19} />
          </div>
          <div>
            <strong>Personal workspace</strong>
            <span>
              {app.user ? "Your private workspace" : "Free workspace"}
            </span>
          </div>
          <ChevronDown size={14} />
        </button>
        <button
          className="new-chat"
          onClick={() => {
            app.newChat();
            close();
          }}
        >
          <Plus size={17} />
          <span>New chat</span>
          <kbd>⌘ K</kbd>
        </button>
        <div className="sidebar-search">
          <Search size={15} />
          <input
            placeholder="Search conversations"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search conversations"
          />
          <kbd>⌘ /</kbd>
        </div>
        <nav className="main-nav">
          {nav.map((item) => (
            <button
              key={item.id}
              className={cn(
                "nav-item",
                (app.page === item.id ||
                  (item.id === "chat" &&
                    ["dashboard", "workspace"].includes(app.page))) &&
                  "active",
              )}
              onClick={() => go(item.id)}
            >
              <item.icon size={18} />
              <span>{item.label}</span>
              {item.id === "chat" && <span className="nav-active-dot" />}
              {item.id === "projects" && app.projects.length > 0 && (
                <span className="nav-count">{app.projects.length}</span>
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-section-heading">
          <span>RECENT CONVERSATIONS</span>
          <button
            className="icon-button"
            onClick={app.newChat}
            aria-label="New conversation"
          >
            <Plus size={14} />
          </button>
        </div>
        <div className="conversation-list">
          {conversations.length ? (
            conversations.map((c) => (
              <button
                key={c.id}
                className={cn(
                  "conversation-item",
                  app.conversationId === c.id && "active",
                )}
                onClick={() => {
                  void app.loadConversation(c.id);
                  go("chat");
                }}
              >
                <MessageSquare size={14} />
                <span>{c.title}</span>
                <small>{relativeTime(c.updated_at)}</small>
              </button>
            ))
          ) : (
            <div className="conversation-empty">
              <MessageSquare size={17} />
              <span>
                {search
                  ? "No matching conversations"
                  : "Your conversations will appear here"}
              </span>
            </div>
          )}
        </div>
        <div className="sidebar-bottom">
          <div className="integration-card">
            <div className="integration-icons">
              <span className="integration-icon openrouter">↗</span>
              <span className="integration-icon">
                <Github size={15} />
              </span>
              <span className="integration-icon daytona">
                <Terminal size={15} />
              </span>
              <span className="integration-plus">+</span>
            </div>
            <strong>Make it your workspace</strong>
            <p>Connect your models and tools to start building.</p>
            <button onClick={() => go("settings/providers")}>
              Manage integrations <ArrowUpRight size={14} />
            </button>
          </div>
          <button
            className={cn(
              "nav-item settings-nav",
              app.page.startsWith("settings") && "active",
            )}
            onClick={() => go("settings/providers")}
          >
            <Settings size={18} />
            <span>Settings</span>
            <ChevronRight size={15} />
          </button>
          <div className="sidebar-user">
            <div className="user-avatar">
              {app.user ? initials(app.user.name || app.user.email) : "G"}
            </div>
            <div>
              <strong>
                {app.user?.name ||
                  (app.user ? "Your account" : "Guest workspace")}
              </strong>
              <span>
                {app.user ? app.user.email : "Sign in to sync your work"}
              </span>
            </div>
            {app.user ? (
              <button
                className="icon-button"
                title="Sign out"
                onClick={async () => {
                  await supabaseBrowser()?.auth.signOut();
                  window.location.replace("/");
                }}
              >
                <LogOut size={15} />
              </button>
            ) : (
              <Link href="/signin" className="icon-button" aria-label="Sign in">
                <ChevronRight size={17} />
              </Link>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
