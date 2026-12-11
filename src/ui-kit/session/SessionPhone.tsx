"use client";

import { useState } from "react";
import Link from "next/link";
import { BookOpen, ChevronDown, Lock, Play, Unlock, UserPlus } from "lucide-react";
import { AGE_ORDER, getRoomTypeInfo } from "@/engine/types";
import { getCatalogEntry, READY_GAMES, type GameCatalogEntry } from "@/games/catalog";
import { GAME_UI } from "@/games/ui";
import { ROOM_NAME } from "@/lib/brand";
import { useSessionCopy } from "@/lib/day-part";
import { Avatar } from "../Avatar";
import { InstallApp } from "../InstallApp";
import { accentFill } from "../tokens";
import { AwardsList } from "./AwardsList";
import { ChampionsBoard } from "./ChampionsBoard";
import { DeviceGroups } from "./DeviceGroups";
import { GameIntro } from "./GameIntro";
import { HandoffScreen } from "./HandoffScreen";
import { InvitePanel } from "../QrCodeCard";
import { PlaylistEditor } from "./PlaylistEditor";
import { ReactionBar } from "./ReactionBar";
import { TurnResult } from "./TurnResult";
import type { RoomClient } from "./room-client";

/** The phone side of a game session: every phase, for the host and for everyone else. */
export function SessionPhone({ client, onAddPlayer }: { client: RoomClient; onAddPlayer?: () => void }) {
  // In a game the error sits by the input; elsewhere it gets its own banner
  const showError = client.error && client.snapshot.phase !== "PLAYING";
  return (
    <>
      {showError && (
        <p role="alert" className="mb-4 flex items-center justify-between gap-3 rounded-2xl border-2 border-line bg-a-ws/12 px-4 py-2.5 font-bold text-a-ws">
          {client.error}
          <button type="button" onClick={client.clearError} className="min-h-11 text-sm underline">
            OK
          </button>
        </p>
      )}
      <Phase client={client} onAddPlayer={onAddPlayer} />
    </>
  );
}

function Phase({ client, onAddPlayer }: { client: RoomClient; onAddPlayer?: () => void }) {
  const { snapshot } = client;
  switch (snapshot.phase) {
    case "LOBBY":
      return <Lobby client={client} onAddPlayer={onAddPlayer} />;
    case "GAME_INTRO":
      return <Intro client={client} />;
    case "PLAYING":
      return <Playing client={client} />;
    case "GAME_OVER":
      return <GameOver client={client} />;
    case "BETWEEN_GAMES":
      return <Between client={client} onAddPlayer={onAddPlayer} />;
    case "SESSION_END":
      return <SessionEnd client={client} />;
  }
}

/** Whose turn comes after the pause (turn-based games report it through the game view). */
function nextPlayer(client: RoomClient) {
  const game = client.snapshot.game as { players?: Array<{ id: string }>; turnIndex?: number } | null;
  const id = game?.players && typeof game.turnIndex === "number" ? game.players[game.turnIndex]?.id : undefined;
  return client.snapshot.players.find((p) => p.id === id);
}

function upNext(client: RoomClient): GameCatalogEntry | undefined {
  const { session, gameId } = client.snapshot;
  return getCatalogEntry(session.playlist[session.nextIndex] ?? gameId);
}

