"use client";

import { useEffect, useState } from "react";
import { getCatalogEntry } from "@/games/catalog";
import { GAME_UI } from "@/games/ui";
import { JoinQr } from "../QrCodeCard";
import { accentFill } from "../tokens";
import { Logo } from "../Logo";
import { AwardsList } from "./AwardsList";
import { ChampionsBoard } from "./ChampionsBoard";
import { DeviceGroups } from "./DeviceGroups";
import { GameIntro } from "./GameIntro";
import { RoomCodeTiles } from "./RoomCodeTiles";
import { TurnResult } from "./TurnResult";
import { getRoomTypeInfo, type RoomSnapshot } from "@/engine/types";
import { useSessionCopy } from "@/lib/day-part";

/** The big screen for a whole game session. Always the night theme; readable from 3 m. */
export function SessionTv({ snapshot, banner }: { snapshot: RoomSnapshot; banner: string | null }) {
  switch (snapshot.phase) {
    case "LOBBY":
      return <TvLobby snapshot={snapshot} />;
    case "GAME_INTRO": {
      const game = getCatalogEntry(snapshot.gameId);
      return game ? (
        <GameIntro
          game={game}
          endsAt={snapshot.introEndsAt}
          variant="tv"
          speak
          gameNumber={`Game ${snapshot.session.games.length + 1}`}
        />
      ) : null;
    }
    case "PLAYING": {
      const ui = GAME_UI[snapshot.gameId];
      const last = snapshot.lastTurn;
      return (
        <>
          {snapshot.interludeUntil && last && (
            <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40">
              <div className="w-[min(80vw,900px)]">
                <TurnResult
                  summary={last}
                  player={snapshot.players.find((p) => p.id === last.playerId)}
                  next={nextOnTurn(snapshot)}
                  variant="tv"
                />
              </div>
            </div>
          )}
          {ui ? <ui.Tv snapshot={snapshot} banner={banner} /> : null}
        </>
      );
    }
    case "GAME_OVER": {
      const ui = GAME_UI[snapshot.gameId];
      return (
        <div className="flex flex-col gap-10 animate-pop">
          {ui && <ui.GameOverSummary snapshot={snapshot} variant="tv" />}
          <AwardsList awards={snapshot.awards} variant="tv" />
        </div>
      );
    }
    case "BETWEEN_GAMES":
      return <TvBetween snapshot={snapshot} />;
    case "SESSION_END":
      return <TvSessionEnd snapshot={snapshot} />;
  }
}

/** Whose turn comes after the pause (turn-based games report it through the game view). */
function nextOnTurn(snapshot: RoomSnapshot) {
  const game = snapshot.game as { players?: Array<{ id: string }>; turnIndex?: number } | null;
  const id = game?.players && typeof game.turnIndex === "number" ? game.players[game.turnIndex]?.id : undefined;
  return snapshot.players.find((p) => p.id === id);
}

function useOrigin() {
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.host), []);
  return origin;
}

function TvLobby({ snapshot }: { snapshot: RoomSnapshot }) {
  const host = useOrigin();
  const roomInfo = getRoomTypeInfo(snapshot.roomType);
  const next = getCatalogEntry(snapshot.session.playlist[snapshot.session.nextIndex] ?? snapshot.gameId);
  return (
    <div className="grid grid-cols-12 items-start gap-14">
      <div className="col-span-5 flex flex-col items-center gap-8 text-center">
        <Logo maxWidth={560} tilt={-1} className="w-full" />
        <JoinQr code={snapshot.code} size={220} />
        <p className="text-[26px] leading-snug text-muted" data-testid="tv-invite">
          Scan with a phone camera, open <strong className="text-ink">{host}/j/{snapshot.code}</strong>,<br />
          or go to <strong className="text-ink">{host}</strong> and type
        </p>
        <RoomCodeTiles code={snapshot.code} size={84} />
      </div>
      <div className="col-span-7 flex flex-col gap-8">
        <div>
          <h1 className="font-display text-[80px] font-extrabold leading-none">
            {roomInfo ? `${roomInfo.icon} Join ${roomInfo.placeName}!` : "Join the Common Room!"}
          </h1>
          <p className="mt-4 text-[32px] text-muted">
            {snapshot.players.length === 0
              ? "Waiting for the first phone: whoever joins first is the host and starts the games."
              : `${snapshot.players.length} ${snapshot.players.length === 1 ? "player" : "players"} on ${snapshot.devices.length} ${snapshot.devices.length === 1 ? "phone" : "phones"}`}
          </p>
        </div>
        <DeviceGroups devices={snapshot.devices} players={snapshot.players} variant="tv" />
        {next && <TvUpNext game={next} />}
      </div>
    </div>
  );
}

