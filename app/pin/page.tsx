"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Delete, Lock } from "lucide-react";
import { Scenery, Spinner, primaryButton } from "@/components/ui";
import { getPinStatus, signOut, supabase, unlockFlag, usernameToEmail } from "@/lib/supabase";

type Mode = "loading" | "setup" | "confirm" | "unlock" | "forgot" | "done" | "error";

const COPY: Record<string, { title: string; subtitle: string }> = {
  setup: { title: "Set Your PIN", subtitle: "Keep your journal secure" },
  reset: { title: "Set a New PIN", subtitle: "Choose a new 4-digit PIN" },
  confirm: { title: "Confirm Your PIN", subtitle: "Enter it once more" },
  unlock: { title: "Welcome back", subtitle: "Enter your PIN to open your journal" },
  forgot: { title: "Forgot your PIN?", subtitle: "Enter your password to set a new one" },
};

export default function PinPage() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("loading");
  const [isReset, setIsReset] = useState(false);
  const [username, setUsername] = useState("");
  const [pin, setPin] = useState("");
  const [firstPin, setFirstPin] = useState("");
  const [message, setMessage] = useState("");
  const [shake, setShake] = useState(0);
  const [busy, setBusy] = useState(false);
  const [lockedUntil, setLockedUntil] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [password, setPassword] = useState("");
  const submitting = useRef(false);
  const lastPress = useRef({ key: "", at: 0 });

  const fail = (text: string) => {
    setMessage(text);
    setShake((n) => n + 1);
    setPin("");
  };

  useEffect(() => {
    (async () => {
      const { data } = await supabase.auth.getSession();
      if (!data.session) return router.replace("/login");

      const status = await getPinStatus();
      if (!status) {
        setMessage("Couldn't load your profile. Make sure supabase/schema.sql has been run, then sign in again.");
        return setMode("error");
      }
      setUsername(status.username);

      if (!status.has_pin) return setMode("setup");
      if (status.unlocked && unlockFlag.get()) return router.replace("/dashboard");

      await supabase.rpc("lock_app");
      unlockFlag.clear();
      if (status.locked_until) setLockedUntil(new Date(status.locked_until).getTime());
      setMode("unlock");
    })();
  }, [router]);

  useEffect(() => {
    if (!lockedUntil) return;
    const t = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= lockedUntil) {
        setLockedUntil(null);
        setMessage("");
      }
    }, 1000);
    return () => clearInterval(t);
  }, [lockedUntil]);

  const finish = useCallback(() => {
    unlockFlag.set();
    setMode("done");
    setTimeout(() => router.replace("/dashboard"), 650);
  }, [router]);

  const submit = useCallback(
    async (value: string) => {
      if (submitting.current) return;
      submitting.current = true;
      setBusy(true);

      if (mode === "setup") {
        setFirstPin(value);
        setPin("");
        setMessage("");
        setMode("confirm");
      } else if (mode === "confirm") {
        if (value !== firstPin) {
          setMode("setup");
          setFirstPin("");
          fail("PINs didn't match. Let's try again.");
        } else {
          const { error } = await supabase.rpc("set_pin", { p_pin: value });
          if (error) {
            setMode("setup");
            setFirstPin("");
            fail(error.message);
          } else finish();
        }
      } else if (mode === "unlock") {
        const { data, error } = await supabase.rpc("verify_pin", { p_pin: value });
        const result = data as { ok: boolean; reason?: string; remaining?: number; locked_until?: string } | null;
        if (error || !result) fail("Something went wrong. Please try again.");
        else if (result.ok) finish();
        else if (result.reason === "locked" && result.locked_until) {
          setLockedUntil(new Date(result.locked_until).getTime());
          fail("Too many attempts.");
        } else if (result.reason === "wrong") {
          fail(result.remaining === 1 ? "Incorrect PIN · 1 attempt left" : `Incorrect PIN · ${result.remaining} attempts left`);
        } else fail("Incorrect PIN");
      }

      setBusy(false);
      submitting.current = false;
    },
    [mode, firstPin, finish]
  );

  const press = useCallback(
    (key: string) => {
      if (busy || lockedUntil || !["setup", "confirm", "unlock"].includes(mode)) return;
      const now = performance.now();
      if (lastPress.current.key === key && now - lastPress.current.at < 50) return;
      lastPress.current = { key, at: now };
      if (key === "back") return setPin((p) => p.slice(0, -1));
      setMessage("");
      setPin((p) => (p.length >= 4 ? p : p + key));
    },
    [busy, lockedUntil, mode]
  );

  useEffect(() => {
    if (pin.length !== 4) return;
    const t = setTimeout(() => submit(pin), 160);
    return () => clearTimeout(t);
  }, [pin, submit]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^[0-9]$/.test(e.key)) {
        if (!e.repeat) press(e.key);
      }
      else if (e.key === "Backspace") press("back");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [press]);

  async function resetWithPassword(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    const { error } = await supabase.auth.signInWithPassword({ email: usernameToEmail(username), password });
    setBusy(false);
    setPassword("");
    if (error) return setMessage("Incorrect password.");
    setIsReset(true);
    setLockedUntil(null);
    setPin("");
    setMode("setup");
  }

  async function handleSignOut() {
    await signOut();
    router.replace("/");
  }

  if (mode === "loading") {
    return (
      <main className="flex min-h-dvh items-center justify-center">
        <Spinner />
      </main>
    );
  }

  const copyKey = mode === "setup" && isReset ? "reset" : mode;
  const copy = COPY[copyKey] ?? COPY.unlock;
  const secondsLeft = lockedUntil ? Math.max(0, Math.ceil((lockedUntil - now) / 1000)) : 0;
  const countdown = `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, "0")}`;

  return (
    <main className="relative flex min-h-dvh flex-col overflow-hidden">
      <Scenery className="h-[22vh] opacity-70" />
      <div className="relative mx-auto flex w-full max-w-xs flex-1 flex-col items-center px-6 pt-[12vh] pb-8">
        <div
          className={`flex h-14 w-14 items-center justify-center rounded-full transition-colors duration-500 ${
            mode === "done" ? "bg-profit-soft text-profit" : "text-ink"
          }`}
        >
          {mode === "done" ? <Check size={28} className="animate-pop" /> : <Lock size={30} strokeWidth={1.75} />}
        </div>

        <div key={copyKey} className="animate-rise-in mt-4 text-center">
          <h1 className="text-[22px] font-semibold tracking-tight">
            {mode === "done" ? "You're in" : mode === "unlock" && username ? `Welcome back, ${username}` : copy.title}
          </h1>
          <p className="mt-1 text-sm text-muted">{mode === "done" ? "Opening your journal…" : mode === "error" ? "" : copy.subtitle}</p>
        </div>

        {mode === "error" ? (
          <div className="mt-10 flex w-full flex-col items-center gap-6">
            <p className="text-center text-sm text-loss">{message}</p>
            <button onClick={handleSignOut} className={primaryButton}>
              Sign out
            </button>
          </div>
        ) : mode === "forgot" ? (
          <form onSubmit={resetWithPassword} className="animate-rise-in mt-10 flex w-full flex-col gap-3">
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              autoComplete="current-password"
              autoFocus
              className="h-12 rounded-xl border border-line bg-surface px-4 text-[15px] outline-none placeholder:text-muted focus:border-muted/60"
            />
            <p className="min-h-5 text-center text-[13px] text-loss">{message}</p>
            <button type="submit" disabled={busy || !password} className={primaryButton}>
              {busy ? "Checking…" : "Continue"}
            </button>
            <button
              type="button"
              onClick={() => {
                setMessage("");
                setMode("unlock");
              }}
              className="h-10 text-sm text-muted transition hover:text-ink"
            >
              Back to PIN
            </button>
          </form>
        ) : (
          <>
            <div key={shake} className={`mt-10 flex gap-5 ${shake ? "animate-shake" : ""}`} aria-label={`${pin.length} of 4 digits entered`}>
              {[0, 1, 2, 3].map((i) => (
                <span
                  key={i}
                  className={`h-3.5 w-3.5 rounded-full border transition-all duration-200 ${
                    mode === "done" || i < pin.length ? "scale-110 border-ink bg-ink" : "border-muted/60 bg-transparent"
                  }`}
                />
              ))}
            </div>

            <p className="mt-5 min-h-5 text-center text-[13px] text-loss" role="alert">
              {lockedUntil ? `Too many attempts. Try again in ${countdown}` : message}
            </p>

            <div className={`mt-6 grid w-full grid-cols-3 gap-3 transition-opacity ${lockedUntil || mode === "done" ? "pointer-events-none opacity-40" : ""}`}>
              {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "back"].map((k, i) =>
                k === "" ? (
                  <span key={i} />
                ) : (
                  <button
                    key={i}
                    type="button"
                    onPointerDown={(e) => {
                      if (e.button !== 0) return;
                      e.preventDefault();
                      press(k);
                    }}
                    onClick={(e) => {
                      if (e.detail === 0) press(k);
                    }}
                    aria-label={k === "back" ? "Delete digit" : k}
                    className="num flex h-14 touch-manipulation select-none items-center justify-center rounded-2xl bg-surface-2 text-xl font-medium text-ink transition hover:brightness-[0.97] active:scale-95 active:brightness-95 dark:hover:brightness-110"
                  >
                    {k === "back" ? <Delete size={20} strokeWidth={1.75} /> : k}
                  </button>
                )
              )}
            </div>

            <div className="mt-auto flex items-center gap-5 pt-8 text-[13px] text-muted">
              {mode === "unlock" && (
                <>
                  <button
                    onClick={() => {
                      setMessage("");
                      setMode("forgot");
                    }}
                    className="transition hover:text-ink"
                  >
                    Forgot PIN?
                  </button>
                  <span className="h-3 w-px bg-line" />
                </>
              )}
              {mode !== "done" && (
                <button onClick={handleSignOut} className="transition hover:text-ink">
                  Sign out
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </main>
  );
}