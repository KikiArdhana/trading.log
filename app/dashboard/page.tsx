"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Coffee,
  Heart,
  Leaf,
  Lightbulb,
  Lock,
  LogOut,
  Minus,
  Moon,
  Pencil,
  Settings,
  Sun,
  Trash,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";
import { LogoMark, Spinner, primaryButton } from "@/components/ui";
import { Ticker } from "@/components/ticker";
import { getPinStatus, signOut, supabase, unlockFlag } from "@/lib/supabase";

type Entry = { id: string; entry_date: string; pnl: number; note: string };
type Stats = { net: number; tradingDays: number; wins: number; winRate: number | null; avg: number | null };

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MONTHS_SHORT = MONTHS.map((m) => m.slice(0, 3));
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MAX_AMOUNT = 1_000_000_000_000;

const pad = (n: number) => String(n).padStart(2, "0");
const dateKey = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
const todayKey = () => {
  const t = new Date();
  return dateKey(t.getFullYear(), t.getMonth(), t.getDate());
};
const parseKey = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const longDate = (key: string) => {
  const d = parseKey(key);
  return `${WEEKDAYS[d.getDay()]}, ${MONTHS_SHORT[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
};

const groupDigits = (n: number) => String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
const formatIDR = (n: number) => (n > 0 ? "+" : n < 0 ? "-" : "") + "Rp" + groupDigits(n);
const formatCompact = (n: number) => {
  const a = Math.abs(n);
  const sign = n > 0 ? "+" : n < 0 ? "-" : "";
  const trim = (v: number, digits: number) => String(Number(v.toFixed(digits)));
  if (a < 1_000) return sign + a;
  if (a < 1_000_000) return sign + trim(a / 1_000, a < 100_000 ? 1 : 0) + "k";
  if (a < 1_000_000_000) return sign + trim(a / 1_000_000, 2) + "M";
  return sign + trim(a / 1_000_000_000, 2) + "B";
};
const tone = (n: number) => (n > 0 ? "text-profit" : n < 0 ? "text-loss" : "text-muted");
const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];

function greetingFor(hour: number) {
  if (hour >= 4 && hour < 11) return { text: "Selamat pagi", emoji: hour < 6 ? "🌅" : "☀️" };
  if (hour >= 11 && hour < 15) return { text: "Selamat siang", emoji: "🌤️" };
  if (hour >= 15 && hour < 18) return { text: "Selamat sore", emoji: "🌇" };
  return { text: "Selamat malam", emoji: "🌙" };
}

const displayName = (username: string) =>
  username
    .split("_")
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(" ");

function computeStats(entries: Entry[]): Stats {
  const net = entries.reduce((sum, e) => sum + e.pnl, 0);
  const traded = entries.filter((e) => e.pnl !== 0);
  const wins = traded.filter((e) => e.pnl > 0).length;
  return {
    net,
    tradingDays: traded.length,
    wins,
    winRate: traded.length ? (wins / traded.length) * 100 : null,
    avg: traded.length ? net / traded.length : null,
  };
}

const QUOTES = [
  ["Consistency is the key to long-term success.", "Keep going, you're doing great."],
  ["Protect your capital first.", "Profit akan mengikuti disiplin."],
  ["Follow the plan, not the noise.", "Tenang adalah keunggulan."],
  ["Small, steady steps compound.", "Catat, renungkan, bertumbuh."],
  ["A loss is tuition, not failure.", "Yang penting terus belajar."],
  ["The best traders are patient.", "Tunggu setup terbaikmu."],
];

const MESSAGES = {
  profit: {
    titles: ["Wahh, profit kamu hari ini!", "Mantap, hari yang hijau!", "Nice, profit hari ini!"],
    notes: [
      "Jangan lupa bersyukur atas setiap pencapaian kecil. Keep growing!",
      "Konsistensi kecil hari ini adalah fondasi besar untuk esok hari.",
      "Nikmati hasilnya, tetap rendah hati, dan tetap ikuti trading plan.",
    ],
  },
  loss: {
    titles: ["Today is a learning day.", "Hari ini adalah hari belajar.", "Setiap hari mengajarkan sesuatu."],
    notes: [
      "Tidak semua hari menghasilkan profit. Yang penting, jangan berhenti belajar dan tetap disiplin pada trading plan.",
      "Loss adalah bagian dari proses. Istirahat sejenak, evaluasi dengan tenang, dan kembali besok dengan kepala dingin.",
      "Kamu sudah mencatatnya dengan jujur — itu langkah penting. Tidak perlu mengejar kerugian; besok adalah hari baru.",
    ],
  },
  zero: {
    titles: ["Sometimes doing nothing is the best trade."],
    notes: ["Disiplin juga merupakan sebuah kemenangan.", "Menunggu setup yang tepat juga sebuah keahlian."],
  },
};

export default function DashboardPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [username, setUsername] = useState("");
  const [dark, setDark] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [view, setView] = useState(() => {
    const t = new Date();
    return { y: t.getFullYear(), m: t.getMonth() };
  });
  const [entries, setEntries] = useState<Record<string, Entry>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [celebration, setCelebration] = useState<{ pnl: number; title: string; note: string } | null>(null);
  const [quote, setQuote] = useState(0);
  const [clock, setClock] = useState(() => new Date());
  const menuRef = useRef<HTMLDivElement>(null);

  const relock = useCallback(() => {
    unlockFlag.clear();
    router.replace("/pin");
  }, [router]);

  useEffect(() => {
    setDark(document.documentElement.classList.contains("dark"));
    setQuote(Math.floor(Math.random() * QUOTES.length));

    const check = async () => {
      const { data } = await supabase.auth.getSession();
      if (!data.session) return router.replace("/login");
      if (!unlockFlag.get()) return relock();
      const status = await getPinStatus();
      if (!status?.unlocked) return relock();
      setUsername(status.username);
      setReady(true);
    };
    check();

    const onVisible = () => document.visibilityState === "visible" && check();
    document.addEventListener("visibilitychange", onVisible);
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") router.replace("/login");
    });
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      sub.subscription.unsubscribe();
    };
  }, [router, relock]);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    setLoading(true);
    setLoadError("");
    const from = dateKey(view.y, view.m, 1);
    const to = dateKey(view.y, view.m, new Date(view.y, view.m + 1, 0).getDate());
    supabase
      .from("trading_entries")
      .select("id, entry_date, pnl, note")
      .gte("entry_date", from)
      .lte("entry_date", to)
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) setLoadError("Couldn't load your entries. Check your connection and try again.");
        else setEntries(Object.fromEntries((data as Entry[]).map((e) => [e.entry_date, { ...e, pnl: Number(e.pnl) }])));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [ready, view]);

  useEffect(() => {
    const t = setInterval(() => setClock(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: MouseEvent) => menuRef.current && !menuRef.current.contains(e.target as Node) && setMenuOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menuOpen]);

  const stats = useMemo(() => computeStats(Object.values(entries)), [entries]);

  const cells = useMemo(() => {
    const first = new Date(view.y, view.m, 1).getDay();
    const days = new Date(view.y, view.m + 1, 0).getDate();
    const prevDays = new Date(view.y, view.m, 0).getDate();
    const total = Math.ceil((first + days) / 7) * 7;
    return Array.from({ length: total }, (_, i) => {
      const d = i - first + 1;
      if (d < 1) return { day: prevDays + d, key: null };
      if (d > days) return { day: d - days, key: null };
      return { day: d, key: dateKey(view.y, view.m, d) };
    });
  }, [view]);

  const today = todayKey();
  const now = new Date();
  const isCurrentMonth = view.y === now.getFullYear() && view.m === now.getMonth();

  function shiftMonth(delta: number) {
    setView(({ y, m }) => {
      const d = new Date(y, m + delta, 1);
      return { y: d.getFullYear(), m: d.getMonth() };
    });
  }

  function toggleTheme() {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("theme", next ? "dark" : "light");
    } catch {}
  }

  async function lockNow() {
    await supabase.rpc("lock_app");
    relock();
  }

  async function handleSignOut() {
    await signOut();
    router.replace("/");
  }

  function handleSaved(entry: Entry) {
    setEntries((prev) => ({ ...prev, [entry.entry_date]: entry }));
    setSelected(null);
    const kind = entry.pnl > 0 ? "profit" : entry.pnl < 0 ? "loss" : "zero";
    setCelebration({ pnl: entry.pnl, title: pick(MESSAGES[kind].titles), note: pick(MESSAGES[kind].notes) });
  }

  function handleDeleted(date: string) {
    setEntries((prev) => {
      const next = { ...prev };
      delete next[date];
      return next;
    });
    setSelected(null);
  }

  if (!ready) {
    return (
      <main className="flex min-h-dvh items-center justify-center">
        <Spinner />
      </main>
    );
  }

  const greeting = greetingFor(clock.getHours());
  const dateLine = `${new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(clock)} · ${new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", timeZoneName: "short" }).format(clock)}`;

  const entryCount = Object.keys(entries).length;
  const netValue = entryCount ? formatIDR(stats.net) : "Rp0";
  const NetIcon = stats.net < 0 ? TrendingDown : TrendingUp;

  return (
    <main className="mx-auto w-full max-w-4xl px-4 pt-5 pb-12 sm:px-8 sm:pt-8">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <LogoMark className="h-6 w-6 text-ink" />
          <span className="text-[19px] font-semibold tracking-tight">trading.log</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button onClick={toggleTheme} className="flex h-10 w-10 items-center justify-center rounded-full text-ink transition hover:bg-surface-2" aria-label="Toggle theme">
            {dark ? <Sun size={19} strokeWidth={1.75} /> : <Moon size={19} strokeWidth={1.75} />}
          </button>
          <div className="relative" ref={menuRef}>
            <button
              onClick={() => setMenuOpen((o) => !o)}
              className={`flex h-10 w-10 items-center justify-center rounded-full text-ink transition hover:bg-surface-2 ${menuOpen ? "bg-surface-2" : ""}`}
              aria-label="Settings"
              aria-expanded={menuOpen}
            >
              <Settings size={19} strokeWidth={1.75} />
            </button>
            {menuOpen && (
              <div className="animate-modal-in absolute right-0 z-30 mt-2 w-56 overflow-hidden rounded-2xl border border-line bg-surface p-1.5 shadow-[0_12px_40px_-12px_rgba(0,0,0,0.18)]">
                <div className="px-3 pt-2 pb-2.5">
                  <p className="text-[12px] text-muted">Signed in as</p>
                  <p className="truncate text-sm font-medium">{username}</p>
                </div>
                <div className="my-1 h-px bg-line" />
                <button onClick={toggleTheme} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition hover:bg-surface-2">
                  {dark ? <Sun size={16} /> : <Moon size={16} />} {dark ? "Light mode" : "Dark mode"}
                </button>
                <button onClick={lockNow} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition hover:bg-surface-2">
                  <Lock size={16} /> Lock journal
                </button>
                <button onClick={handleSignOut} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm text-loss transition hover:bg-surface-2">
                  <LogOut size={16} /> Sign out
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <Ticker />

      <section className="animate-rise-in mt-3 sm:mt-9">
        <h2 className="text-[25px] font-semibold tracking-tight sm:text-[22px]">
          {greeting.text}, {displayName(username)} <span aria-hidden>{greeting.emoji}</span>
        </h2>
        <p className="mt-0.5 text-[13px] text-muted">{dateLine}</p>
      </section>

      <section className={`surface-transition mt-6 rounded-2xl border border-line bg-surface p-4 transition-opacity sm:p-5 ${loading ? "opacity-60" : ""}`}>
        <div className="flex items-start justify-between">
          <p className="text-[12px] text-muted sm:text-[13px]">Net P&L</p>
          {netValue !== "Rp0" && <NetIcon size={16} className={tone(stats.net)} />}
        </div>
        <p className={`num mt-1.5 truncate text-[22px] font-semibold sm:text-[24px] ${tone(stats.net)}`}>{netValue}</p>
        <p className="mt-0.5 text-[12px] text-muted">
          {entryCount} {entryCount === 1 ? "entry" : "entries"}
        </p>
      </section>

      <section className="surface-transition mt-4 overflow-hidden rounded-2xl border border-line bg-surface">
        <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3 sm:px-5">
          <h1 className="min-w-0 truncate text-[20px] font-semibold tracking-tight sm:text-[24px]">
            {MONTHS[view.m]} <span className="num">{view.y}</span>
          </h1>
          <div className="flex shrink-0 items-center gap-1">
            {!isCurrentMonth && (
              <button
                onClick={() => setView({ y: now.getFullYear(), m: now.getMonth() })}
                className="mr-1 h-8 rounded-full border border-line px-3 text-[13px] text-ink transition hover:bg-surface-2"
              >
                Today
              </button>
            )}
            <button onClick={() => shiftMonth(-1)} className="flex h-8 w-8 items-center justify-center rounded-full border border-line bg-surface transition hover:bg-surface-2" aria-label="Previous month">
              <ChevronLeft size={16} />
            </button>
            <button onClick={() => shiftMonth(1)} className="flex h-8 w-8 items-center justify-center rounded-full border border-line bg-surface transition hover:bg-surface-2" aria-label="Next month">
              <ChevronRight size={16} />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 border-b border-line">
          {WEEKDAYS.map((d) => (
            <div key={d} className="py-2.5 text-center text-[12px] font-medium text-muted sm:text-[13px]">
              {d}
            </div>
          ))}
        </div>
        <div className={`grid grid-cols-7 gap-px bg-line transition-opacity ${loading ? "opacity-60" : ""}`}>
          {cells.map((cell, i) => {
            if (!cell.key) {
              return (
                <div key={i} className="min-h-[58px] bg-surface p-1.5 sm:min-h-[84px] sm:p-2.5">
                  <span className="num text-[12px] text-muted/50 sm:text-[13px]">{cell.day}</span>
                </div>
              );
            }
            const entry = entries[cell.key];
            const isToday = cell.key === today;
            return (
              <button
                key={cell.key}
                onClick={() => setSelected(cell.key)}
                className="group flex min-h-[58px] flex-col items-start bg-surface p-1.5 text-left transition-colors hover:bg-surface-2 focus-visible:relative focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-muted sm:min-h-[84px] sm:p-2.5"
                aria-label={`${longDate(cell.key)}${entry ? `, ${formatIDR(entry.pnl)}` : ", no entry"}`}
              >
                <span
                  className={`num flex h-6 min-w-6 items-center justify-center rounded-full text-[12px] sm:text-[13px] ${
                    isToday ? "bg-button px-1.5 font-semibold text-button-ink" : "-ml-0.5 text-ink"
                  }`}
                >
                  {cell.day}
                </span>
                {entry && (
                  <span className={`num mt-auto w-full truncate text-[11px] font-medium sm:mt-1.5 sm:text-[13px] ${tone(entry.pnl)}`}>
                    {entry.pnl === 0 ? "0" : formatCompact(entry.pnl)}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {loadError && <p className="mt-4 text-center text-sm text-loss">{loadError}</p>}

      <section className="surface-transition mt-5 flex items-center gap-4 rounded-2xl border border-line bg-surface px-5 py-4">
        <Lightbulb size={20} className="shrink-0 text-[#d4a63a]" strokeWidth={1.75} />
        <div key={quote} className="animate-fade-in min-w-0 flex-1">
          <p className="text-sm font-medium">{QUOTES[quote][0]}</p>
          <p className="text-[13px] text-muted">{QUOTES[quote][1]}</p>
        </div>
        <button onClick={() => setQuote((q) => (q + 1) % QUOTES.length)} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted transition hover:bg-surface-2 hover:text-ink" aria-label="Next thought">
          <ArrowRight size={17} />
        </button>
      </section>

      {selected && (
        <EntryModal
          date={selected}
          entry={entries[selected]}
          stats={stats}
          monthLabel={MONTHS_SHORT[view.m]}
          isToday={selected === today}
          onClose={() => setSelected(null)}
          onSaved={handleSaved}
          onDeleted={handleDeleted}
          onLocked={relock}
        />
      )}

      {celebration && <Celebration {...celebration} onClose={() => setCelebration(null)} />}
    </main>
  );
}

function EntryModal({
  date,
  entry,
  stats,
  monthLabel,
  isToday,
  onClose,
  onSaved,
  onDeleted,
  onLocked,
}: {
  date: string;
  entry?: Entry;
  stats: Stats;
  monthLabel: string;
  isToday: boolean;
  onClose: () => void;
  onSaved: (e: Entry) => void;
  onDeleted: (date: string) => void;
  onLocked: () => void;
}) {
  const [mode, setMode] = useState<"view" | "edit" | "delete">(entry ? "view" : "edit");
  const [digits, setDigits] = useState(entry ? String(Math.abs(entry.pnl)) : "");
  const [isLoss, setIsLoss] = useState(entry ? entry.pnl < 0 : false);
  const [note, setNote] = useState(entry?.note ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose, busy]);

  useEffect(() => {
    if (mode === "edit") setTimeout(() => amountRef.current?.focus(), 80);
  }, [mode]);

  const amount = digits === "" ? null : Number(digits);
  const signed = amount === null ? null : isLoss ? -amount : amount;

  function onAmountChange(value: string) {
    if (value.includes("-")) setIsLoss(true);
    else if (value.includes("+")) setIsLoss(false);
    const clean = value.replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, 13);
    setDigits(clean);
    setError("");
  }

  function handleDbError(err: { code?: string; message: string }) {
    if (err.code === "42501" || err.code === "PGRST116") return onLocked();
    if (err.code === "23505") return setError("This day already has an entry. Close and reopen it to edit.");
    if (err.code === "23514") return setError("That value isn't allowed. Check the amount and note length.");
    setError("Couldn't save. Check your connection and try again.");
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (signed === null) return setError("Enter an amount — use 0 if you didn't trade today.");
    if (Math.abs(signed) > MAX_AMOUNT) return setError("That amount is too large.");
    if (note.length > 1000) return setError("Reflection must be 1000 characters or less.");

    setBusy(true);
    setError("");
    const payload = { pnl: signed, note: note.trim() };
    const query = entry
      ? supabase.from("trading_entries").update(payload).eq("id", entry.id)
      : supabase.from("trading_entries").insert({ ...payload, entry_date: date, user_id: (await supabase.auth.getSession()).data.session?.user.id });
    const { data, error: err } = await query.select("id, entry_date, pnl, note").single();
    setBusy(false);
    if (err) return handleDbError(err);
    onSaved({ ...(data as Entry), pnl: Number((data as Entry).pnl) });
  }

  async function remove() {
    if (!entry) return;
    setBusy(true);
    const { error: err, count } = await supabase.from("trading_entries").delete({ count: "exact" }).eq("id", entry.id);
    setBusy(false);
    if (err) return handleDbError(err);
    if (count === 0) return onLocked();
    onDeleted(date);
  }

  const kind = entry ? (entry.pnl > 0 ? "profit" : entry.pnl < 0 ? "loss" : "zero") : null;
  const ResultIcon = kind === "profit" ? TrendingUp : kind === "loss" ? TrendingDown : Minus;

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center p-3 sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={longDate(date)}>
      <div className="animate-fade-in absolute inset-0 bg-[#151615]/35 backdrop-blur-[2px]" onClick={() => !busy && onClose()} />
      <div className="animate-modal-in relative max-h-[calc(100dvh-1.5rem)] w-full max-w-md overflow-y-auto rounded-3xl border border-line bg-surface shadow-[0_24px_80px_-24px_rgba(0,0,0,0.35)]">
        <div className="flex items-center justify-between px-5 pt-5 sm:px-6">
          {mode === "view" ? (
            <div className="flex gap-1">
              <button onClick={() => setMode("edit")} className="flex h-9 w-9 items-center justify-center rounded-full transition hover:bg-surface-2" aria-label="Edit entry">
                <Pencil size={17} strokeWidth={1.75} />
              </button>
              <button onClick={() => setMode("delete")} className="flex h-9 w-9 items-center justify-center rounded-full text-loss transition hover:bg-loss-soft" aria-label="Delete entry">
                <Trash size={17} strokeWidth={1.75} />
              </button>
            </div>
          ) : (
            <span className="w-9" />
          )}
          <button onClick={onClose} disabled={busy} className="flex h-9 w-9 items-center justify-center rounded-full text-muted transition hover:bg-surface-2 hover:text-ink" aria-label="Close">
            <X size={19} />
          </button>
        </div>

        {mode === "edit" ? (
          <form onSubmit={save} className="animate-fade-in px-5 pb-6 sm:px-7">
            <div className="text-center">
              {!entry && (
                <p className="mb-3 text-[13px] text-muted">
                  {isToday ? "Belum ada cerita untuk hari ini." : "Belum ada cerita untuk tanggal ini."}
                  <br />
                  <span className="text-ink">{isToday ? "Bagaimana trading kamu hari ini?" : "Bagaimana trading kamu hari itu?"}</span>
                </p>
              )}
              <h2 className="text-lg font-semibold tracking-tight">{entry ? "Edit Entry" : "Add Trading Entry"}</h2>
              <p className="mt-0.5 text-[13px] text-muted">{longDate(date)}</p>
            </div>

            <label className="mt-6 flex cursor-text items-baseline justify-center" onClick={() => amountRef.current?.focus()}>
              <span className={`num text-[34px] font-semibold transition-colors ${signed === null ? "text-muted/60" : tone(signed)}`}>
                {signed === null || signed === 0 ? "" : signed > 0 ? "+" : "-"}Rp
              </span>
              <input
                ref={amountRef}
                value={digits === "" ? "" : groupDigits(Number(digits))}
                onChange={(e) => onAmountChange(e.target.value)}
                inputMode="numeric"
                placeholder="0"
                aria-label="Profit or loss amount in rupiah"
                style={{ width: `${Math.max(1, (digits === "" ? 1 : groupDigits(Number(digits)).length)) + 0.4}ch` }}
                className={`num min-w-0 bg-transparent text-[34px] font-semibold outline-none placeholder:text-muted/60 ${signed === null ? "" : tone(signed)}`}
              />
            </label>

            <div className="mt-4 grid grid-cols-2 gap-2 rounded-full bg-surface-2 p-1">
              {[
                { label: "Profit (+)", loss: false, active: "bg-profit text-white dark:text-[#151615]" },
                { label: "Loss (−)", loss: true, active: "bg-loss text-white dark:text-[#151615]" },
              ].map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => setIsLoss(opt.loss)}
                  className={`h-10 rounded-full text-sm font-medium transition ${isLoss === opt.loss ? opt.active + " shadow-sm" : "text-muted hover:text-ink"}`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <p className="mt-2 text-center text-[12px] text-muted">Enter 0 for a no-trade day.</p>

            <label className="mt-5 block">
              <span className="text-sm font-medium">Your Reflection</span>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value.slice(0, 1000))}
                rows={4}
                placeholder="Apa yang berjalan baik? Apa yang bisa diperbaiki?"
                className="mt-2 w-full resize-none rounded-2xl border border-line bg-bg px-4 py-3 text-[15px] leading-relaxed outline-none placeholder:text-muted focus:border-muted/60"
              />
              {note.length > 800 && <span className="num block text-right text-[12px] text-muted">{note.length}/1000</span>}
            </label>

            <p className="mt-2 min-h-5 text-center text-[13px] text-loss" role="alert">
              {error}
            </p>

            <button type="submit" disabled={busy} className={`${primaryButton} mt-1`}>
              {busy ? "Saving…" : "Save Entry"}
            </button>
            <button type="button" onClick={() => (entry ? setMode("view") : onClose())} className="mt-2 h-11 w-full rounded-full text-sm text-muted transition hover:text-ink">
              Cancel
            </button>
          </form>
        ) : entry && kind ? (
          <div className="animate-fade-in px-5 pb-6 sm:px-7">
            <p className="mt-1 text-[17px] font-medium">{longDate(date)}</p>

            <div
              className={`mt-4 flex items-center gap-4 rounded-2xl px-5 py-4 ${
                kind === "profit" ? "bg-profit-soft" : kind === "loss" ? "bg-loss-soft" : "bg-surface-2"
              }`}
            >
              <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface/70 ${tone(entry.pnl)}`}>
                <ResultIcon size={20} />
              </span>
              <div className="min-w-0">
                <p className={`text-sm ${tone(entry.pnl)}`}>{kind === "profit" ? "Profit" : kind === "loss" ? "Loss" : "No trade"}</p>
                <p className={`num truncate text-[26px] font-semibold ${kind === "zero" ? "text-ink" : tone(entry.pnl)}`}>{formatIDR(entry.pnl)}</p>
              </div>
            </div>

            <h3 className="mt-6 text-sm font-medium">Reflection</h3>
            <p className={`mt-1.5 text-[15px] leading-relaxed whitespace-pre-wrap ${entry.note ? "text-ink" : "text-muted"}`}>
              {entry.note || "Tidak ada catatan untuk hari ini."}
            </p>

            {mode === "delete" ? (
              <div className="animate-rise-in mt-6 rounded-2xl border border-line bg-bg p-4 text-center">
                <p className="text-sm font-medium">Delete this entry?</p>
                <p className="mt-0.5 text-[13px] text-muted">This can't be undone.</p>
                {error && <p className="mt-2 text-[13px] text-loss">{error}</p>}
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <button onClick={() => setMode("view")} disabled={busy} className="h-11 rounded-full border border-line text-sm transition hover:bg-surface-2">
                    Keep
                  </button>
                  <button onClick={remove} disabled={busy} className="h-11 rounded-full bg-loss text-sm font-medium text-white transition hover:opacity-90 dark:text-[#151615]">
                    {busy ? "Deleting…" : "Delete"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-6 grid grid-cols-3 border-t border-line pt-4 text-left">
                <div>
                  <p className="text-[12px] text-muted">Total P&L ({monthLabel})</p>
                  <p className={`num mt-0.5 text-[15px] font-semibold ${tone(stats.net)}`}>{formatCompact(stats.net).replace(/^([+-]?)/, "$1Rp")}</p>
                </div>
                <div className="border-l border-line pl-4">
                  <p className="text-[12px] text-muted">Win Rate</p>
                  <p className="num mt-0.5 text-[15px] font-semibold">{stats.winRate === null ? "—" : `${Math.round(stats.winRate)}%`}</p>
                </div>
                <div className="border-l border-line pl-4">
                  <p className="text-[12px] text-muted">Trading Days</p>
                  <p className="num mt-0.5 text-[15px] font-semibold">{stats.tradingDays}</p>
                </div>
              </div>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}

const CONFETTI_COLORS = ["#8fcfa6", "#f2c46d", "#f19c8f", "#9fc3e6", "#c9b6e8", "#65bd8a"];

function Celebration({ pnl, title, note, onClose }: { pnl: number; title: string; note: string; onClose: () => void }) {
  const kind = pnl > 0 ? "profit" : pnl < 0 ? "loss" : "zero";
  const confetti = useMemo(
    () =>
      kind !== "profit"
        ? []
        : Array.from({ length: 36 }, (_, i) => ({
            left: Math.random() * 100,
            delay: Math.random() * 0.9,
            duration: 2.6 + Math.random() * 1.8,
            drift: `${(Math.random() - 0.5) * 120}px`,
            spin: `${(Math.random() > 0.5 ? 1 : -1) * (240 + Math.random() * 480)}deg`,
            color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
            round: Math.random() > 0.7,
          })),
    [kind]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const Icon = kind === "profit" ? TrendingUp : kind === "loss" ? Leaf : Coffee;
  const accent = kind === "profit" ? "bg-profit-soft text-profit" : kind === "loss" ? "bg-calm-soft text-calm" : "bg-surface-2 text-ink";

  return (
    <div className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center overflow-hidden bg-bg/95 px-6 backdrop-blur-md" role="dialog" aria-modal="true">
      {confetti.map((c, i) => (
        <span
          key={i}
          className="confetti-piece"
          style={
            {
              left: `${c.left}%`,
              background: c.color,
              animationDelay: `${c.delay}s`,
              animationDuration: `${c.duration}s`,
              borderRadius: c.round ? "9999px" : undefined,
              width: c.round ? 8 : undefined,
              height: c.round ? 8 : undefined,
              "--drift": c.drift,
              "--spin": c.spin,
            } as React.CSSProperties
          }
        />
      ))}

      <div className="relative flex w-full max-w-sm flex-col items-center text-center">
        <div className="relative">
          {kind !== "profit" && <span className={`animate-breathe absolute inset-0 rounded-full ${accent}`} />}
          <div className={`animate-pop relative flex h-24 w-24 items-center justify-center rounded-full ${accent}`}>
            <Icon size={44} strokeWidth={1.75} className={kind === "profit" ? "animate-float" : ""} />
          </div>
        </div>

        <h2 className="animate-rise-in mt-8 text-[26px] leading-tight font-semibold tracking-tight" style={{ animationDelay: "120ms" }}>
          {title}
        </h2>

        <p
          className={`num animate-rise-in mt-4 text-[40px] font-semibold ${kind === "profit" ? "text-profit" : kind === "loss" ? "text-loss" : "text-ink"}`}
          style={{ animationDelay: "200ms" }}
        >
          {formatIDR(pnl)}
        </p>

        <div className="animate-rise-in mt-6 flex w-full items-start gap-3 rounded-2xl border border-line bg-surface px-5 py-4 text-left" style={{ animationDelay: "300ms" }}>
          <Heart size={16} className={`mt-0.5 shrink-0 ${kind === "profit" ? "fill-current text-loss" : "text-calm"}`} />
          <p className="text-[14px] leading-relaxed text-ink">{note}</p>
        </div>

        <button onClick={onClose} autoFocus className={`${primaryButton} animate-rise-in mt-8`} style={{ animationDelay: "400ms" }}>
          Continue
        </button>
      </div>
    </div>
  );
}