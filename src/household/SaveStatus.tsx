"use client";

import Link from "next/link";
import { Cloud, CloudOff, Loader2 } from "lucide-react";
import { useSyncStatus } from "./useSyncStatus";

/** One line: is the family saved online? Links to the family page. */
export function SaveStatus({ className = "" }: { className?: string }) {
  const { state, household } = useSyncStatus();
  const text =
    state === "saving" || state === "starting"
      ? "Saving…"
      : state === "signedOut"
        ? "Signed out: enter your family code"
        : state === "offline"
          ? "Offline: saved on this device, and online when it reconnects"
          : state === "error"
            ? "Couldn't save online yet; we'll keep trying"
            : household
              ? "Your family is saved (names stay on your devices)"
              : "Saved on this device";
  const Icon = state === "saving" || state === "starting" ? Loader2 : state === "offline" || state === "error" || state === "signedOut" ? CloudOff : Cloud;
  return (
    <Link href="/family" className={`inline-flex min-h-11 items-center gap-1.5 text-sm font-bold text-muted underline-offset-2 hover:underline ${className}`}>
      <Icon className={`h-4 w-4 shrink-0 ${state === "saving" ? "animate-spin" : ""}`} aria-hidden />
      <span>{text}</span>
    </Link>
  );
}
