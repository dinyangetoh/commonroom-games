import type { AgeGroup, Preset, ScoringStyle } from "@/engine/types";

/** What the Start screen hands to the one-device game night. */
export interface LocalSetup {
  players: Array<{ name: string; avatar: string; ageGroup: AgeGroup }>;
  playlist: string[];
  difficulty: Preset;
  scoring: ScoringStyle;
  /** Analytics: the night's id from the setup screen, and this device's anonymous id */
  sessionId?: string;
  clientId?: string;
}

const KEY = "crg_local_setup_v1";

export function saveLocalSetup(setup: LocalSetup) {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(setup));
  } catch {
    // Storage blocked: the /local page will ask for players again
  }
}

export function loadLocalSetup(): LocalSetup | null {
  try {
    const raw = window.sessionStorage.getItem(KEY);
    if (!raw) return null;
    const setup = JSON.parse(raw) as LocalSetup;
    return Array.isArray(setup.players) && setup.players.length > 0 && Array.isArray(setup.playlist) ? setup : null;
  } catch {
    return null;
  }
}
