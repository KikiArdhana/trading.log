"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
  Coffee,
  Download,
  Heart,
  Leaf,
  Lightbulb,
  Lock,
  LogOut,
  Minus,
  Moon,
  Pencil,
  Settings,
  Share2,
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

const QUOTES: [string, string][] = [
  ["Rule No. 1: Never lose money. Rule No. 2: Never forget rule No. 1.", "Warren Buffett"],
  ["The stock market is a device for transferring money from the impatient to the patient.", "Warren Buffett"],
  ["Risk comes from not knowing what you're doing.", "Warren Buffett"],
  ["Be fearful when others are greedy, and greedy when others are fearful.", "Warren Buffett"],
  ["Know what you own, and know why you own it.", "Peter Lynch"],
  ["The individual investor should act consistently as an investor and not as a speculator.", "Benjamin Graham"],
  ["The four most dangerous words in investing are: 'This time it's different.'", "Sir John Templeton"],
  ["It's not whether you're right or wrong, but how much you make when you're right and lose when you're wrong.", "George Soros"],
  ["Don't focus on making money; focus on protecting what you have.", "Paul Tudor Jones"],
  ["Amateurs think about how much money they can make. Professionals think about how much they could lose.", "Jack Schwager"],
  ["Win or lose, everybody gets what they want out of the market.", "Ed Seykota"],
  ["The goal of a successful trader is to make the best trades. Money is secondary.", "Alexander Elder"],
  ["Investing should be more like watching paint dry or watching grass grow.", "Paul Samuelson"],
];
const QUOTE_MS = 5000;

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
  const [quotePaused, setQuotePaused] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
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
    if (quotePaused) return;
    const t = setTimeout(() => setQuote((q) => (q + 1) % QUOTES.length), QUOTE_MS);
    return () => clearTimeout(t);
  }, [quote, quotePaused]);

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

  // Running total after each entry of the viewed month, starting from 0 (card chart + share image)
  const series = useMemo(() => {
    const list = Object.values(entries).sort((x, y) => x.entry_date.localeCompare(y.entry_date));
    if (!list.length) return [];
    let sum = 0;
    return [0, ...list.map((e) => (sum += e.pnl))];
  }, [entries]);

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

      <section className={`surface-transition relative mt-6 overflow-hidden rounded-2xl border border-line bg-surface p-4 transition-opacity sm:p-5 ${loading ? "opacity-60" : ""}`}>
        {series.length > 1 && <Sparkline points={series} positive={stats.net >= 0} className="pointer-events-none absolute right-0 bottom-0 h-[62%] w-[62%]" />}
        <div className="relative">
          <div className="flex items-start justify-between">
            <p className="text-[12px] text-muted sm:text-[13px]">Net P&L</p>
            {netValue !== "Rp0" && <NetIcon size={16} className={tone(stats.net)} />}
          </div>
          <p className={`num mt-1.5 truncate pr-10 text-[22px] font-semibold sm:text-[24px] ${tone(stats.net)}`}>{netValue}</p>
          <p className="mt-0.5 text-[12px] text-muted">
            {entryCount} {entryCount === 1 ? "entry" : "entries"}
          </p>
        </div>
        {entryCount > 0 && (
          <button
            onClick={() => setShareOpen(true)}
            className="absolute right-3 bottom-3 flex h-8 w-8 items-center justify-center rounded-full border border-line bg-surface/85 text-muted backdrop-blur-sm transition hover:text-ink"
            aria-label="Share this month's result"
          >
            <Share2 size={15} strokeWidth={1.9} />
          </button>
        )}
      </section>

      <section className="surface-transition mt-2 overflow-hidden rounded-2xl border border-line bg-surface">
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
            const cellTone = !entry || entry.pnl === 0 ? "bg-surface hover:bg-surface-2" : entry.pnl > 0 ? "bg-profit-soft hover:bg-profit-soft/60" : "bg-loss-soft hover:bg-loss-soft/60";
            return (
              <button
                key={cell.key}
                onClick={() => setSelected(cell.key)}
                className={`group flex min-h-[58px] flex-col items-start p-1.5 text-left transition-colors ${cellTone} focus-visible:relative focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-muted sm:min-h-[84px] sm:p-2.5`}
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

      <section
        className="surface-transition relative mt-5 flex cursor-pointer items-center gap-4 overflow-hidden rounded-2xl border border-line bg-surface px-5 py-4 select-none"
        onMouseEnter={() => setQuotePaused(true)}
        onMouseLeave={() => setQuotePaused(false)}
        onClick={() => setQuote((q) => (q + 1) % QUOTES.length)}
        aria-live="polite"
      >
        <style>{`
          @keyframes tl-quote-in { from { opacity: 0; transform: translateX(28px); } to { opacity: 1; transform: none; } }
          @keyframes tl-quote-progress { from { transform: scaleX(0); } to { transform: scaleX(1); } }
        `}</style>
        <Lightbulb size={20} className="shrink-0 text-[#d4a63a]" strokeWidth={1.75} />
        <div key={quote} className="min-h-[54px] min-w-0 flex-1" style={{ animation: "tl-quote-in 520ms cubic-bezier(.2,.8,.2,1) both" }}>
          <p className="line-clamp-2 text-[13.5px] leading-snug font-medium">“{QUOTES[quote][0]}”</p>
          <p className="mt-1 text-[12px] text-muted">— {QUOTES[quote][1]}</p>
        </div>
        <span
          key={`p${quote}`}
          aria-hidden
          className="absolute bottom-0 left-0 h-[2px] w-full origin-left bg-ink/15"
          style={{ animation: `tl-quote-progress ${QUOTE_MS}ms linear both`, animationPlayState: quotePaused ? "paused" : "running" }}
        />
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

      {shareOpen && (
        <ShareModal
          net={stats.net}
          entryCount={entryCount}
          winRate={stats.winRate}
          username={username}
          period={`${MONTHS[view.m]} ${view.y}`}
          series={series}
          onClose={() => setShareOpen(false)}
        />
      )}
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
                 
                  <br />
                  
                </p>
              )}
             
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

