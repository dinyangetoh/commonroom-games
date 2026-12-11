"use client";

import { useEffect, useState } from "react";
import { Download, Share, SquarePlus, X } from "lucide-react";
import { canPromptInstall, isIosSafari, isStandalone, promptInstall, subscribeInstall } from "@/lib/pwa";

const DISMISS_KEY = "crg_install_dismissed_v1";

/**
 * "Add to home screen": the browser's own dialog on Android/Chrome/Edge, or the two Share-menu
 * steps on iPhone/iPad. Hidden once installed, when opened from the home screen, or dismissed.
 */
export function InstallApp({ variant = "card" }: { variant?: "card" | "banner" }) {
  const [mode, setMode] = useState<"hidden" | "prompt" | "ios">("hidden");
  const [showSteps, setShowSteps] = useState(false);

  useEffect(() => {
    const decide = () => {
      let dismissed = false;
      try {
        dismissed = localStorage.getItem(DISMISS_KEY) === "1";
      } catch {
        // fine
      }
      if (isStandalone() || dismissed) setMode("hidden");
      else if (canPromptInstall()) setMode("prompt");
      else if (isIosSafari()) setMode("ios");
      else setMode("hidden");
    };
    decide();
    return subscribeInstall(decide);
  }, []);

  if (mode === "hidden") return null;

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // fine
    }
    setMode("hidden");
  };

  const actionButton =
    mode === "prompt" ? (
      <button
        type="button"
        onClick={() => void promptInstall().then((added) => added && setMode("hidden"))}
        className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full border-2 border-line bg-inverse px-5 font-bold text-on-inverse"
      >
        <Download className="h-4 w-4" /> Add to home screen
      </button>
    ) : !showSteps ? (
      <button
        type="button"
        onClick={() => setShowSteps(true)}
        className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full border-2 border-line bg-card px-5 font-bold text-ink"
      >
        <SquarePlus className="h-4 w-4" /> Show me how
      </button>
    ) : null;

  const iosSteps = showSteps && mode === "ios" && (
    <ol className="flex flex-col gap-1.5 rounded-2xl bg-chip px-3 py-2.5 text-sm sm:flex-row sm:flex-wrap sm:items-center sm:gap-4">
      <li className="flex items-center gap-1.5">
        <span className="font-bold">1.</span> Tap <Share className="h-4 w-4" aria-label="Share" /> <b>Share</b> in Safari
      </li>
      <li className="flex items-center gap-1.5">
        <span className="font-bold">2.</span> Choose <SquarePlus className="h-4 w-4" aria-hidden /> <b>Add to Home Screen</b>
      </li>
    </ol>
  );

  if (variant === "banner") {
    return (
      <aside className="mx-auto max-w-5xl px-5 pt-3 md:px-8" aria-label="Install app">
        <div className="sb-card flex flex-col gap-2.5 px-4 py-3" data-testid="install-app">
          <div className="flex flex-wrap items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icons/icon-192.png" alt="" width={40} height={40} className="h-10 w-10 shrink-0 rounded-[10px]" />
            <div className="min-w-0 flex-1">
              <p className="font-display font-bold leading-tight">Keep it on your home screen</p>
              <p className="text-[13px] text-muted">Opens full screen, like an app. Nothing to download from a store.</p>
            </div>
            <div className="flex w-full items-center justify-between gap-2 sm:w-auto sm:justify-end">
              {actionButton}
              <button
                type="button"
                onClick={dismiss}
                aria-label="Not now"
                className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted hover:bg-chip"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>
          {iosSteps}
        </div>
      </aside>
    );
  }

  return (
    <div className="sb-card flex flex-col gap-2 px-4 py-3 text-left" data-testid="install-app">
      <div className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icons/icon-192.png" alt="" width={40} height={40} className="h-10 w-10 shrink-0 rounded-[10px]" />
        <div className="min-w-0 flex-1">
          <p className="font-display font-bold leading-tight">Keep it on your home screen</p>
          <p className="text-[13px] text-muted">Opens full screen, like an app. Nothing to download from a store.</p>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Not now"
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted hover:bg-chip"
        >
          <X className="h-5 w-5" />
        </button>
      </div>
      {actionButton}
      {iosSteps}
    </div>
  );
}
