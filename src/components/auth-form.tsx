"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  LockKeyhole,
  Mail,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { Brand, Logo } from "./logo";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

export function AuthForm({
  mode,
}: {
  mode: "signin" | "signup" | "forgot" | "reset" | "verify";
}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const titles = {
    signin: "Welcome back.",
    signup: "Build something extraordinary.",
    forgot: "Forgot your password?",
    reset: "Set a new password.",
    verify: "Check your inbox.",
  };
  const descriptions = {
    signin: "Sign in to your autonomous engineering workspace.",
    signup: "Create your account and bring your ideas to life.",
    forgot: "We’ll send you a secure link to reset your password.",
    reset: "Choose a strong password to secure your workspace.",
    verify: "Verify your email address to finish setting up your account.",
  };
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const supabase = supabaseBrowser();
      if (!supabase)
        throw new Error(
          "Supabase is not configured. Add your project URL and publishable key to the environment.",
        );
      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (error) throw error;
        router.push("/dashboard");
        router.refresh();
      } else if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { full_name: name },
            emailRedirectTo: `${window.location.origin}/auth/callback`,
          },
        });
        if (error) throw error;
        if (data.session) {
          router.push("/dashboard");
          router.refresh();
        } else setSuccess(true);
      } else if (mode === "forgot") {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
        });
        if (error) throw error;
        setSuccess(true);
      } else if (mode === "reset") {
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        setSuccess(true);
      }
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Something went wrong. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  }
  return (
    <div className="auth-page">
      <div className="auth-story">
        <Link href="/">
          <Brand />
        </Link>
        <div className="auth-story-content">
          <span className="eyebrow">
            <Sparkles size={13} /> BUILT FOR BUILDERS
          </span>
          <h1>
            Your ideas.
            <br />
            An entire <em>AI team.</em>
          </h1>
          <p>
            Plan, code, test, and ship in one connected workspace. You stay in
            control. Your agents do the heavy lifting.
          </p>
          <div className="auth-feature">
            <ShieldCheck size={20} />
            <div>
              <strong>Your workspace. Your data.</strong>
              <span>
                Isolated projects, encrypted credentials, and explicit
                approvals.
              </span>
            </div>
          </div>
          <div className="auth-feature">
            <Sparkles size={20} />
            <div>
              <strong>Your models. Your choice.</strong>
              <span>Connect your providers and discover live free models.</span>
            </div>
          </div>
        </div>
        <div className="auth-story-footer">
          An open workspace for ambitious ideas.
        </div>
      </div>
      <div className="auth-form-side">
        <Link href="/" className="back-link">
          <ArrowLeft size={15} /> Back to workspace
        </Link>
        <div className="auth-card">
          <div className="auth-logo">
            <Logo size={42} />
          </div>
          <h2>{titles[mode]}</h2>
          <p>{descriptions[mode]}</p>
          {success || mode === "verify" ? (
            <div className="auth-success">
              <CheckCircle2 size={34} />
              <h3>
                {mode === "reset" ? "Password updated" : "Check your email"}
              </h3>
              <p>
                {mode === "reset"
                  ? "You can now sign in with your new password."
                  : "Follow the link in your inbox to continue. If it doesn’t arrive, check your spam folder."}
              </p>
              <Button onClick={() => router.push("/signin")}>
                Back to sign in <ArrowRight size={15} />
              </Button>
            </div>
          ) : (
            <form onSubmit={submit}>
              {mode === "signup" && (
                <label className="field">
                  Full name
                  <Input
                    autoComplete="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ada Lovelace"
                    required
                  />
                </label>
              )}
              {mode !== "reset" && (
                <label className="field">
                  Email address
                  <div className="input-icon">
                    <Mail size={16} />
                    <Input
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      required
                    />
                  </div>
                </label>
              )}
              {(mode === "signin" || mode === "signup" || mode === "reset") && (
                <label className="field">
                  Password
                  <div className="input-icon">
                    <LockKeyhole size={16} />
                    <Input
                      type={show ? "text" : "password"}
                      autoComplete={
                        mode === "signin" ? "current-password" : "new-password"
                      }
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={
                        mode === "signin"
                          ? "Enter your password"
                          : "At least 8 characters"
                      }
                      minLength={8}
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShow(!show)}
                      aria-label={show ? "Hide password" : "Show password"}
                    >
                      {show ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </label>
              )}
              {mode === "signin" && (
                <Link href="/forgot-password" className="forgot-link">
                  Forgot password?
                </Link>
              )}
              {error && <div className="inline-error">{error}</div>}
              <Button type="submit" disabled={loading} className="full-width">
                {loading ? (
                  <Loader2 className="spin" size={16} />
                ) : (
                  <>
                    {mode === "signin"
                      ? "Sign in"
                      : mode === "signup"
                        ? "Create account"
                        : mode === "forgot"
                          ? "Send reset link"
                          : "Update password"}
                    <ArrowRight size={16} />
                  </>
                )}
              </Button>
            </form>
          )}
          {mode !== "verify" && !success && (
            <div className="auth-switch">
              {mode === "signin" ? (
                <>
                  New to Open Agent?{" "}
                  <Link href="/signup">Create an account</Link>
                </>
              ) : mode === "signup" ? (
                <>
                  Already have an account? <Link href="/signin">Sign in</Link>
                </>
              ) : (
                <Link href="/signin">Back to sign in</Link>
              )}
            </div>
          )}
          <div className="auth-legal">
            By continuing, you agree to use your own provider credentials and
            review changes before committing.
          </div>
        </div>
        <div className="auth-bottom">
          <ShieldCheck size={13} /> Secure authentication powered by Supabase
        </div>
      </div>
    </div>
  );
}
