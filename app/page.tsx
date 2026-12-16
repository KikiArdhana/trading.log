"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { Copyright, LogoMark, Scenery, primaryButton } from "@/components/ui";
import { isConfigured, supabase } from "@/lib/supabase";

export default function WelcomePage() {
  const router = useRouter();
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    if (!isConfigured) return setChecked(true);
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) router.replace("/pin");
      else setChecked(true);
    });
  }, [router]);

  return (
    <main className="relative flex min-h-dvh flex-col overflow-hidden">
      <div aria-hidden className="pointer-events-none absolute top-[18%] left-1/2 h-[46vh] w-[46vh] -translate-x-1/2 rounded-full bg-[var(--glow)] opacity-60 blur-3xl" />
      <Scenery className="h-[34vh]" bottom="9rem" />

      <div className={`relative mx-auto flex w-full max-w-sm flex-1 flex-col px-6 pt-[22vh] pb-10 transition-opacity duration-500 ${checked ? "opacity-100" : "opacity-0"}`}>
        <div className="flex flex-col items-center text-center">
          <LogoMark className="h-11 w-11 text-ink" />
          <h1 className="mt-4 text-[34px] font-medium tracking-tight">trading.log</h1>
          <p className="mt-1 text-[15px] text-muted">Journal. Reflect. Grow.</p>
        </div>

        {!isConfigured && (
          <p className="mt-8 rounded-xl border border-line bg-surface px-4 py-3 text-center text-[13px] text-muted">
            Supabase isn’t configured yet. Add your keys to <code className="text-ink">.env.local</code> (see README, Step 5), then restart the dev server.
          </p>
        )}

        <div className="mt-auto flex flex-col gap-3">
          <Link href="/register" className={primaryButton}>
            Get Started <ArrowRight size={17} />
          </Link>
          <Link href="/login" className="inline-flex h-12 items-center justify-center rounded-full border border-line bg-surface/70 text-[15px] font-medium text-ink backdrop-blur transition hover:bg-surface">
            Sign In
          </Link>
          <Copyright className="mt-2" />
        </div>
      </div>
    </main>
  );
}