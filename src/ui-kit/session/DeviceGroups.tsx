import type { PublicDevice, PublicRoomPlayer } from "@/engine/types";
import { Avatar } from "../Avatar";

/** Players grouped by the screen they're on ("Dad's phone: Dad + Ada"). */
export function DeviceGroups({
  devices,
  players,
  myDeviceId,
  variant = "phone",
  showRoles = false,
  onKick,
}: {
  devices: PublicDevice[];
  players: PublicRoomPlayer[];
  myDeviceId?: string | null;
  variant?: "phone" | "tv";
  /** Show "Helper" / "Answers" (between games and during a game) */
  showRoles?: boolean;
  /** Host only: remove a player */
  onKick?: (playerId: string) => void;
}) {
  const tv = variant === "tv";
  const byId = new Map(players.map((p) => [p.id, p]));

  return (
    <ul className={`grid ${tv ? "grid-cols-2 gap-5" : "grid-cols-1 gap-2.5"}`}>
      {devices.map((device) => {
        const onDevice = device.playerIds.map((id) => byId.get(id)).filter((p): p is PublicRoomPlayer => !!p);
        if (onDevice.length === 0) return null;
        const first = onDevice[0];
        const label =
          device.id === myDeviceId
            ? "This phone (you)"
            : `${first.name}'s ${onDevice.length > 1 ? "screen" : "phone"}`;
        return (
          <li
            key={device.id}
            className={`sb-card animate-pop ${tv ? "p-5" : "p-3"} ${device.connected ? "" : "border-dashed opacity-70"}`}
          >
            <div className={`mb-2 flex items-center justify-between font-bold uppercase tracking-wider text-muted ${tv ? "text-xl" : "text-xs"}`}>
              <span>
                {label}
                {first.isHost || onDevice.some((p) => p.isHost) ? " · host" : ""}
              </span>
              {!device.connected && <span>reconnecting…</span>}
            </div>
            <div className="flex flex-col gap-2">
              {onDevice.map((p) => (
                <div key={p.id} className="flex items-center gap-3">
                  <Avatar avatar={p.avatar} colorKey={p.id} size={tv ? 64 : 40} />
                  <span className={`min-w-0 flex-1 truncate font-display font-bold ${tv ? "text-[32px]" : "text-lg"}`}>
                    {p.name}
                  </span>
                  {showRoles && onDevice.length > 1 && (
                    <span
                      className={`rounded-full border-2 border-line px-2.5 py-0.5 font-bold ${
                        p.role === "helper" ? "bg-chip text-ink" : "bg-badge-green text-badge-green-ink"
                      } ${tv ? "text-xl" : "text-xs"}`}
                    >
                      {p.role === "helper" ? "Helper" : "Plays"}
                    </span>
                  )}
                  {onKick && !p.isHost && (
                    <button
                      type="button"
                      onClick={() => onKick(p.id)}
                      className="rounded-full px-2 py-1 text-xs font-bold text-muted underline"
                      aria-label={`Remove ${p.name}`}
                    >
                      Remove
                    </button>
                  )}
                </div>
              ))}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
