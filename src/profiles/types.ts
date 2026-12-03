import type { AgeGroup } from "@/engine/types";

/** A saved person in this family: kids are members, never accounts (brief §3.1). */
export interface Member {
  id: string;
  name: string;
  avatar: string;
  ageGroup: AgeGroup;
}

/**
 * Where the family lives. Screens only use this interface: the household in the database,
 * with an offline copy on the device.
 */
export interface ProfileStore {
  listMembers(): Member[];
  saveMember(member: Omit<Member, "id"> & { id?: string }): Member;
  removeMember(id: string): void;
}
