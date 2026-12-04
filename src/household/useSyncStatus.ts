"use client";

import { useSyncExternalStore } from "react";
import { getSyncStatus, subscribeSyncStatus, type SyncStatus } from "./client";

const SERVER: SyncStatus = { state: "starting", household: null, lastSavedAt: null };

/** Whether the family and progress are saved to the database yet. */
export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(subscribeSyncStatus, getSyncStatus, () => SERVER);
}
