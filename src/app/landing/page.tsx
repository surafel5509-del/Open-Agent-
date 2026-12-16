import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Code2,
  FilePlus2,
  GitBranch,
  Package,
  ShieldCheck,
  Sparkles,
  Terminal,
  TestTube2,
} from "lucide-react";
import { Brand, Logo } from "@/components/logo";

export default function Landing() {
  return (
    <div className="landing-page">
      <header>
        <Brand />
        <nav>
          <Link href="/">Open workspace</Link>
          <Link href="/signin">Sign in</Link>
          <Link href="/signup" className="button button-primary button-default">
            Get started <ArrowRight size={15} />
          </Link>
        </nav>
      </header>
      <main>
        <section className="landing-hero">
          <div className="landing-hero-copy">
            <span className="welcome-badge">
              <Sparkles size={12} /> AUTONOMOUS ENGINEERING, WITHOUT THE
              BUSYWORK
            </span>
            <h1>
              From idea to production.
              <br />
              <em>With an entire AI team.</em>
            </h1>
            <p>
              Plan, code, test, and ship in one secure workspace. Your agent
              keeps working, shows every action, and verifies the result before
              calling it done.
            </p>
            <div className="landing-actions">
              <Link
                href="/signup"
                className="button button-primary button-default"
              >
                Start building <ArrowRight size={15} />
              </Link>
              <Link href="/" className="button button-outline button-default">
                Explore the workspace
              </Link>
            </div>
            <div className="landing-proof">
              <span>
                <CheckCircle2 size={14} /> Automatic Daytona setup
              </span>
              <span>
                <ShieldCheck size={14} /> Explicit Git approvals
              </span>
            </div>
          </div>
          <div className="landing-demo">
            <div className="demo-top">
              <span>
                <Logo size={22} /> Open Agent
              </span>
              <span>
                <i /> Example workflow
              </span>
            </div>
            <div className="demo-body">
              <div className="demo-title">
                <Sparkles size={18} />
                <div>
                  <strong>Build a production-ready application</strong>
                  <span>Plan → implement → verify</span>
                </div>
              </div>
              {[
                {
                  icon: FilePlus2,
                  label: "Created src/app/page.tsx",
                  status: "Created",
                },
                {
                  icon: Package,
                  label: "Installed project dependencies",
                  status: "Installed",
                },
                {
                  icon: Code2,
                  label: "Edited components and styles",
                  status: "Saved",
                },
                {
                  icon: TestTube2,
                  label: "Ran tests and type checks",
                  status: "Passed",
                },
              ].map((item, index) => (
                <div className="demo-step" key={item.label}>
                  <span className={index === 3 ? "done" : ""}>
                    <item.icon size={15} />
                  </span>
                  <div>
                    <strong>{item.label}</strong>
                    <small>
                      {index === 3
                        ? "Verification complete"
                        : "Visible in the live activity timeline"}
                    </small>
                  </div>
                  <em>{item.status}</em>
                </div>
              ))}
              <div className="demo-footer">
                <ShieldCheck size={14} /> Verified work. No invented results.
              </div>
            </div>
          </div>
        </section>
        <section className="landing-features">
          {[
            {
              icon: Sparkles,
              title: "Your models. Your choice.",
              text: "Connect OpenRouter, Gemini, Groq, Cerebras, OpenAI, Anthropic, or a custom provider. Free pricing is explicitly verified.",
            },
            {
              icon: GitBranch,
              title: "Real project context.",
              text: "Select a GitHub repository and branch, or let the agent create a local project. Existing code is inspected before edits.",
            },
            {
              icon: Terminal,
              title: "Automatic cloud execution.",
              text: "Daytona sandboxes start when needed. Long commands keep running and progress is checkpointed for resume.",
            },
            {
              icon: ShieldCheck,
              title: "Secure by design.",
              text: "Encrypted credentials, per-user isolation, and explicit review before commits or pushes. Every action is visible.",
            },
          ].map((feature) => (
            <div key={feature.title}>
              <feature.icon size={23} />
              <h3>{feature.title}</h3>
              <p>{feature.text}</p>
            </div>
          ))}
        </section>
      </main>
      <footer>
        <Brand compact />
        <span>Open Agent AI · An open workspace for ambitious ideas.</span>
        <Link href="/signin">
          Sign in <ArrowRight size={13} />
        </Link>
      </footer>
    </div>
  );
}