function GameCard({ game, note }: { game: GameCatalogEntry; note?: string }) {
  return (
    <div className="sb-card flex items-center gap-3 p-3">
      <span className={`sb-tile flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-3xl ${accentFill[game.accent]}`}>
        {game.icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-bold uppercase tracking-wider text-muted">Up next</span>
        <span className="block font-display text-xl font-bold">{game.title}</span>
        <span className="block text-sm text-muted">{note ?? `~${game.minutes} min · ${game.ageLabel}`}</span>
      </span>
      <a
        href={`/games/${game.id}`}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full border-2 border-line/30 bg-card px-3 text-xs font-bold text-ink hover:border-line"
      >
        <BookOpen className="h-3.5 w-3.5" /> Rules
      </a>
    </div>
  );
}

function HostSettings({ client }: { client: RoomClient }) {
  const [open, setOpen] = useState(false);
  const { snapshot, controls } = client;
  const ui = GAME_UI[snapshot.gameId];
  if (!ui?.Settings) return null;
  const Settings = ui.Settings;
  return (
    <div className="sb-card p-3">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex min-h-11 w-full items-center justify-between gap-2 text-left"
      >
        <span>
          <span className="block font-display text-lg font-bold">{getCatalogEntry(snapshot.gameId)?.title} rules</span>
          <span className="block text-sm text-muted">{ui.describeConfig(snapshot.config)}</span>
        </span>
        <ChevronDown className={`h-5 w-5 transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="mt-3">
          <Settings config={snapshot.config} local={client.local} onChange={(overrides, preset) => controls.updateConfig(overrides, preset)} />
        </div>
      )}
    </div>
  );
}

/** Host only: whether people can still join once the games have started. */
function LateJoiners({ client }: { client: RoomClient }) {
  const { snapshot, controls } = client;
  const started = snapshot.phase !== "LOBBY";
  const status = snapshot.locked
    ? "The room is locked: nobody new can join."
    : snapshot.lateJoiners
      ? started
        ? "Late arrivals can join between games. Anyone who arrives mid-game is let in when it ends."
        : "Late arrivals can join between games, after the first game starts."
      : started
        ? "The games have started, so the room is closed to new players."
        : "The room closes to new players when the first game starts.";
  return (
    <div className="sb-card flex flex-col gap-2 p-4" data-testid="late-joiners">
      <div className="flex items-center justify-between gap-3">
        <span id="late-joiners-label" className="font-display text-lg font-bold leading-tight">
          Let people join late
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={snapshot.lateJoiners}
          aria-labelledby="late-joiners-label"
          onClick={() => controls.lateJoiners(!snapshot.lateJoiners)}
          className={`relative h-9 w-16 shrink-0 rounded-full border-2 border-line transition ${snapshot.lateJoiners ? "bg-a-ooo" : "bg-track"}`}
        >
          <span className={`absolute top-0.5 h-7 w-7 rounded-full border-2 border-line bg-card transition-all ${snapshot.lateJoiners ? "left-[30px]" : "left-0.5"}`} />
        </button>
      </div>
      <p className="text-sm text-muted" data-testid="join-status">
        {status}
      </p>
    </div>
  );
}

function Lobby({ client, onAddPlayer }: { client: RoomClient; onAddPlayer?: () => void }) {
  const { snapshot, controls, isHost, local } = client;
  const copy = useSessionCopy();
  const roomInfo = getRoomTypeInfo(snapshot.roomType);
  const host = snapshot.players.find((p) => p.isHost);
  const mine = snapshot.players.filter((p) => client.myPlayerIds.includes(p.id));
  const next = upNext(client);

  if (!isHost) {
    return (
      <section className="mx-auto flex max-w-md flex-col items-center gap-5 py-4 text-center">
        <div className="flex">
          {mine.map((p, i) => (
            <Avatar key={p.id} avatar={p.avatar} colorKey={p.id} size={120} className={i > 0 ? "-ml-6" : ""} />
          ))}
        </div>
        <h1 className="font-display text-[34px] font-extrabold leading-tight">
          You&apos;re in, {mine.map((p) => p.name).join(" & ")}!
        </h1>
        <p className="text-lg text-muted">
          {snapshot.setupType === "tv" ? "Look at the TV. " : ""}
          {host ? `${host.name} will start the game soon.` : "The game will start soon."}
        </p>
        {next && <GameCard game={next} />}
        {onAddPlayer && (
          <button type="button" onClick={onAddPlayer} className="inline-flex min-h-11 items-center gap-2 font-bold underline">
            <UserPlus className="h-5 w-5" /> Add another player on this phone
          </button>
        )}
        <ReactionBar onReact={controls.react} />
      </section>
    );
  }

  return (
    <section className="grid gap-6 lg:grid-cols-2 lg:gap-10">
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-bold uppercase tracking-wider text-muted">{local ? "Ready to play" : "You're hosting"}</p>
            {roomInfo && (
              <span className="inline-flex items-center gap-1 rounded-full border border-line/30 bg-card px-2.5 py-0.5 text-xs font-bold text-ink">
                <span aria-hidden>{roomInfo.icon}</span> {roomInfo.label}
              </span>
            )}
          </div>
          {!local && (
            <button
              type="button"
              onClick={() => controls.lock(!snapshot.locked)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border-2 border-line bg-card px-4 font-bold"
            >
              {snapshot.locked ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
              {snapshot.locked ? "Locked" : "Lock room"}
            </button>
          )}
        </div>

        {!local && <InvitePanel code={snapshot.code} />}
        {!local && <LateJoiners client={client} />}

        <Players client={client} onAddPlayer={onAddPlayer} />
      </div>

      <div className="flex flex-col gap-4 lg:sticky lg:top-6 lg:self-start">
        {next && <GameCard game={next} note={`${snapshot.session.playlist.length} ${snapshot.session.playlist.length === 1 ? "game" : "games"} ${copy.when}`} />}
        <details className="sb-card p-3">
          <summary className="min-h-11 cursor-pointer content-center font-display text-lg font-bold">{copy.changeGames}</summary>
          <div className="mt-3">
            <PlaylistEditor playlist={snapshot.session.playlist} fromIndex={snapshot.session.nextIndex} onChange={controls.setPlaylist} />
          </div>
        </details>
        <WhoAnswers client={client} />
        <HostSettings client={client} />
        <button type="button" onClick={() => controls.start()} className="sb-button min-h-[66px] w-full bg-a-ws text-[23px] text-on-accent">
          <Play className="h-6 w-6 fill-current" /> Start {next?.title ?? "the game"}
        </button>
      </div>
    </section>
  );
}

/** Everyone in the room, by screen, with Remove for the host. */
function Players({ client, onAddPlayer }: { client: RoomClient; onAddPlayer?: () => void }) {
  const { snapshot, controls, isHost, myDeviceId, local } = client;
  return (
    <div className="flex flex-col gap-3">
      <p className="font-bold text-muted">
        {snapshot.players.length} {snapshot.players.length === 1 ? "player" : "players"}
        {!local && ` · ${snapshot.devices.length} ${snapshot.devices.length === 1 ? "screen" : "screens"}`}
      </p>
      <DeviceGroups
        devices={snapshot.devices}
        players={snapshot.players}
        myDeviceId={myDeviceId}
        local={local}
        onKick={isHost ? controls.kick : undefined}
      />
      {onAddPlayer && (
        <button type="button" onClick={onAddPlayer} className="inline-flex min-h-11 items-center gap-2 self-start font-bold underline">
          <UserPlus className="h-5 w-5" /> Add a player on this {local ? "device" : "phone"}
        </button>
      )}
    </div>
  );
}

function Intro({ client }: { client: RoomClient }) {
  const { snapshot, isHost, controls, local } = client;
  const game = getCatalogEntry(snapshot.gameId);
  if (!game) return null;
  const youngest = snapshot.players.some((p) => p.ageGroup === "little" || p.ageGroup === "junior");
  return (
    <GameIntro
      game={game}
      endsAt={snapshot.introEndsAt}
      onSkip={isHost ? controls.skipIntro : undefined}
      speak={local && youngest}
      gameNumber={`Game ${snapshot.session.games.length + 1}`}
      firstPlayer={local && snapshot.players.length > 1 ? snapshot.players.find((p) => p.role === "player")?.name : undefined}
    />
  );
}

function Playing({ client }: { client: RoomClient }) {
  const { snapshot, controls, isHost, local } = client;
  const ui = GAME_UI[snapshot.gameId];
  const handoffPlayer = snapshot.handoffTo ? snapshot.players.find((p) => p.id === snapshot.handoffTo) : undefined;

  if (local && handoffPlayer) {
    const game = getCatalogEntry(snapshot.gameId);
    return (
      <HandoffScreen
        player={handoffPlayer}
        helpers={snapshot.players.filter((p) => p.role === "helper")}
        context={`${game?.title ?? "Game"} · ${snapshot.session.games.length + 1}`}
        onReady={controls.ready}
        speak={handoffPlayer.ageGroup === "little" || handoffPlayer.ageGroup === "junior"}
        lastTurn={snapshot.lastTurn}
        lastPlayer={snapshot.players.find((p) => p.id === snapshot.lastTurn?.playerId)}
      />
    );
  }

  const pause = snapshot.interludeUntil && snapshot.lastTurn;
  return (
    <>
      {pause && snapshot.lastTurn && (
        // The short pause after a go: everyone sees how it went before the next turn
        <div className="fixed inset-0 z-40 flex items-start justify-center bg-black/35 px-4 pt-24">
          <div className="w-[min(92vw,26rem)]">
          <TurnResult
            summary={snapshot.lastTurn}
            player={snapshot.players.find((p) => p.id === snapshot.lastTurn!.playerId)}
            next={nextPlayer(client)}
          />
          </div>
        </div>
      )}
      {ui ? <ui.Controller client={client} /> : <p>This game can&apos;t be shown on this screen yet.</p>}
      {isHost && (
        <div className="mt-6 flex justify-center">
          <button type="button" onClick={controls.abandon} className="min-h-11 text-sm font-bold text-muted underline">
            Stop this game (no points)
          </button>
        </div>
      )}
    </>
  );
}

function MyPoints({ client }: { client: RoomClient }) {
  const { snapshot } = client;
  const copy = useSessionCopy();
  const last = snapshot.session.games.at(-1);
  const mine = snapshot.players.filter((p) => client.myPlayerIds.includes(p.id));
  if (!last || mine.length === 0) return null;
  return (
    <div className="flex flex-wrap justify-center gap-2">
      {mine.map((p) => {
        const pts = last.points[p.id];
        return (
          <span key={p.id} className="inline-flex items-center gap-2 rounded-full border-2 border-line bg-card px-3 py-1.5 font-bold">
            <Avatar avatar={p.avatar} colorKey={p.id} size={28} />
            {p.name}: {pts === undefined ? "helped (no points)" : `+${pts} ${copy.when}`}
          </span>
        );
      })}
    </div>
  );
}

function GameOver({ client }: { client: RoomClient }) {
  const { snapshot, isHost, controls } = client;
  const copy = useSessionCopy();
  const ui = GAME_UI[snapshot.gameId];
  return (
    <section className="grid gap-6 animate-pop lg:grid-cols-[3fr_2fr] lg:gap-10">
      <div>{ui && <ui.GameOverSummary snapshot={snapshot} variant="phone" />}</div>
      <div className="flex flex-col gap-5 lg:sticky lg:top-6 lg:self-start">
        <MyPoints client={client} />
        {snapshot.awards.length > 0 && (
          <div className="flex flex-col gap-2.5">
            <h2 className="font-display text-xl font-bold">Everyone&apos;s awards</h2>
            <AwardsList awards={snapshot.awards} />
          </div>
        )}
        {isHost ? (
          <button type="button" onClick={controls.champions} className="sb-button min-h-[66px] w-full bg-a-ws text-[22px] text-on-accent">
            See {copy.champions}
          </button>
        ) : (
          <p className="text-center font-bold text-muted">Waiting for the host…</p>
        )}
      </div>
    </section>
  );
}

function WhoAnswers({ client }: { client: RoomClient }) {
  const { snapshot, controls } = client;
  const shared = snapshot.devices.filter((d) => d.playerIds.length > 1);
  // Only everyone-at-once games limit a phone to one answerer
  const matters = READY_GAMES.some((g) => g.pattern !== "turns");
  if (!matters || shared.length === 0 || client.local) return null;
  const byId = new Map(snapshot.players.map((p) => [p.id, p]));
  return (
    <div className="sb-card flex flex-col gap-3 p-3">
      <div>
        <h3 className="font-display text-lg font-bold">Who&apos;s helping?</h3>
        <p className="text-sm text-muted">
          In everyone-at-once games one player per phone answers; the others help.
        </p>
      </div>
      {shared.map((device) => {
        const onDevice = device.playerIds.map((id) => byId.get(id)).filter((p) => !!p);
        const youngest = [...onDevice].sort((a, b) => AGE_ORDER[a!.ageGroup] - AGE_ORDER[b!.ageGroup])[0];
        const chosen = snapshot.session.answerers[device.id] ?? youngest?.id;
        return (
          <div key={device.id} className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-bold text-muted">Answers:</span>
            {device.playerIds.map((id) => {
              const p = byId.get(id);
              if (!p) return null;
              const active = chosen === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => controls.setAnswerer(device.id, id)}
                  className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border-2 border-line px-3 font-bold ${
                    active ? "bg-inverse text-on-inverse" : "bg-card"
                  }`}
                >
                  <Avatar avatar={p.avatar} colorKey={p.id} size={26} /> {p.name}
                </button>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

function Between({ client, onAddPlayer }: { client: RoomClient; onAddPlayer?: () => void }) {
  const { snapshot, isHost, controls } = client;
  const copy = useSessionCopy();
  const [picking, setPicking] = useState(false);
  const last = snapshot.session.games.at(-1);
  const lastGame = last ? getCatalogEntry(last.gameId) : undefined;
  const next = snapshot.session.playlist[snapshot.session.nextIndex];
  const nextGame = next ? getCatalogEntry(next) : undefined;
  const played = snapshot.session.games.length;
  const leader = [...snapshot.players].sort(
    (a, b) => (snapshot.session.points[b.id] ?? 0) - (snapshot.session.points[a.id] ?? 0)
  )[0];

  return (
    <section className="grid gap-6 lg:grid-cols-2 lg:gap-10">
      <div className="flex flex-col gap-4">
        <div>
          <h1 className="font-display text-[30px] font-extrabold">Game {played} done!</h1>
          {leader && snapshot.session.points[leader.id] !== undefined && (
            <p className="text-muted">
              {leader.name} leads with {snapshot.session.points[leader.id]}.
              {snapshot.setupType === "tv" ? ` The TV is showing ${copy.champions}.` : ""}
            </p>
          )}
        </div>

        <ChampionsBoard
          points={snapshot.session.points}
          players={snapshot.players}
          lastGame={last?.points}
          highlightIds={client.myPlayerIds}
        />
        {isHost && (
          <details className="sb-card p-3">
            <summary className="min-h-11 cursor-pointer content-center font-display text-lg font-bold">Who&apos;s playing</summary>
            <div className="mt-3">
              <Players client={client} onAddPlayer={onAddPlayer} />
            </div>
          </details>
        )}
      </div>

      <div className="flex flex-col gap-4 lg:sticky lg:top-6 lg:self-start">
        {isHost ? (
          <>
            {nextGame ? (
              <>
                <GameCard game={nextGame} />
                <button type="button" onClick={() => controls.start()} className="sb-button min-h-[66px] w-full bg-a-ws text-[23px] text-on-accent">
                  <Play className="h-6 w-6 fill-current" /> Next game
                </button>
              </>
            ) : (
              <p className="rounded-2xl border-2 border-dashed border-dash bg-card p-3 text-center font-bold">
                That was the last game in the playlist.
              </p>
            )}
            {!client.local && <LateJoiners client={client} />}
            {!client.local && snapshot.joinOpen && <InvitePanel code={snapshot.code} />}
            <div className="grid grid-cols-1 gap-2.5">
              <button
                type="button"
                onClick={() => setPicking((v) => !v)}
                aria-expanded={picking}
                className="sb-button min-h-[56px] bg-card text-lg text-ink"
              >
                Pick a different game
              </button>
              {picking && (
                <div className="grid grid-cols-1 gap-2">
                  {READY_GAMES.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => controls.start(g.id)}
                      className={`sb-tile flex min-h-[56px] items-center gap-3 rounded-2xl px-4 font-display text-lg font-bold ${accentFill[g.accent]}`}
                    >
                      <span aria-hidden>{g.icon}</span> {g.title}
                    </button>
                  ))}
                </div>
              )}
              {lastGame && (
                <button type="button" onClick={() => controls.start(lastGame.id)} className="sb-button min-h-[56px] bg-card text-lg text-ink">
                  Play {lastGame.title} again
                </button>
              )}
            </div>
            <WhoAnswers client={client} />
            <HostSettings client={client} />
            <button type="button" onClick={controls.endSession} className="min-h-11 font-bold text-a-ws underline">
              {copy.endCta}
            </button>
          </>
        ) : (
          <>
            {nextGame && <GameCard game={nextGame} />}
            {onAddPlayer && (
              <button type="button" onClick={onAddPlayer} className="inline-flex min-h-11 items-center gap-2 self-center font-bold underline">
                <UserPlus className="h-5 w-5" /> Add another player on this phone
              </button>
            )}
            <ReactionBar onReact={controls.react} />
          </>
        )}
      </div>
    </section>
  );
}

