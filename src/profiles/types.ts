import type { AgeGroup } from "@/engine/types";

/** A saved person in this family: kids are members, never accounts (brief §3.1). */
export interface Member {
  id: string;
  name: string;
  avatar: string;
  ageGroup: AgeGroup;
}

/** Someone in the family this device doesn't have a name for yet (e.g. a new phone) */
export type UnnamedMember = Omit<Member, "name">;

/**
 * Where the family lives. Screens only use this interface. The household in the database holds
 * ids, pictures and age groups; names stay on the device, with an encrypted backup.
 */
export interface ProfileStore {
  listMembers(): Member[];
  listUnnamed(): UnnamedMember[];
  saveMember(member: Omit<Member, "id"> & { id?: string }): Member;
  nameMember(id: string, name: string): void;
  removeMember(id: string): void;
}
