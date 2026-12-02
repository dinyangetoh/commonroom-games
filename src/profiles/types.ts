import type { AgeGroup } from "@/engine/types";

/** A saved person in this family: kids are members, never accounts (brief §3.1). */
export interface Member {
  id: string;
  name: string;
  avatar: string;
  ageGroup: AgeGroup;
}

/**
 * Where the family lives. Screens only use this interface: today it is this device's
 * localStorage; a signed-in Postgres store arrives in phase 7.
 */
export interface ProfileStore {
  listMembers(): Member[];
  saveMember(member: Omit<Member, "id"> & { id?: string }): Member;
  removeMember(id: string): void;
}
