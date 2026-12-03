"use client";

import { useCallback, useEffect, useState } from "react";
import { subscribeDoc } from "@/household/client";
import { profileStore } from "./local-store";
import type { Member, UnnamedMember } from "./types";

/** The family, kept in sync with the household and the names on this device. */
export function useFamily() {
  const [members, setMembers] = useState<Member[]>([]);
  const [unnamed, setUnnamed] = useState<UnnamedMember[]>([]);
  const [loaded, setLoaded] = useState(false);

  const refresh = useCallback(() => {
    setMembers(profileStore.listMembers());
    setUnnamed(profileStore.listUnnamed());
  }, []);

  useEffect(() => {
    refresh();
    setLoaded(true);
    // Changes from the server, another device, or names read from the backup
    return subscribeDoc("family", refresh);
  }, [refresh]);

  const save = useCallback(
    (member: Omit<Member, "id"> & { id?: string }) => {
      const saved = profileStore.saveMember(member);
      refresh();
      return saved;
    },
    [refresh]
  );

  const name = useCallback(
    (id: string, value: string) => {
      profileStore.nameMember(id, value);
      refresh();
    },
    [refresh]
  );

  const remove = useCallback(
    (id: string) => {
      profileStore.removeMember(id);
      refresh();
    },
    [refresh]
  );

  return { members, unnamed, loaded, save, name, remove };
}
