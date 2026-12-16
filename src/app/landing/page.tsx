import Link from "next/link";
import {
  ArrowRight,
  GitBranch,
  ShieldCheck,
  Sparkles,
  Terminal,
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
        <div className="landing-hero">
          <span className="welcome-badge">
            <Sparkles size={12} /> YOUR AUTONOMOUS ENGINEERING PARTNER
          </span>
          <div className="welcome-logo">
            <Logo size={58} />
          </div>
          <h1>
            From idea to production.
            <br />
            <em>With an entire AI team.</em>
          </h1>
          <p>
            Connect your models, repositories, and cloud sandboxes. Plan, code,
            test, and ship in one secure workspace.
          </p>
          <div>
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
        </div>
        <div className="landing-features">
          {[
            {
              icon: Sparkles,
              title: "Your models. Your choice.",
              text: "Connect OpenRouter, Gemini, Groq, Cerebras, OpenAI, Anthropic, or a custom provider.",
            },
            {
              icon: GitBranch,
              title: "Real project context.",
              text: "Select your GitHub repository and branch. Your agent inspects existing code before editing.",
            },
            {
              icon: Terminal,
              title: "Isolated cloud execution.",
              text: "Run commands and tests in Daytona sandboxes with explicit resource and time limits.",
            },
            {
              icon: ShieldCheck,
              title: "Secure by design.",
              text: "Encrypted credentials, per-user isolation, and explicit review before commits or pushes.",
            },
          ].map((f) => (
            <div key={f.title}>
              <f.icon size={23} />
              <h3>{f.title}</h3>
              <p>{f.text}</p>
            </div>
          ))}
        </div>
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
