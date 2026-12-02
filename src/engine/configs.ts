import type { GameRegistry, Preset } from "./types";

/** Checks the playlist and turns the host's overrides into real configs (shared with one-device rooms). */
export function validateConfigs(
  games: GameRegistry,
  playlist: readonly string[],
  difficulty: Preset,
  overrides: Record<string, unknown> = {}
): { ok: true; configs: Record<string, unknown> } | { ok: false; error: string } {
  if (playlist.length === 0) return { ok: false, error: "Pick at least one game." };
  const configs: Record<string, unknown> = {};
  for (const id of playlist) {
    const module = games.get(id);
    if (!module) return { ok: false, error: "That game isn't available." };
    if (id in configs) continue;
    if (overrides[id] === undefined) continue;
    const res = module.createConfig(difficulty, overrides[id]);
    if (!res.ok) return { ok: false, error: res.error };
    configs[id] = res.config;
  }
  return { ok: true, configs };
}