function SessionEnd({ client }: { client: RoomClient }) {
  const { snapshot, isHost, controls } = client;
  const copy = useSessionCopy();
  const games = snapshot.session.games.length;
  return (
    <section className="mx-auto flex max-w-2xl flex-col gap-5 text-center animate-pop">
      <div>
        <p className="font-bold uppercase tracking-wider text-muted">
          {copy.overLabel} · {games} {games === 1 ? "game" : "games"}
        </p>
        <h1 className="font-display text-[34px] font-extrabold">{copy.champions}</h1>
      </div>
      <div className="text-left">
        <ChampionsBoard points={snapshot.session.points} players={snapshot.players} highlightIds={client.myPlayerIds} />
      </div>
      <p className="text-muted">Thanks for playing together!</p>
      <InstallApp />
      {isHost ? (
        <div className="flex flex-col gap-2.5">
          <button type="button" onClick={controls.newSession} className="sb-button min-h-[66px] bg-a-ws text-[22px] text-on-accent">
            {copy.playAnother}
          </button>
          <Link href="/" className="sb-button min-h-[56px] bg-card text-lg text-ink">
            Back home
          </Link>
        </div>
      ) : (
        <Link href="/" className="sb-button min-h-[56px] bg-card text-lg text-ink">
          Back home
        </Link>
      )}
    </section>
  );
}