function smoothPath(pts: [number, number][]) {
  if (pts.length < 2) return "";
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    const mx = (x0 + x1) / 2;
    d += ` C${mx},${y0} ${mx},${y1} ${x1},${y1}`;
  }
  return d;
}

function scalePoints(points: number[], w: number, h: number, padTop: number, padBottom: number): [number, number][] {
  const min = Math.min(0, ...points);
  const max = Math.max(0, ...points);
  const span = max - min || 1;
  return points.map((v, i) => [(i / (points.length - 1)) * w, padTop + (1 - (v - min) / span) * (h - padTop - padBottom)]);
}

function Sparkline({ points, positive, className = "" }: { points: number[]; positive: boolean; className?: string }) {
  const id = "spark" + useId().replace(/[^a-zA-Z0-9]/g, "");
  const pts = scalePoints(points, 100, 40, 6, 3);
  const line = smoothPath(pts);
  const color = positive ? "var(--profit)" : "var(--loss)";
  const fade = "linear-gradient(to right, transparent 0%, #000 38%)";
  return (
    <svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden className={className} style={{ WebkitMaskImage: fade, maskImage: fade }}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity="0.22" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L100,40 L0,40 Z`} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke={color} strokeOpacity="0.75" strokeWidth="1.6" vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

async function buildShareImage(o: { net: number; entryCount: number; winRate: number | null; username: string; period: string; series: number[] }) {
  const W = 1080, H = 1350, P = 90;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  await document.fonts.ready;
  const ff = getComputedStyle(document.body).fontFamily;
  const up = o.net >= 0;
  const accent = up ? "#5fcf93" : "#ef8a83";

  // background
  g.fillStyle = "#121412";
  g.fillRect(0, 0, W, H);
  const glow = g.createRadialGradient(W * 0.85, H * 0.12, 0, W * 0.85, H * 0.12, W * 0.9);
  glow.addColorStop(0, up ? "rgba(95,207,147,0.20)" : "rgba(239,138,131,0.18)");
  glow.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = glow;
  g.fillRect(0, 0, W, H);
  // dot grid, top right
  for (let r = 0; r < 7; r++)
    for (let k = 0; k < 9; k++) {
      const a = Math.max(0, 0.16 - (r * 0.018 + (8 - k) * 0.014));
      if (a <= 0) continue;
      g.fillStyle = `rgba(255,255,255,${a})`;
      g.beginPath();
      g.arc(W - 70 - (8 - k) * 30, 70 + r * 30, 3, 0, Math.PI * 2);
      g.fill();
    }

  // logo + wordmark
  g.save();
  g.translate(P, 92);
  g.scale(2, 2);
  g.fillStyle = "#f4f4f1";
  g.strokeStyle = "#f4f4f1";
  g.lineWidth = 2;
  g.lineCap = "round";
  g.lineJoin = "round";
  for (const [x, y, w, h] of [[4, 20, 4, 8], [11, 16, 4, 12], [18, 12, 4, 16], [25, 7, 4, 21]]) {
    g.beginPath();
    g.roundRect(x, y, w, h, 1.2);
    g.fill();
  }
  g.stroke(new Path2D("M3 14.5 10 9l5 3.5L24.5 4"));
  g.stroke(new Path2D("M20 4h4.8v4.8"));
  g.restore();
  g.fillStyle = "#f4f4f1";
  g.font = `600 46px ${ff}`;
  g.textBaseline = "middle";
  g.fillText("trading.log", P + 82, 124);

  // headline number
  g.textBaseline = "alphabetic";
  g.fillStyle = "#a0a39f";
  g.font = `400 34px ${ff}`;
  g.fillText(`Net P&L · ${o.period}`, P, 330);
  const value = formatIDR(o.net);
  let size = 100;
  g.font = `600 ${size}px ${ff}`;
  while (g.measureText(value).width > W - P * 2 && size > 60) g.font = `600 ${(size -= 4)}px ${ff}`;
  g.fillStyle = up ? accent : o.net < 0 ? accent : "#f4f4f1";
  g.fillText(value, P - 4, 330 + size + 18);

  // stats
  const sy = 330 + size + 130;
  const stat = (x: number, big: string, small: string) => {
    g.fillStyle = "#f4f4f1";
    g.font = `600 44px ${ff}`;
    g.fillText(big, x, sy);
    g.fillStyle = "#8d908c";
    g.font = `400 30px ${ff}`;
    g.fillText(small, x, sy + 46);
  };
  stat(P, String(o.entryCount), o.entryCount === 1 ? "Entry" : "Total entries");
  stat(P + 330, o.winRate === null ? "—" : `${Math.round(o.winRate)}%`, "Win rate");

  // area chart
  if (o.series.length > 1) {
    const top = 760, h = 380;
    const pts = scalePoints(o.series, W, h, 20, 10).map(([x, y]) => [x, y + top] as [number, number]);
    const path = new Path2D(smoothPath(pts));
    const area = new Path2D(smoothPath(pts) + ` L${W},${top + h} L0,${top + h} Z`);
    const fill = g.createLinearGradient(0, top, 0, top + h);
    fill.addColorStop(0, up ? "rgba(95,207,147,0.32)" : "rgba(239,138,131,0.30)");
    fill.addColorStop(1, "rgba(18,20,18,0)");
    g.fillStyle = fill;
    g.fill(area);
    g.strokeStyle = accent;
    g.lineWidth = 5;
    g.lineJoin = "round";
    g.lineCap = "round";
    g.stroke(path);
  }

  // footer
  g.fillStyle = "rgba(255,255,255,0.08)";
  g.fillRect(P, 1186, W - P * 2, 2);
  g.fillStyle = "#f4f4f1";
  g.font = `500 38px ${ff}`;
  g.fillText(`@${o.username}`, P, 1264);
  g.fillStyle = "#7c7f7b";
  g.font = `400 30px ${ff}`;
  g.textAlign = "right";
  g.fillText("Journal. Reflect. Grow.", W - P, 1262);

  return new Promise<Blob>((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob failed"))), "image/png"));
}

function ShareModal({
  net,
  entryCount,
  winRate,
  username,
  period,
  series,
  onClose,
}: {
  net: number;
  entryCount: number;
  winRate: number | null;
  username: string;
  period: string;
  series: number[];
  onClose: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const fileName = `trading-log-${period.toLowerCase().replace(/\s+/g, "-")}.png`;

  useEffect(() => {
    let objectUrl = "";
    buildShareImage({ net, entryCount, winRate, username, period, series })
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
        setFile(new File([blob], fileName, { type: "image/png" }));
      })
      .catch(() => setError("Couldn't create the image. Please try again."));
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [net, entryCount, winRate, username, period, series, fileName]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  const canShare = !!file && typeof navigator !== "undefined" && !!navigator.canShare?.({ files: [file] });

  async function share() {
    if (!file) return;
    try {
      await navigator.share({ files: [file], title: "trading.log", text: `My ${period} on trading.log` });
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError("Sharing isn't available here. Save the image instead.");
    }
  }

  function save() {
    if (!url) return;
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.click();
  }

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center p-3 sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label="Share your result">
      <div className="animate-fade-in absolute inset-0 bg-[#151615]/45 backdrop-blur-[2px]" onClick={onClose} />
      <div className="animate-modal-in relative w-full max-w-sm rounded-3xl border border-line bg-surface p-4 shadow-[0_24px_80px_-24px_rgba(0,0,0,0.35)] sm:p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[15px] font-semibold tracking-tight">Share your result</h2>
          <button onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-full text-muted transition hover:bg-surface-2 hover:text-ink" aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <div className="flex aspect-[4/5] w-full items-center justify-center overflow-hidden rounded-2xl bg-[#121412]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {url ? <img src={url} alt={`trading.log result for ${period}`} className="h-full w-full object-cover" /> : <Spinner />}
        </div>
        {error && <p className="mt-3 text-center text-[13px] text-loss">{error}</p>}
        <div className={`mt-4 grid gap-2 ${canShare ? "grid-cols-2" : "grid-cols-1"}`}>
          {canShare && (
            <button onClick={share} className={primaryButton}>
              <Share2 size={16} /> Share
            </button>
          )}
          <button
            onClick={save}
            disabled={!url}
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full border border-line text-[15px] font-medium transition hover:bg-surface-2 disabled:opacity-50"
          >
            <Download size={16} /> Save image
          </button>
        </div>
      </div>
    </div>
  );
}