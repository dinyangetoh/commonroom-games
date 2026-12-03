import { randomHex } from "@/engine/random";
import { readLocal, writeLocal } from "@/household/client";
import { forgetName, readNames, setName } from "@/household/names";
import type { Member, ProfileStore, UnnamedMember } from "./types";

/**
 * The family. The household in the database keeps each person's id, picture and age group;
 * their name stays on this device (and in the family's encrypted backup). Removals are
 * remembered so another device can't bring someone back.
 */
export class HouseholdProfileStore implements ProfileStore {
  private people() {
    return typeof window === "undefined" ? [] : readLocal("family").members;
  }

  listMembers(): Member[] {
    // People first: reading them moves any names saved the old way onto the device's name list
    const people = this.people();
    const names = readNames();
    return people
      .filter((m) => names[m.id]?.name)
      .map(({ id, avatar, ageGroup }) => ({ id, name: names[id].name, avatar, ageGroup }));
  }

  listUnnamed(): UnnamedMember[] {
    const people = this.people();
    const names = readNames();
    return people
      .filter((m) => !names[m.id]?.name)
      .map(({ id, avatar, ageGroup }) => ({ id, avatar, ageGroup }));
  }

  saveMember(input: Omit<Member, "id"> & { id?: string }): Member {
    const member: Member = { ...input, id: input.id ?? `m_${randomHex(5)}` };
    const doc = readLocal("family");
    const at = Math.max(Date.now(), ...doc.members.filter((m) => m.id === member.id).map((m) => m.updatedAt + 1));
    const existing = doc.members.findIndex((m) => m.id === member.id);
    const saved = { id: member.id, avatar: member.avatar, ageGroup: member.ageGroup, updatedAt: at };
    const members = existing >= 0 ? doc.members.map((m, i) => (i === existing ? saved : m)) : [...doc.members, saved];
    const removed = { ...doc.removed };
    delete removed[member.id];
    writeLocal("family", { members, removed });
    setName(member.id, member.name, at);
    return member;
  }

  nameMember(id: string, name: string) {
    setName(id, name);
  }

  removeMember(id: string) {
    const doc = readLocal("family");
    const last = doc.members.find((m) => m.id === id)?.updatedAt ?? 0;
    writeLocal("family", { members: doc.members.filter((m) => m.id !== id), removed: { ...doc.removed, [id]: Math.max(Date.now(), last + 1) } });
    forgetName(id);
  }
}

export const profileStore: ProfileStore = new HouseholdProfileStore();
