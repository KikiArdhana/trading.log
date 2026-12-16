"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Eye, EyeOff, Lock, User } from "lucide-react";
import { USERNAME_PATTERN, normalizeUsername, supabase, unlockFlag, usernameToEmail } from "@/lib/supabase";

export function LogoMark({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden>
      <rect x="4" y="20" width="4" height="8" rx="1.2" fill="currentColor" />
      <rect x="11" y="16" width="4" height="12" rx="1.2" fill="currentColor" />
      <rect x="18" y="12" width="4" height="16" rx="1.2" fill="currentColor" />
      <rect x="25" y="7" width="4" height="21" rx="1.2" fill="currentColor" />
      <path d="M3 14.5 10 9l5 3.5L24.5 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M20 4h4.8v4.8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// Candlestick "market" backdrop. Deterministic data so server and client render identically.
const CANDLES = (() => {
  let seed = 7;
  const rand = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
  let price = 200; // y-axis: smaller y = higher price
  return Array.from({ length: 30 }, (_, i) => {
    const open = price;
    const close = Math.min(230, Math.max(60, open + (rand() - 0.62) * 34)); // gentle uptrend
    const high = Math.min(open, close) - rand() * 12 - 3;
    const low = Math.max(open, close) + rand() * 12 + 3;
    price = close;
    return { x: 14 + i * 27, open, close, high, low };
  });
})();

const TREND = CANDLES.map((c, i) => `${i === 0 ? "M" : "L"}${c.x} ${((c.open + c.close) / 2 - 14).toFixed(1)}`).join(" ");

const FADE = "linear-gradient(to bottom, transparent 0%, #000 30%, #000 70%, transparent 100%)";

export function Scenery({ className = "", bottom = "0px" }: { className?: string; bottom?: string }) {
  return (
    <div
      aria-hidden
      className={`pointer-events-none absolute inset-x-0 overflow-hidden ${className}`}
      style={{ bottom, WebkitMaskImage: FADE, maskImage: FADE }}
    >
      <svg viewBox="0 0 800 260" preserveAspectRatio="xMidYMax slice" className="block h-full w-full">
        <defs>
          <linearGradient id="trend-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--profit)" stopOpacity="0.16" />
            <stop offset="1" stopColor="var(--profit)" stopOpacity="0" />
          </linearGradient>
        </defs>

        {[60, 110, 160, 210].map((y) => (
          <line key={y} x1="0" x2="800" y1={y} y2={y} stroke="var(--line)" strokeWidth="1" strokeDasharray="3 7" />
        ))}

        <path d={`${TREND} L${CANDLES[CANDLES.length - 1].x} 260 L${CANDLES[0].x} 260Z`} fill="url(#trend-fill)" />

        {CANDLES.map((c) => {
          const up = c.close <= c.open;
          const color = up ? "var(--profit)" : "var(--loss)";
          const top = Math.min(c.open, c.close);
          const h = Math.max(3, Math.abs(c.open - c.close));
          return (
            <g key={c.x} opacity="0.5">
              <line x1={c.x} x2={c.x} y1={c.high} y2={c.low} stroke={color} strokeWidth="1.5" strokeLinecap="round" />
              <rect x={c.x - 6} y={top} width="12" height={h} rx="2" fill={color} />
            </g>
          );
        })}

        <path d={TREND} fill="none" stroke="var(--ink)" strokeOpacity="0.28" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" />
      </svg>
    </div>
  );
}

export function Copyright({ className = "" }: { className?: string }) {
  return <p className={`text-center text-[12px] text-muted ${className}`}>© 2026 Kiki Bagus Ardhana. All rights reserved.</p>;
}

export function Spinner() {
  return <div className="h-5 w-5 animate-spin rounded-full border-2 border-line border-t-ink" aria-label="Loading" />;
}

export const primaryButton =
  "inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-button px-6 text-[15px] font-medium text-button-ink transition hover:opacity-90 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50";

function Field({
  icon,
  type = "text",
  value,
  onChange,
  placeholder,
  autoComplete,
  autoFocus,
}: {
  icon: React.ReactNode;
  type?: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  autoComplete: string;
  autoFocus?: boolean;
}) {
  const [show, setShow] = useState(false);
  const isPassword = type === "password";
  return (
    <label className="flex h-12 items-center gap-3 rounded-xl border border-line bg-surface px-4 transition focus-within:border-muted/60">
      <span className="text-muted">{icon}</span>
      <input
        type={isPassword && !show ? "password" : "text"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete={autoComplete}
        autoFocus={autoFocus}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        className="h-full min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-muted"
      />
      {isPassword && (
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          className="text-muted transition hover:text-ink"
          aria-label={show ? "Hide password" : "Show password"}
        >
          {show ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      )}
    </label>
  );
}

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const isRegister = mode === "register";
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) router.replace("/pin");
    });
  }, [router]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const name = normalizeUsername(username);

    if (!USERNAME_PATTERN.test(name)) {
      setError("Username must be 3–20 characters: letters, numbers or underscore.");
      return;
    }
    if (isRegister) {
      if (password.length < 8) return setError("Password must be at least 8 characters.");
      if (password !== confirm) return setError("Passwords don't match.");
    } else if (!password) {
      return setError("Please enter your password.");
    }

    setBusy(true);
    unlockFlag.clear();

    if (isRegister) {
      const { data, error } = await supabase.auth.signUp({
        email: usernameToEmail(name),
        password,
        options: { data: { username: name } },
      });
      if (error) {
        setBusy(false);
        const msg = error.message.toLowerCase();
        if (error.code === "user_already_exists" || msg.includes("already registered")) {
          return setError("That username is already taken. Try another one.");
        }
        if (error.code === "email_address_invalid" || msg.includes("confirmation email")) {
          return setError("Email confirmation is still on in Supabase. Turn off “Confirm email” (see README, Step 4).");
        }
        if (error.code === "weak_password") return setError(error.message);
        if (msg.includes("database error")) {
          return setError("Couldn't create your account. Make sure supabase/schema.sql has been run.");
        }
        return setError(error.message);
      }
      if (!data.session) {
        setBusy(false);
        return setError("Account created, but Supabase is asking for email confirmation. Turn off “Confirm email” (see README, Step 4).");
      }
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email: usernameToEmail(name), password });
      if (error) {
        setBusy(false);
        if (error.code === "invalid_credentials" || error.message.toLowerCase().includes("invalid login")) {
          return setError("Incorrect username or password.");
        }
        return setError(error.message);
      }
    }
    router.replace("/pin");
  }

  return (
    <main className="relative flex min-h-dvh flex-col overflow-hidden">
      <Scenery className="h-[30vh]" bottom="3rem" />
      <div className="relative mx-auto flex w-full max-w-sm flex-1 flex-col px-6 pt-6 pb-10">
        <Link href="/" className="-ml-2 inline-flex h-10 w-10 items-center justify-center rounded-full text-ink transition hover:bg-surface-2" aria-label="Back">
          <ArrowLeft size={20} />
        </Link>

        <div className="animate-rise-in mt-10 flex flex-col items-center text-center sm:mt-16">
          <LogoMark className="h-10 w-10 text-ink" />
          <h1 className="mt-5 text-2xl font-semibold tracking-tight">{isRegister ? "Create Account" : "Welcome Back"}</h1>
          <p className="mt-1.5 text-sm text-muted">{isRegister ? "Start your trading journal journey" : "Sign in to continue your journal"}</p>
        </div>

        <form onSubmit={submit} className="animate-rise-in mt-9 flex flex-col gap-3" style={{ animationDelay: "60ms" }}>
          <Field icon={<User size={18} />} value={username} onChange={setUsername} placeholder="Username" autoComplete="username" autoFocus />
          <Field
            icon={<Lock size={18} />}
            type="password"
            value={password}
            onChange={setPassword}
            placeholder="Password"
            autoComplete={isRegister ? "new-password" : "current-password"}
          />
          {isRegister && (
            <Field icon={<Lock size={18} />} type="password" value={confirm} onChange={setConfirm} placeholder="Confirm Password" autoComplete="new-password" />
          )}

          <p className={`min-h-5 text-center text-[13px] text-loss transition-opacity ${error ? "opacity-100" : "opacity-0"}`} role="alert">
            {error}
          </p>

          <button type="submit" disabled={busy} className={primaryButton}>
            {busy ? "Please wait…" : isRegister ? "Sign Up" : "Sign In"}
          </button>
        </form>

        <p className="mt-6 text-center text-[13px] text-muted">
          {isRegister ? "Already have an account? " : "New to trading.log? "}
          <Link href={isRegister ? "/login" : "/register"} className="font-medium text-ink hover:underline">
            {isRegister ? "Sign In" : "Create one"}
          </Link>
        </p>
        <Copyright className="mt-auto pt-8" />
      </div>
    </main>
  );
}