"use client";

import { useCallback, useEffect, useState } from "react";
import { subscribeDoc } from "@/household/client";
import { profileStore } from "./local-store";
import type { Member } from "./types";

/** The family saved on this device, kept in sync with the store. */
export function useFamily() {
  const [members, setMembers] = useState<Member[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setMembers(profileStore.listMembers());
    setLoaded(true);
    // Changes from the server or another device
    return subscribeDoc("family", () => setMembers(profileStore.listMembers()));
  }, []);

  const save = useCallback((member: Omit<Member, "id"> & { id?: string }) => {
    const saved = profileStore.saveMember(member);
    setMembers(profileStore.listMembers());
    return saved;
  }, []);

  const remove = useCallback((id: string) => {
    profileStore.removeMember(id);
    setMembers(profileStore.listMembers());
  }, []);

  return { members, loaded, save, remove };
}
