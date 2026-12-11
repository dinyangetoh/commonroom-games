"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Monitor } from "lucide-react";
import { READY_GAMES } from "@/games/catalog";
import { getClientId, newSessionId } from "@/lib/analytics-client";
import { useSessionCopy } from "@/lib/day-part";
import { getSocket } from "@/lib/socket-client";
import { ScreenShell } from "@/ui-kit/ScreenShell";
import { CodeEntry } from "@/ui-kit/session/CodeEntry";

/**
 * Open this on the TV or a laptop. Start a night here (it shows a code, link and QR code for the
 * phones; the first phone in hosts), or show a night someone started on their phone.
 */
export default function TvEntryPage() {
  const router = useRouter();
  const copy = useSessionCopy();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startHere = () => {
    setBusy(true);
    setError(null);
    getSocket()
      .timeout(8000)
      .emit(
        "room:create-screen",
        // Three games to begin with; the host changes them from their phone
        { playlist: READY_GAMES.slice(0, 3).map((g) => g.id), sessionId: newSessionId(), clientId: getClientId() },
        (err: Error | null, res?: { ok: boolean; code?: string; error?: string }) => {
          if (err) {
            setBusy(false);
            setError("Couldn't reach the server. Check your connection and try again.");
            return;
          }
          if (res?.ok && res.code) router.push(`/tv/${res.code}`);
          else {
            setBusy(false);
            setError(res?.error ?? "Couldn't start a room. Try again.");
          }
        }
      );
  };

  return (
    <ScreenShell backHref="/" width="medium">
      <h1 className="font-display text-[30px] font-extrabold">Use this screen as the TV</h1>
      <p className="mb-6 text-muted">Everyone plays on their own phone; this screen shows the game.</p>

      <div className="grid gap-6 md:grid-cols-2">
        <section className="sb-card flex flex-col gap-4 p-6">
          <h2 className="font-display text-xl font-bold">{copy.startHereHeading}</h2>
          <p className="text-muted">We&apos;ll show a room code, a link and a QR code. Phones join with any of them; the first one in is the host.</p>
          <button type="button" onClick={startHere} disabled={busy} className="sb-button mt-auto min-h-[66px] bg-a-ws text-[23px] text-on-accent disabled:opacity-60">
            <Monitor className="h-6 w-6" /> {busy ? "Opening…" : "Start a room"}
          </button>
          {error && <p className="font-bold text-a-ws">{error}</p>}
        </section>

        <section className="sb-card flex flex-col gap-4 p-6">
          <h2 className="font-display text-xl font-bold">Started on a phone?</h2>
          <p className="text-muted">Type the room code from the host&apos;s phone.</p>
          <CodeEntry buttonLabel="Show the game here" onSubmit={(code) => router.push(`/tv/${code}`)} autoFocus={false} />
        </section>
      </div>
    </ScreenShell>
  );
}
