"use client";

import { useCallback, useEffect, useState } from "react";
import type { AnalyticsReport, TimelineEntry } from "@/analytics/report";
import { getRoomTypeInfo } from "@/engine/types";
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

function Breakdown({ title, counts }: { title: string; counts: Record<string, number> }) {
  const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((n, [, v]) => n + v, 0) || 1;
  return (
    <div>
      <h3 className="mb-2 font-display font-bold">{title}</h3>
      {entries.length === 0 ? (
        <p className="text-sm text-muted">None yet.</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {entries.map(([k, v]) => (
            <li key={k} className="flex flex-col gap-0.5 text-sm">
              <span className="flex justify-between font-bold">
                <span className="capitalize">{k}</span>
                <span className="tabular-nums">
                  {v} · {Math.round((v / total) * 100)}%
                </span>
              </span>
              <span className="h-2 overflow-hidden rounded-full bg-track">
                <span className="block h-full rounded-full bg-a-spot" style={{ width: `${(v / total) * 100}%` }} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

type TimelineTarget = { by: "sessionId" | "visitId" | "clientId"; id: string; label: string };

const clock = (t: number) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;

/** One night, visit or device, event by event. */
function Timeline({ target, adminKey, onClose, onOpen }: { target: TimelineTarget; adminKey: string; onClose: () => void; onOpen: (t: TimelineTarget) => void }) {
  const [entries, setEntries] = useState<TimelineEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setEntries(null);
    setFailed(false);
    fetch(`/api/admin/timeline?${target.by}=${encodeURIComponent(target.id)}`, { headers: { "x-admin-key": adminKey }, cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d: { timeline: TimelineEntry[] }) => setEntries(d.timeline))
      .catch(() => setFailed(true));
  }, [target, adminKey]);

  return (
    <section className="sb-card p-5" aria-label="Timeline">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-display text-xl font-bold">Timeline: {target.label}</h2>
          <p className="break-all font-mono text-xs text-muted">{target.id}</p>
        </div>
        <button type="button" onClick={onClose} className="h-10 rounded-full border-2 border-line bg-card px-4 font-bold">
          Close
        </button>
      </div>
      {failed ? (
        <p className="text-a-ws">Couldn&apos;t load this timeline.</p>
      ) : !entries ? (
        <p className="text-muted">Loading…</p>
      ) : entries.length === 0 ? (
        <p className="text-muted">No events.</p>
      ) : (
        <ol className="flex flex-col">
          {entries.map((e, i) => (
            <li key={`${e.at}-${i}`} className="grid grid-cols-[64px_1fr] gap-3 border-t border-track py-2 text-sm first:border-t-0 sm:grid-cols-[150px_64px_1fr]">
              <span className="hidden text-muted sm:block">{new Date(e.at).toLocaleString()}</span>
              <span className="font-mono tabular-nums text-muted">+{clock(e.t)}</span>
              <span>
                {e.text}
                <span className="ml-2 rounded-full bg-chip px-2 py-0.5 text-[11px] font-bold text-muted">{e.source === "server" ? "room" : "device"}</span>
              </span>
            </li>
          ))}
        </ol>
      )}
      {target.by !== "clientId" && entries && entries.length > 0 && (
        <p className="mt-3 text-sm text-muted">
          Total: {clock(entries[entries.length - 1].t)} (min:sec).{" "}
          {target.by === "visitId" && (
            <button type="button" className="font-bold text-ink underline" onClick={() => onOpen({ by: "visitId", id: target.id, label: target.label })}>
              Refresh
            </button>
          )}
        </p>
      )}
    </section>
  );
}

/** Private game-night numbers: how far nights get and where families give up. */
export default function AdminPage() {
  const [key, setKey] = useState("");
  const [days, setDays] = useState(30);
  const [data, setData] = useState<{ storage: string; truncated?: boolean; report: AnalyticsReport } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [timeline, setTimeline] = useState<TimelineTarget | null>(null);
  const openTimeline = (t: TimelineTarget) => {
    setTimeline(t);
    requestAnimationFrame(() => document.getElementById("timeline")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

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
          <h1 className="font-display text-[34px] font-extrabold">Session numbers</h1>
          <p className="text-muted">
            Anonymous: no names. Visits, devices and how far sessions get.{data ? ` Stored in ${data.storage}.` : ""}
            {data?.truncated ? " Showing the latest 50,000 events in this period." : ""}
          </p>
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
          {timeline && (
            <div id="timeline">
              <Timeline target={timeline} adminKey={key} onClose={() => setTimeline(null)} onOpen={openTimeline} />
            </div>
          )}

          <div className="flex flex-col gap-3">
            <h2 className="font-display text-xl font-bold">Using the app</h2>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
              <Tile label="Visits" value={r.totals.visits} />
              <Tile label="Devices" value={r.totals.devices} />
              <Tile label="Devices back another day" value={r.totals.returningDevices} />
              <Tile label="Avg visit" value={`${r.totals.avgVisitMin} min`} />
              <Tile label="Total time" value={`${r.totals.totalHours} h`} />
              <Tile label="Added to home screen" value={r.totals.installs} />
              <Tile label="Visits from home screen" value={r.totals.openedFromHomeScreen} />
            </div>
            <h2 className="mt-3 font-display text-xl font-bold">Game nights</h2>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
              <Tile label="Game nights" value={r.totals.sessions} />
              <Tile label="Games finished" value={r.totals.gamesFinished} />
              <Tile label="Games per night" value={r.totals.avgGamesPerNight} />
              <Tile label="Players per night" value={r.totals.avgPlayersPerNight} />
              <Tile label="Households" value={r.totals.households} />
              <Tile label="Came back" value={r.totals.returningHouseholds} />
            </div>
          </div>

          <section className="sb-card p-5">
            <h2 className="mb-1 font-display text-xl font-bold">By day</h2>
            <p className="mb-4 text-sm text-muted">Minutes in the app (bar), with visits, nights and games finished.</p>
            {r.daily.length === 0 ? (
              <p className="text-muted">None yet.</p>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {r.daily.slice(-31).map((d) => {
                  const most = Math.max(1, ...r.daily.map((x) => x.minutes));
                  return (
                    <li key={d.day} className="grid grid-cols-[88px_1fr] items-center gap-3 text-sm sm:grid-cols-[88px_1fr_260px]">
                      <span className="font-bold tabular-nums">{d.day.slice(5)}</span>
                      <span className="h-3 overflow-hidden rounded-full bg-track">
                        <span className="block h-full rounded-full bg-a-ooo" style={{ width: `${(d.minutes / most) * 100}%` }} />
                      </span>
                      <span className="col-span-2 tabular-nums text-muted sm:col-span-1">
                        {d.minutes} min · {d.visits} visits · {d.nights} nights · {d.gamesFinished} games
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="sb-card grid gap-6 p-5 md:grid-cols-3">
            <Breakdown title="Device" counts={r.devices.type} />
            <Breakdown title="System" counts={r.devices.os} />
            <Breakdown title="Browser" counts={r.devices.browser} />
          </section>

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
              {Object.keys(r.byRoomType).length > 0 && (
                <>
                  <h3 className="mb-2 mt-5 font-display font-bold">By room</h3>
                  <div className="flex flex-wrap gap-2">
                    {Object.entries(r.byRoomType)
                      .sort((a, b) => b[1] - a[1])
                      .map(([id, n]) => {
                        const info = getRoomTypeInfo(id);
                        return (
                          <span key={id} className="rounded-full border-2 border-line bg-card px-3 py-1 text-sm font-bold">
                            {info ? `${info.icon} ${info.label}` : id}: {n}
                          </span>
                        );
                      })}
                  </div>
                </>
              )}
              {Object.keys(r.bySetting).length > 0 && (
                <p className="mt-2 text-xs font-bold text-muted">
                  Setting:{" "}
                  {Object.entries(r.bySetting)
                    .sort((a, b) => b[1] - a[1])
                    .map(([k, v]) => `${k}: ${v}`)
                    .join(" · ")}
                </p>
              )}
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
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="text-muted">
                <tr>
                  <th className="py-2">Started</th>
                  <th>Setup</th>
                  <th>Players</th>
                  <th>Screens</th>
                  <th>Games</th>
                  <th>Status</th>
                  <th>Got to</th>
                  <th>Length</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {r.recent.map((s) => (
                  <tr key={s.sessionId} className="border-t border-track">
                    <td className="py-2">{new Date(s.startedAt).toLocaleString()}</td>
                    <td>{SETUP_NAMES[s.setup] ?? s.setup}</td>
                    <td>{s.players}</td>
                    <td>{s.devices}</td>
                    <td title={s.games.join(", ")}>
                      {s.gamesFinished}/{s.gamesStarted}
                      {s.games.length > 0 && <span className="block text-xs text-muted">{s.games.join(", ")}</span>}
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
                    <td>
                      <button
                        type="button"
                        className="font-bold underline"
                        onClick={() => openTimeline({ by: "sessionId", id: s.sessionId, label: `night of ${new Date(s.startedAt).toLocaleString()}` })}
                      >
                        Timeline
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="sb-card overflow-x-auto p-5">
            <h2 className="mb-1 font-display text-xl font-bold">Recent visits</h2>
            <p className="mb-3 text-sm text-muted">A visit ends after 2 minutes with no activity (game screens count as active).</p>
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="text-muted">
                <tr>
                  <th className="py-2">Started</th>
                  <th>Device</th>
                  <th>Home screen</th>
                  <th>Length</th>
                  <th>Pages</th>
                  <th>Nights</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {r.recentVisits.map((v) => (
                  <tr key={v.visitId} className="border-t border-track">
                    <td className="py-2">{new Date(v.startedAt).toLocaleString()}</td>
                    <td>{v.device}</td>
                    <td>{v.installed ? "Yes" : "-"}</td>
                    <td>{v.durationMin} min</td>
                    <td>{v.pages}</td>
                    <td>{v.nights}</td>
                    <td className="whitespace-nowrap">
                      <button
                        type="button"
                        className="font-bold underline"
                        onClick={() => openTimeline({ by: "visitId", id: v.visitId, label: `visit of ${new Date(v.startedAt).toLocaleString()}` })}
                      >
                        Timeline
                      </button>
                      {v.clientId && (
                        <button
                          type="button"
                          className="ml-3 font-bold underline"
                          onClick={() => openTimeline({ by: "clientId", id: v.clientId, label: `everything from this ${v.device.split(" · ")[0] || "device"}` })}
                        >
                          Device
                        </button>
                      )}
                    </td>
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
