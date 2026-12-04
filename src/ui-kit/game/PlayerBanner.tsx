import type { PublicRoomPlayer } from "@/engine/types";
import { Avatar } from "../Avatar";
import { pastelFor } from "../people";

/** "Ada's go", in her pastel, with any helper sitting with her ("Dad helps"). */
export function PlayerBanner({ player, helpers, text }: { player: PublicRoomPlayer; helpers: PublicRoomPlayer[]; text?: string }) {
  return (
    <div
      className="flex items-center justify-between gap-3 rounded-[20px] border-[2.5px] border-line px-3 py-2 text-ink-fixed"
      style={{ background: pastelFor(player.id) }}
    >
      <span className="flex items-center gap-3">
        <Avatar avatar={player.avatar} colorKey={player.id} size={44} />
        <span className="font-display text-xl font-bold">{text ?? `${player.name}'s go`}</span>
      </span>
      {helpers.length > 0 && (
        <span className="flex items-center gap-1.5 rounded-full border-2 border-[#2E2420] bg-white/60 py-0.5 pl-0.5 pr-2.5 text-sm font-bold">
          <Avatar avatar={helpers[0].avatar} colorKey={helpers[0].id} size={24} />
          {helpers.map((h) => h.name).join(" & ")} {helpers.length > 1 ? "help" : "helps"}
        </span>
      )}
    </div>
  );
}

/** Everyone on this device is a helper this game. */
export function HelpingNotice({ helpers, partner, gameTitle, why }: { helpers: PublicRoomPlayer[]; partner?: PublicRoomPlayer; gameTitle: string; why: string }) {
  return (
    <section className="mx-auto flex max-w-md flex-col items-center gap-4 py-8 text-center">
      <div className="flex">
        {helpers.map((p, i) => (
          <Avatar key={p.id} avatar={p.avatar} colorKey={p.id} size={88} className={i > 0 ? "-ml-4" : ""} />
        ))}
      </div>
      <h2 className="font-display text-3xl font-extrabold">
        {helpers.map((h) => h.name).join(" & ")} {helpers.length > 1 ? "are" : "is"} helping
        {partner ? ` ${partner.name}` : ""}
      </h2>
      <p className="text-muted">{why}</p>
      <span className="rounded-full border-2 border-line bg-chip px-3 py-1 text-sm font-bold">Helpers don&apos;t score {gameTitle}</span>
    </section>
  );
}
