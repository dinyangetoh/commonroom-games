"use client";

import { getSocket } from "@/lib/socket-client";
import type { WordShiftAction, WordShiftHostCommand } from "./protocol";

export function sendWordShiftAction(action: WordShiftAction, playerId?: string) {
  getSocket().emit("game:action", { action, playerId });
}

export function sendWordShiftHostCommand(command: WordShiftHostCommand) {
  getSocket().emit("game:host", { command });
}
