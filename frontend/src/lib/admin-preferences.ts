import { useEffect, useState } from "react";

export type AdminDensity = "default" | "compact";
export type AdminPageSize = 20 | 50 | 100;

export interface AdminPreferences {
  density: AdminDensity;
  pageSize: AdminPageSize;
  reduceMotion: boolean;
}

const STORAGE = {
  density: "admin_table_density",
  pageSize: "admin_page_size",
  reduceMotion: "admin_reduce_motion"
} as const;

const DEFAULTS: AdminPreferences = {
  density: "default",
  pageSize: 20,
  reduceMotion: false
};

export const ADMIN_PREFERENCES_EVENT = "admin-preferences-changed";

export function readAdminPreferences(): AdminPreferences {
  if (typeof window === "undefined") return DEFAULTS;
  const density = window.localStorage.getItem(STORAGE.density);
  const pageSize = Number(window.localStorage.getItem(STORAGE.pageSize));
  return {
    density: density === "compact" ? "compact" : "default",
    pageSize: pageSize === 50 || pageSize === 100 ? pageSize : 20,
    reduceMotion: window.localStorage.getItem(STORAGE.reduceMotion) === "true"
  };
}

export function writeAdminPreferences(patch: Partial<AdminPreferences>): AdminPreferences {
  const next = { ...readAdminPreferences(), ...patch };
  if (typeof window !== "undefined") {
    window.localStorage.setItem(STORAGE.density, next.density);
    window.localStorage.setItem(STORAGE.pageSize, String(next.pageSize));
    window.localStorage.setItem(STORAGE.reduceMotion, String(next.reduceMotion));
    window.dispatchEvent(new CustomEvent(ADMIN_PREFERENCES_EVENT));
  }
  return next;
}

export function useAdminPreferences(): AdminPreferences {
  const [preferences, setPreferences] = useState<AdminPreferences>(DEFAULTS);

  useEffect(() => {
    const sync = () => setPreferences(readAdminPreferences());
    sync();
    window.addEventListener(ADMIN_PREFERENCES_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(ADMIN_PREFERENCES_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  return preferences;
}
