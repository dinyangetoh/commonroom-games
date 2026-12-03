import { randomHex } from "@/engine/random";
import { readLocal, writeLocal } from "@/household/client";
import type { Member, ProfileStore } from "./types";

/**
 * The family: saved to the household in the database, with a copy on this device so it
 * works offline. Removals are remembered so another device can't bring someone back.
 */
export class HouseholdProfileStore implements ProfileStore {
  listMembers(): Member[] {
    if (typeof window === "undefined") return [];
    return readLocal("family").members.map(({ id, name, avatar, ageGroup }) => ({ id, name, avatar, ageGroup }));
  }

  saveMember(input: Omit<Member, "id"> & { id?: string }): Member {
    const member: Member = { ...input, id: input.id ?? `m_${randomHex(5)}` };
    const doc = readLocal("family");
    const at = Math.max(Date.now(), ...doc.members.filter((m) => m.id === member.id).map((m) => m.updatedAt + 1));
    const existing = doc.members.findIndex((m) => m.id === member.id);
    const saved = { ...member, updatedAt: at };
    const members = existing >= 0 ? doc.members.map((m, i) => (i === existing ? saved : m)) : [...doc.members, saved];
    const removed = { ...doc.removed };
    delete removed[member.id];
    writeLocal("family", { members, removed });
    return member;
  }

  removeMember(id: string) {
    const doc = readLocal("family");
    const last = doc.members.find((m) => m.id === id)?.updatedAt ?? 0;
    writeLocal("family", { members: doc.members.filter((m) => m.id !== id), removed: { ...doc.removed, [id]: Math.max(Date.now(), last + 1) } });
  }
}

export const profileStore: ProfileStore = new HouseholdProfileStore();
