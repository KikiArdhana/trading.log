"use client";

import { useEffect, useState } from "react";

type Item = { label: string; price: number; change: number | null; decimals: number; prefix?: string };

const formatPrice = (item: Item) =>
  (item.prefix ?? "") +
  new Intl.NumberFormat("id-ID", { minimumFractionDigits: item.decimals, maximumFractionDigits: item.decimals }).format(item.price);

const formatChange = (n: number) => `${n >= 0 ? "▲" : "▼"} ${Math.abs(n).toFixed(2).replace(".", ",")}%`;

export function Ticker() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [updatedAt, setUpdatedAt] = useState("");

  useEffect(() => {
    let alive = true;
    const load = () =>
      fetch("/api/ticker")
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((d: { items: Item[]; updatedAt: string }) => {
          if (!alive) return;
          setItems(d.items);
          setUpdatedAt(new Date(d.updatedAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }));
        })
        .catch(() => alive && setItems((prev) => prev ?? []));
    load();
    const t = setInterval(load, 5 * 60 * 1000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  if (items && items.length === 0) return null;

  const row = items?.map((item) => (
    <span key={item.label} className="flex items-center gap-2 px-4 text-[13px] whitespace-nowrap">
      <span className="text-white/55">{item.label}</span>
      <span className="num font-medium text-white">{formatPrice(item)}</span>
      {item.change !== null && (
        <span className={`num text-[12px] ${item.change >= 0 ? "text-[#7fd3a0]" : "text-[#f19a94]"}`}>{formatChange(item.change)}</span>
      )}
      <span className="ml-2 h-1 w-1 rounded-full bg-white/20" />
    </span>
  ));

  return (
    <div className="ticker relative mt-5 overflow-hidden rounded-xl bg-black/75 py-2.5 ring-1 ring-black/5 backdrop-blur-sm dark:bg-black/35 dark:ring-white/5" aria-label="Market ticker">
      {!items ? (
        <p className="px-4 text-[13px] text-white/50">Memuat data pasar…</p>
      ) : (
        <div className="ticker-track flex w-max" style={{ animationDuration: `${items.length * 5}s` }}>
          {[0, 1].map((copy) => (
            <div key={copy} className="flex shrink-0 items-center" aria-hidden={copy === 1}>
              {row}
              {updatedAt && <span className="px-4 text-[12px] whitespace-nowrap text-white/35">Update {updatedAt}</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}