import { randomHex } from "@/engine/random";
import type { Member, ProfileStore } from "./types";

const MEMBERS_KEY = "crg_family_members_v1";
/** Players saved by the old WordShift pass-and-play screen, imported once */
const LEGACY_WORDSHIFT_PLAYERS_KEY = "wordshift_saved_players_v1";

function read(key: string): unknown {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function isMember(value: unknown): value is Member {
  const m = value as Member;
  return Boolean(m && typeof m.id === "string" && typeof m.name === "string" && typeof m.avatar === "string");
}

/** Guest family kept on this device. Nothing leaves the browser. */
export class LocalProfileStore implements ProfileStore {
  listMembers(): Member[] {
    if (typeof window === "undefined") return [];
    const saved = read(MEMBERS_KEY);
    if (Array.isArray(saved)) return saved.filter(isMember);

    const legacy = read(LEGACY_WORDSHIFT_PLAYERS_KEY);
    const imported = Array.isArray(legacy) ? legacy.filter(isMember) : [];
    if (imported.length > 0) this.write(imported);
    return imported;
  }

  saveMember(input: Omit<Member, "id"> & { id?: string }): Member {
    const member: Member = { ...input, id: input.id ?? `m_${randomHex(5)}` };
    const others = this.listMembers().filter((m) => m.id !== member.id);
    this.write([...others, member]);
    return member;
  }

  removeMember(id: string) {
    this.write(this.listMembers().filter((m) => m.id !== id));
  }

  private write(members: Member[]) {
    try {
      window.localStorage.setItem(MEMBERS_KEY, JSON.stringify(members));
    } catch {
      // Private mode or full storage: the family just isn't remembered
    }
  }
}

export const profileStore: ProfileStore = new LocalProfileStore();
