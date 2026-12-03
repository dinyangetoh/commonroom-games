"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { startVisitTracking, trackPage } from "@/lib/analytics-client";
import { startHouseholdSync } from "@/household/client";
import { startNames } from "@/household/names";
import { startPwa } from "@/lib/pwa";

/** Saving to the database, visit tracking and add-to-home-screen support for every page (renders nothing). */
export function AppRuntime() {
  const pathname = usePathname();

  useEffect(() => {
    startPwa();
    // The family and progress: pull from the database, send anything only this device has
    if (!window.location.pathname.startsWith("/admin")) {
      startHouseholdSync();
      startNames();
    }
    // The numbers page doesn't count as using the app
    if (!window.location.pathname.startsWith("/admin")) startVisitTracking();
  }, []);

  useEffect(() => {
    if (!pathname || pathname.startsWith("/admin")) return;
    // Room codes are kept out of page paths: "/play/KOLA" is recorded as "/play/[code]"
    trackPage(pathname.replace(/^\/(play|tv|host|j|r)\/(?!local\b|online\b)[A-Za-z]{3,8}(?=\/|$)/, "/$1/[code]"));
  }, [pathname]);

  return null;
}
