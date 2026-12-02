"use client";

import { useCallback, useEffect, useState } from "react";
import type { AnalyticsReport } from "@/analytics/report";
import { getCatalogEntry } from "@/games/catalog";
import { ScreenShell } from "@/ui-kit/ScreenShell";

const KEY_STORE = "crg_admin_key";
const SETUP_NAMES: Record<string, string> = { local: "One device", tv: "TV + phones", phones: "Phones only", remote: "Remote" };

function Tile({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="sb-card flex flex-col gap-1 p-4">
      <span className="text-sm font-bold text-muted">{label}</span>
      <span className="font-display text-3xl font-extrabold tabular-nums">{value}</span>
    </div>
  );
}

/** Private game-night numbers: how far nights get and where families give up. */
export default function AdminPage() {
  const [key, setKey] = useState("");
  const [days, setDays] = useState(30);
  const [data, setData] = useState<{ storage: string; report: AnalyticsReport } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async (k: string, d: number) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/stats?days=${d}`, { headers: { "x-admin-key": k }, cache: "no-store" });
      if (res.status === 401) {
        setError("That key isn't right.");
        setData(null);
        return;
      }
      if (!res.ok) throw new Error(String(res.status));
      setData(await res.json());
      try {
        sessionStorage.setItem(KEY_STORE, k);
      } catch {
        // fine
      }
    } catch {
      setError("Couldn't load the numbers.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let saved = "";
    try {
      saved = sessionStorage.getItem(KEY_STORE) ?? "";
    } catch {
      // fine
    }
    setKey(saved);
    void load(saved, 30);
  }, [load]);

  const r = data?.report;
  const top = r ? Math.max(1, ...r.funnel.map((f) => f.count)) : 1;
  const title = (id: string) => getCatalogEntry(id)?.title ?? id;

  return (
    <ScreenShell width="wide">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[34px] font-extrabold">Game night numbers</h1>
          <p className="text-muted">Anonymous: no names, just how far nights get.{data ? ` Stored in ${data.storage}.` : ""}</p>
        </div>
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void load(key, days);
          }}
        >
          <input
            type="password"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder="Admin key"
            aria-label="Admin key"
            className="h-11 rounded-full border-2 border-line bg-card px-4 text-ink"
          />
          <select
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            aria-label="Period"
            className="h-11 rounded-full border-2 border-line bg-card px-3 font-bold text-ink"
          >
            {[1, 7, 30, 90].map((d) => (
              <option key={d} value={d}>
                Last {d} {d === 1 ? "day" : "days"}
              </option>
            ))}
          </select>
          <button type="submit" className="h-11 rounded-full border-2 border-line bg-inverse px-5 font-bold text-on-inverse">
            {loading ? "Loading…" : "Show"}
          </button>
        </form>
      </div>

      {error && <p className="mb-4 rounded-2xl bg-a-ws/12 px-4 py-3 font-bold text-a-ws">{error}</p>}

      {r && (
        <div className="flex flex-col gap-8">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <Tile label="Game nights" value={r.totals.sessions} />
            <Tile label="Games finished" value={r.totals.gamesFinished} />
            <Tile label="Games per night" value={r.totals.avgGamesPerNight} />
            <Tile label="Households" value={r.totals.households} />
            <Tile label="Came back" value={r.totals.returningHouseholds} />
          </div>

          <section className="grid gap-6 lg:grid-cols-2">
            <div className="sb-card p-5">
              <h2 className="mb-4 font-display text-xl font-bold">How far nights get</h2>
              <ol className="flex flex-col gap-2.5">
                {r.funnel.map((f) => (
                  <li key={f.step} className="flex flex-col gap-1">
                    <span className="flex justify-between text-sm font-bold">
                      <span>{f.step}</span>
                      <span className="tabular-nums">{f.count}</span>
                    </span>
                    <span className="h-3 overflow-hidden rounded-full bg-track">
                      <span className="block h-full rounded-full bg-a-ooo" style={{ width: `${(f.count / top) * 100}%` }} />
                    </span>
                  </li>
                ))}
              </ol>
            </div>
            <div className="sb-card p-5">
              <h2 className="mb-1 font-display text-xl font-bold">Where nights stopped</h2>
              <p className="mb-4 text-sm text-muted">Nights that ended without the host finishing them.</p>
              {r.dropOff.length === 0 ? (
                <p className="text-muted">None yet.</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {r.dropOff.map((d) => (
                    <li key={d.checkpoint} className="flex justify-between gap-3 rounded-xl bg-chip px-3 py-2">
                      <span>{d.checkpoint.replace(/(odd-one-out|spot-the-missing|color-hunt|finish-the-doodle|wordshift)/g, (m) => title(m))}</span>
                      <span className="font-bold tabular-nums">{d.count}</span>
                    </li>
                  ))}
                </ul>
              )}
              <h3 className="mb-2 mt-5 font-display font-bold">By setup</h3>
              <div className="flex flex-wrap gap-2">
                {Object.entries(r.bySetup).map(([s, n]) => (
                  <span key={s} className="rounded-full border-2 border-line bg-card px-3 py-1 text-sm font-bold">
                    {SETUP_NAMES[s] ?? s}: {n}
                  </span>
                ))}
              </div>
            </div>
          </section>

          <section className="sb-card overflow-x-auto p-5">
            <h2 className="mb-3 font-display text-xl font-bold">Games</h2>
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="text-muted">
                <tr>
                  <th className="py-2">Game</th>
                  <th>Started</th>
                  <th>Finished</th>
                  <th>Gave up</th>
                  <th>Completion</th>
                  <th>Avg length</th>
                  <th>Where they gave up</th>
                </tr>
              </thead>
              <tbody>
                {r.games.map((g) => (
                  <tr key={g.gameId} className="border-t border-track">
                    <td className="py-2 font-bold">{title(g.gameId)}</td>
                    <td>{g.started}</td>
                    <td>{g.finished}</td>
                    <td>{g.abandoned}</td>
                    <td>{g.completionRate}%</td>
                    <td>{g.avgMinutes} min</td>
                    <td>{Object.entries(g.stoppedAt).map(([k, v]) => `${k}: ${v}`).join(" · ") || "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="sb-card overflow-x-auto p-5">
            <h2 className="mb-3 font-display text-xl font-bold">Recent nights</h2>
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="text-muted">
                <tr>
                  <th className="py-2">Started</th>
                  <th>Setup</th>
                  <th>Players</th>
                  <th>Games</th>
                  <th>Status</th>
                  <th>Got to</th>
                  <th>Length</th>
                </tr>
              </thead>
              <tbody>
                {r.recent.map((s) => (
                  <tr key={s.sessionId} className="border-t border-track">
                    <td className="py-2">{new Date(s.startedAt).toLocaleString()}</td>
                    <td>{SETUP_NAMES[s.setup] ?? s.setup}</td>
                    <td>{s.players}</td>
                    <td>
                      {s.gamesFinished}/{s.gamesStarted}
                    </td>
                    <td>
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                          s.status === "ended" ? "bg-badge-green text-badge-green-ink" : s.status === "dropped" ? "bg-a-ws/15 text-a-ws" : "bg-chip"
                        }`}
                      >
                        {s.status === "ended" ? "Ended" : s.status === "dropped" ? "Left" : "Playing"}
                      </span>
                    </td>
                    <td>{s.lastCheckpoint.replace(/(odd-one-out|spot-the-missing|color-hunt|finish-the-doodle|wordshift)/g, (m) => title(m))}</td>
                    <td>{s.durationMin} min</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>
      )}
    </ScreenShell>
  );
}
