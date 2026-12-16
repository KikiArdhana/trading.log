import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const isConfigured = Boolean(url && key);

export const supabase = createClient(url || "https://not-configured.supabase.co", key || "not-configured", {
  auth: { persistSession: true, autoRefreshToken: true },
});

export const USERNAME_PATTERN = /^[a-z0-9_]{3,20}$/;

export const normalizeUsername = (value: string) => value.trim().toLowerCase();

// Internal identity only — never shown to the user.
export const usernameToEmail = (username: string) => `${normalizeUsername(username)}@users.tradinglog.invalid`;

const UNLOCK_KEY = "tl-unlocked";

export const unlockFlag = {
  get: () => typeof window !== "undefined" && sessionStorage.getItem(UNLOCK_KEY) === "1",
  set: () => sessionStorage.setItem(UNLOCK_KEY, "1"),
  clear: () => sessionStorage.removeItem(UNLOCK_KEY),
};

export type PinStatus = {
  username: string;
  has_pin: boolean;
  unlocked: boolean;
  locked_until: string | null;
  can_reset: boolean;
};

export async function getPinStatus(): Promise<PinStatus | null> {
  const { data, error } = await supabase.rpc("pin_status");
  if (error || !data) return null;
  return data as PinStatus;
}

export async function signOut() {
  unlockFlag.clear();
  await supabase.rpc("lock_app");
  await supabase.auth.signOut();
}