function TvUpNext({ game }: { game: NonNullable<ReturnType<typeof getCatalogEntry>> }) {
  return (
    <div className="sb-card flex items-center gap-6 p-6">
      <span className={`sb-tile flex h-24 w-24 items-center justify-center rounded-[28px] text-5xl ${accentFill[game.accent]}`}>
        {game.icon}
      </span>
      <div>
        <div className="text-[26px] font-bold uppercase tracking-widest text-muted">Up next</div>
        <div className="font-display text-[54px] font-extrabold leading-tight">{game.title}</div>
      </div>
      <span className="ml-auto rounded-full border-2 border-line bg-badge-gold px-5 py-1.5 text-[28px] font-bold text-badge-gold-ink">
        {game.ageLabel}
      </span>
    </div>
  );
}

function TvBetween({ snapshot }: { snapshot: RoomSnapshot }) {
  const copy = useSessionCopy();
  const { session } = snapshot;
  const last = session.games.at(-1);
  const lastGame = last ? getCatalogEntry(last.gameId) : undefined;
  const next = getCatalogEntry(session.playlist[session.nextIndex] ?? "");
  const total = session.games.length + Math.max(0, session.playlist.length - session.nextIndex);
  const helpers = snapshot.players.filter((p) => p.role === "helper");

  return (
    <div className="grid grid-cols-12 gap-14">
      <div className="col-span-7 flex flex-col gap-6">
        <p className="text-[30px] font-bold uppercase tracking-widest text-muted">
          After game {session.games.length} of {total}
        </p>
        <h1 className="font-display text-[96px] font-extrabold leading-none">{copy.champions}</h1>
        <ChampionsBoard points={session.points} players={snapshot.players} lastGame={last?.points} variant="tv" />
        {helpers.length > 0 && (
          <p className="text-[26px] text-muted">
            {helpers.map((h) => h.name).join(" & ")} helped last game, so {helpers.length > 1 ? "they get" : "gets"} no points.
            Helpers never score.
          </p>
        )}
      </div>
      <div className="col-span-5 flex flex-col gap-6">
        {lastGame && <h2 className="font-display text-[44px] font-bold">{lastGame.title} awards</h2>}
        <div className="[&_ul]:grid-cols-1">
          <AwardsList awards={snapshot.awards} variant="tv" />
        </div>
        {next && <TvUpNext game={next} />}
      </div>
    </div>
  );
}

function TvSessionEnd({ snapshot }: { snapshot: RoomSnapshot }) {
  const copy = useSessionCopy();
  const games = snapshot.session.games.length;
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-10 text-center animate-pop">
      <div>
        <p className="text-[30px] font-bold uppercase tracking-widest text-muted">
          {copy.overLabel} · {games} {games === 1 ? "game" : "games"}
        </p>
        <h1 className="font-display text-[110px] font-extrabold leading-none">{copy.champions}</h1>
      </div>
      <div className="text-left">
        <ChampionsBoard points={snapshot.session.points} players={snapshot.players} variant="tv" />
      </div>
      <p className="font-display text-[44px] font-bold text-a-spot">Thanks for playing together!</p>
    </div>
  );
}
