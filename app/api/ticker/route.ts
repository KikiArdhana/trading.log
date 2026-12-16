export const revalidate = 300;

type Instrument = { symbol: string; label: string; decimals: number; prefix?: string };

export type TickerItem = { label: string; price: number; change: number | null; decimals: number; prefix?: string };

const INSTRUMENTS: Instrument[] = [
  { symbol: "USDIDR=X", label: "USD/IDR", decimals: 0 },
  { symbol: "EURIDR=X", label: "EUR/IDR", decimals: 0 },
  { symbol: "SGDIDR=X", label: "SGD/IDR", decimals: 0 },
  { symbol: "^JKSE", label: "IHSG", decimals: 2 },
  { symbol: "^JKLQ45", label: "LQ45", decimals: 2 },
  { symbol: "^GSPC", label: "S&P 500", decimals: 2 },
  { symbol: "^IXIC", label: "Nasdaq", decimals: 2 },
  { symbol: "^DJI", label: "Dow Jones", decimals: 2 },
  { symbol: "^N225", label: "Nikkei 225", decimals: 2 },
  { symbol: "^HSI", label: "Hang Seng", decimals: 2 },
  { symbol: "GC=F", label: "Gold", decimals: 2, prefix: "$" },
  { symbol: "CL=F", label: "Oil WTI", decimals: 2, prefix: "$" },
  { symbol: "BTC-USD", label: "Bitcoin", decimals: 0, prefix: "$" },
];

const HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
  Accept: "application/json",
};

async function fetchQuote(inst: Instrument): Promise<TickerItem> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(inst.symbol)}?range=1d&interval=1d`;
  const res = await fetch(url, { headers: HEADERS, next: { revalidate }, signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(`${inst.symbol}: ${res.status}`);
  const meta = (await res.json())?.chart?.result?.[0]?.meta;
  const price = meta?.regularMarketPrice;
  const prev = meta?.previousClose ?? meta?.chartPreviousClose;
  if (typeof price !== "number" || !Number.isFinite(price)) throw new Error(`${inst.symbol}: no price`);
  const change = typeof prev === "number" && prev > 0 ? ((price - prev) / prev) * 100 : null;
  return { label: inst.label, price, change, decimals: inst.decimals, prefix: inst.prefix };
}

async function fallbackRates(): Promise<TickerItem[]> {
  const res = await fetch("https://open.er-api.com/v6/latest/USD", { next: { revalidate: 3600 }, signal: AbortSignal.timeout(6000) });
  if (!res.ok) return [];
  const rates = (await res.json())?.rates;
  if (!rates?.IDR) return [];
  const idr = rates.IDR as number;
  return [
    { label: "USD/IDR", price: idr, change: null, decimals: 0 },
    rates.EUR && { label: "EUR/IDR", price: idr / rates.EUR, change: null, decimals: 0 },
    rates.SGD && { label: "SGD/IDR", price: idr / rates.SGD, change: null, decimals: 0 },
  ].filter(Boolean) as TickerItem[];
}

export async function GET() {
  const results = await Promise.allSettled(INSTRUMENTS.map(fetchQuote));
  let items = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));

  if (!items.some((i) => i.label === "USD/IDR")) {
    const rates = await fallbackRates().catch(() => []);
    items = [...rates, ...items.filter((i) => !i.label.endsWith("/IDR"))];
  }

  return Response.json(
    { items, updatedAt: new Date().toISOString() },
    { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" } }
  );
}