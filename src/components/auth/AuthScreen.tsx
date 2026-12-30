"use client";
import { FormEvent, useEffect, useState } from "react";
import { signIn } from "next-auth/react";
import Link from "next/link";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowUpRight,
  ArrowLeft,
  Eye,
  EyeOff,
  Loader2,
  Check,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";

type Mode = "signin" | "signup" | "forgot" | "reset";
const copy = {
  signin: [
    "Good to see you again.",
    "Sign in to your workspace and keep your fleet moving.",
    "Sign in",
  ],
  signup: [
    "A better day for your fleet.",
    "Request an account. Your workspace administrator will review your access.",
    "Request access",
  ],
  forgot: [
    "Let’s get you back in.",
    "Enter your work email and we’ll send a secure password reset link.",
    "Send reset link",
  ],
  reset: [
    "A fresh start.",
    "Choose a strong password you haven’t used here before.",
    "Update password",
  ],
};
export function Brand({ tagline = "Fleet operations" }: { tagline?: string }) {
  return (
    <Link href="/" className="brand" aria-label="m-fleet home">
      <span className="brand-mark">
        <i />
        <i />
      </span>
      <span className="brand-copy">
        <span className="brand-name">m-fleet</span>
        <span className="brand-tagline" title={tagline}>{tagline}</span>
      </span>
    </Link>
  );
}
export function AuthScreen({ mode }: { mode: Mode }) {
  const router = useRouter();
  const query = useSearchParams();
  const token = query.get("token") || "";
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [caps, setCaps] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [cooldown, setCooldown] = useState(0);
  useEffect(() => {
    if (!cooldown) return;
    const id = setTimeout(() => setCooldown(cooldown - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);
  const newPassword = mode === "signup" || mode === "reset";
  const hasPassword = mode !== "forgot";
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || cooldown) return;
    setError("");
    if (
      newPassword &&
      (password.length < 12 || new TextEncoder().encode(password).length > 72)
    ) {
      setError("Use a password of 12–72 characters.");
      return;
    }
    if (newPassword && password !== confirm) {
      setError("Your passwords don’t match. Please check them.");
      return;
    }
    setBusy(true);
    try {
      if (mode === "signin") {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const result = await Promise.race([
          signIn("credentials", {
            email: email.trim().toLowerCase(),
            password,
            redirect: false,
          }),
          new Promise<never>((_, reject) => {
            timer = setTimeout(
              () =>
                reject(
                  new Error(
                    "Sign-in is taking longer than expected. Please check your connection and try again.",
                  ),
                ),
              45000,
            );
          }),
        ]).finally(() => clearTimeout(timer));
        if (result?.error) {
          if (result.error.includes("RATE_LIMITED")) {
            setCooldown(900);
            throw new Error(
              "Too many sign-in attempts. Please wait 15 minutes before trying again.",
            );
          }
          throw new Error(
            "We couldn’t sign you in. Check your email and password, or contact your administrator if access is pending.",
          );
        }
        if (!result?.ok)
          throw new Error("Sign-in is unavailable. Please try again.");
        router.replace("/");
        router.refresh();
      } else {
        const endpoint =
          mode === "signup"
            ? "request-access"
            : mode === "forgot"
              ? "forgot-password"
              : "reset-password";
        const body =
          mode === "signup"
            ? { name, email, password }
            : mode === "forgot"
              ? { email }
              : { token, password };
        const response = await fetch("/api/auth/" + endpoint, {
          method: "POST",
          signal: AbortSignal.timeout(30000),
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const data = await response.json();
        if (!response.ok) {
          if (response.status === 429)
            setCooldown(Number(response.headers.get("Retry-After")) || 900);
          throw new Error(
            data.error || "Something went wrong. Please try again.",
          );
        }
        setSuccess(data.message);
        setPassword("");
        setConfirm("");
        if (mode === "forgot") setCooldown(60);
      }
    } catch (reason) {
      setError(
        navigator.onLine
          ? reason instanceof Error
            ? reason.message
            : "Please try again."
          : "You’re offline. Reconnect and try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="auth-page">
      <section className="auth-story">
        <Image
          className="auth-photo"
          src={
            mode === "signup"
              ? "/images/fleet-highway.jpg"
              : "/images/fleet-sunset.jpg"
          }
          alt={
            mode === "signup"
              ? "A freight truck travelling beneath mountain clouds"
              : "A freight truck on the road at sunset"
          }
          fill
          priority
          sizes="(max-width:760px) 100vw, 55vw"
        />
        <div className="auth-photo-shade" />
        <Brand />
        <div className="auth-story-copy">
          <span className="eyebrow">THE OPERATING SYSTEM FOR YOUR FLEET</span>
          <h1>
            Built for the road.
            <br />
            Ready for what’s next.
          </h1>
          <p>
            One place for the vehicles, people and details that keep your
            business on the road.
          </p>
        </div>
        <div className="auth-photo-caption">
          <span className="photo-caption-icon">
            <CheckCircle2 size={22} />
          </span>
          <div>
            <strong>Every vehicle. Every detail.</strong>
            <p>Your operation, in one connected workspace.</p>
          </div>
        </div>
        <footer>
          <span>Transport photography · Unsplash</span>
          <span>
            Nairobi · East Africa <ArrowUpRight size={15} />
          </span>
        </footer>
      </section>
      <section className="auth-panel">
        <div className="auth-mobile-brand">
          <Brand />
        </div>
        <div className={"auth-top" + (mode === "signin" ? "" : " auth-top-back")}>
          {mode === "signin" ? (
            <>
              New to m-fleet?{" "}
              <Link href="/auth/signup">
                Request an account <ArrowUpRight size={14} />
              </Link>
            </>
          ) : (
            <Link href="/auth/signin">
              <ArrowLeft size={14} /> Back to sign in
            </Link>
          )}
        </div>
        <div className="auth-form-wrap">
          <span className="auth-symbol">
            <ArrowUpRight size={26} />
          </span>
          <h2>
            {success
              ? mode === "reset"
                ? "You’re all set."
                : mode === "signup"
                  ? "Request received."
                  : "Check your inbox."
              : copy[mode][0]}
          </h2>
          <p className="auth-intro">{success || copy[mode][1]}</p>
          {success ? (
            <div className="auth-success">
              <CheckCircle2 size={30} />
              <p>
                {mode === "signup"
                  ? "Access is reviewed by an administrator. Existing accounts are never changed by a new request."
                  : mode === "reset"
                    ? "For your security, previous sessions have been signed out."
                    : "You can close this page once the email arrives. Use the most recent link we sent."}
              </p>
              <Link className="primary-action" href="/auth/signin">
                Back to sign in <ArrowUpRight size={16} />
              </Link>
              {mode === "forgot" && (
                <button
                  className="text-action"
                  disabled={cooldown > 0}
                  onClick={() => {
                    setSuccess("");
                    setError("");
                  }}
                >
                  {cooldown
                    ? "Try again in " + cooldown + "s"
                    : "Use another email or resend"}
                </button>
              )}
            </div>
          ) : (
            <form onSubmit={submit} aria-busy={busy}>
              {mode === "reset" && !token && (
                <div className="form-feedback error" role="alert">
                  This link is incomplete.{" "}
                  <Link href="/auth/forgot-password">
                    Request a new reset link.
                  </Link>
                </div>
              )}
              {mode === "signup" && (
                <div className="field">
                  <label htmlFor="full-name">Full name</label>
                  <input
                    id="full-name"
                    autoComplete="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    minLength={2}
                    maxLength={100}
                    placeholder="Your full name"
                    disabled={busy}
                  />
                </div>
              )}
              {mode !== "reset" && (
                <div className="field">
                  <label htmlFor="email">Work email</label>
                  <input
                    id="email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    maxLength={254}
                    placeholder="you@company.com"
                    disabled={busy}
                  />
                </div>
              )}
              {hasPassword && (
                <div className="field">
                  <div className="field-label">
                    <label htmlFor="password">
                      {newPassword ? "New password" : "Password"}
                    </label>
                    {mode === "signin" && (
                      <Link href="/auth/forgot-password">Forgot password?</Link>
                    )}
                  </div>
                  <div className="password-input">
                    <input
                      id="password"
                      type={show ? "text" : "password"}
                      autoComplete={
                        newPassword ? "new-password" : "current-password"
                      }
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      onKeyUp={(e) => setCaps(e.getModifierState("CapsLock"))}
                      required
                      maxLength={72}
                      disabled={busy}
                      aria-describedby={
                        newPassword ? "password-guide" : undefined
                      }
                      placeholder={
                        newPassword
                          ? "At least 12 characters"
                          : "Enter your password"
                      }
                    />
                    <button
                      type="button"
                      aria-label={show ? "Hide password" : "Show password"}
                      onClick={() => setShow(!show)}
                    >
                      {show ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                  {caps && (
                    <small className="field-warning">Caps Lock is on.</small>
                  )}
                  {newPassword && (
                    <small
                      id="password-guide"
                      className={password.length >= 12 ? "field-valid" : ""}
                    >
                      <Check size={13} /> At least 12 characters. A unique
                      passphrase works well.
                    </small>
                  )}
                </div>
              )}
              {newPassword && (
                <div className="field">
                  <label htmlFor="confirm-password">Confirm password</label>
                  <input
                    id="confirm-password"
                    type={show ? "text" : "password"}
                    autoComplete="new-password"
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    required
                    disabled={busy}
                    placeholder="Enter it once more"
                  />
                </div>
              )}
              {error && (
                <div className="form-feedback error" role="alert">
                  <AlertCircle size={18} />
                  <span>{error}</span>
                </div>
              )}
              <button
                className="primary-action"
                disabled={busy || cooldown > 0 || (mode === "reset" && !token)}
                type="submit"
              >
                {busy ? (
                  <>
                    <Loader2 className="spin" size={18} /> Please wait…
                  </>
                ) : cooldown ? (
                  "Try again in " + Math.ceil(cooldown / 60) + " min"
                ) : (
                  <>
                    {copy[mode][2]} <ArrowUpRight size={17} />
                  </>
                )}
              </button>
              {mode === "signin" && (
                <p className="auth-note">
                  A secure workspace for your day-to-day operations.
                </p>
              )}
              {mode === "signup" && (
                <p className="auth-note">
                  New accounts stay inactive until approved. Your administrator
                  approves your access to the fleet workspace.
                </p>
              )}
            </form>
          )}
        </div>
        <footer className="auth-footer">
          <span>© {new Date().getFullYear()} m-fleet</span>
          <span>Fleet operations, made clear.</span>
        </footer>
      </section>
    </div>
  );
}
