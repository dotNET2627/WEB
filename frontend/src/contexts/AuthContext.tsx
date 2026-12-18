"use client";

import React, { createContext, useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { apiClient, executeRefreshToken, setAccessToken, setOnSessionExpired, setSelectedClinic, TOKEN_REFRESHED_EVENT } from "@/lib/api-client";
import type { LoginRequest, LoginResponse, SwitchClinicResponse, ImpersonateClinicResponse, User } from "@/types/auth";

interface AuthContextType {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (credentials: LoginRequest) => Promise<User>;
  logout: (redirectPath?: string) => Promise<void>;
  switchClinic: (targetClinicId: string) => Promise<void>;
  impersonateClinic: (targetClinicId: string) => Promise<void>;
  hasPermission: (permission: string) => boolean;
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined);

function setSessionCookies(user: User) {
  if (typeof document === "undefined") return;
  setSelectedClinic(user.activeClinicId ?? null);
  let roleValue = "staff";
  if (user.roles?.some((r) => r.toLowerCase() === "superadmin")) {
    roleValue = "superadmin";
  } else if (user.roles?.some((r) => r.toLowerCase() === "patient")) {
    roleValue = "patient";
  } else if (user.roles?.some((r) => r.toLowerCase() === "doctor")) {
    roleValue = "doctor";
  } else if (user.roles?.some((r) => r.toLowerCase() === "receptionist")) {
    roleValue = "receptionist";
  }
  document.cookie = `auth_session=1; path=/; SameSite=Lax`;
  document.cookie = `auth_role=${roleValue}; path=/; SameSite=Lax`;
}

function clearSessionCookies() {
  if (typeof document === "undefined") return;
  setSelectedClinic(null);
  document.cookie = "auth_session=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax";
  document.cookie = "auth_role=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax";
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();
  const refreshTimerRef = useRef<NodeJS.Timeout | null>(null);
  const profileSyncRef = useRef(false);

  const clearRefreshTimer = useCallback(() => {
    if (refreshTimerRef.current) {
      clearTimeout(refreshTimerRef.current);
      refreshTimerRef.current = null;
    }
  }, []);

  // Proactive Silent Refresh: Schedule background refresh 1 minute before expiry
  const scheduleSilentRefresh = useCallback(function refreshSilently(expiresInSeconds: number) {
    clearRefreshTimer();
    const refreshDelayMs = Math.max(10, (expiresInSeconds - 60)) * 1000;

    refreshTimerRef.current = setTimeout(async () => {
      const newToken = await executeRefreshToken();
      if (newToken) {
        // Continue scheduling next cycle (15m token -> refresh every 14m)
        refreshSilently(15 * 60);
      }
    }, refreshDelayMs);
  }, [clearRefreshTimer]);

  const logout = useCallback(async (redirectPath?: string) => {
    clearRefreshTimer();
    try {
      await apiClient.post("/api/v1/auth/revoke-token");
    } catch {
      // Ignore network failures during logout
    } finally {
      setAccessToken(null);
      setUser(null);
      clearSessionCookies();
      if (typeof window !== "undefined") {
        localStorage.removeItem("patient_profile");
      }
      const isCurrentAdmin = typeof window !== "undefined" && window.location.pathname.startsWith("/admin");
      const isCurrentPortal = typeof window !== "undefined" && window.location.pathname.startsWith("/portal");
      const defaultRedirect = isCurrentAdmin
        ? "/admin/login"
        : isCurrentPortal
        ? "/portal/login"
        : "/dental/login";
      const target = redirectPath || defaultRedirect;
      if (typeof window !== "undefined") {
        window.location.href = target;
      } else {
        router.push(target);
      }
    }
  }, [clearRefreshTimer, router]);

  // Keep permission-gated UI in sync when the access token is refreshed after a role change.
  useEffect(() => {
    const syncProfile = async () => {
      if (profileSyncRef.current) return;
      profileSyncRef.current = true;
      try {
        const profile = await apiClient.get<User>("/api/v1/auth/me");
        setUser(profile);
        setSessionCookies(profile);
      } catch {
        // Session expiry is handled by the API client callback.
      } finally {
        profileSyncRef.current = false;
      }
    };
    const handler = () => void syncProfile();
    window.addEventListener(TOKEN_REFRESHED_EVENT, handler);
    return () => window.removeEventListener(TOKEN_REFRESHED_EVENT, handler);
  }, []);

  // Initial session restoration on mount
  useEffect(() => {
    setOnSessionExpired(() => {
      setUser(null);
      clearSessionCookies();
      const isCurrentAdmin = typeof window !== "undefined" && window.location.pathname.startsWith("/admin");
      const isCurrentPortal = typeof window !== "undefined" && window.location.pathname.startsWith("/portal");
      const target = isCurrentAdmin
        ? "/admin/login"
        : isCurrentPortal
        ? "/portal/login"
        : "/dental/login";
      if (typeof window !== "undefined") {
        window.location.href = target;
      } else {
        router.push(target);
      }
    });

    async function initializeAuth() {
      // Trang giới thiệu công khai không cần khôi phục phiên nhân viên.
      if (window.location.pathname === "/") {
        setIsLoading(false);
        return;
      }
      try {
        const token = await executeRefreshToken();
        if (token) {
          const profile = await apiClient.get<User>("/api/v1/auth/me");
          setUser(profile);
          setSessionCookies(profile);
          scheduleSilentRefresh(15 * 60);
        } else {
          clearSessionCookies();
        }
      } catch {
        setUser(null);
        clearSessionCookies();
      } finally {
        setIsLoading(false);
      }
    }

    initializeAuth();

    return () => {
      clearRefreshTimer();
    };
  }, [clearRefreshTimer, router, scheduleSilentRefresh]);

  const login = useCallback(async (credentials: LoginRequest): Promise<User> => {
    const response = await apiClient.post<LoginResponse, LoginRequest>(
      "/api/v1/auth/login",
      credentials
    );

    setAccessToken(response.accessToken);
    setUser(response.user);
    setSessionCookies(response.user);
    scheduleSilentRefresh(response.expiresIn);
    return response.user;
  }, [scheduleSilentRefresh]);

  const switchClinic = useCallback(async (targetClinicId: string) => {
    const response = await apiClient.post<SwitchClinicResponse, { targetClinicId: string }>(
      "/api/v1/auth/switch-clinic",
      { targetClinicId }
    );

    setAccessToken(response.accessToken);
    setSelectedClinic(response.clinicId);
    scheduleSilentRefresh(response.expiresIn);

    // Refresh current user state with new clinic context
    const profile = await apiClient.get<User>("/api/v1/auth/me");
    setUser(profile);
    setSessionCookies(profile);
  }, [scheduleSilentRefresh]);

  const impersonateClinic = useCallback(async (targetClinicId: string) => {
    const response = await apiClient.post<ImpersonateClinicResponse, never>(
      `/api/v1/auth/impersonate-clinic/${targetClinicId}`
    );

    setAccessToken(response.accessToken);
    setSelectedClinic(response.clinicId);
    scheduleSilentRefresh(response.expiresIn);

    // Refresh current user state with new clinic context
    const profile = await apiClient.get<User>("/api/v1/auth/me");
    setUser(profile);
    setSessionCookies(profile);

    // Redirect to clinic dashboard
    window.location.href = "/dental/dashboard";
  }, [scheduleSilentRefresh]);

  const hasPermission = useCallback(
    (permission: string): boolean => {
      if (!user) return false;
      if (user.roles?.some((role) => role.toLowerCase() === "superadmin")) return true;
      const normalized = permission.trim().toLowerCase();
      return user.permissions.some(p => p.toLowerCase() === normalized);
    },
    [user]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: !!user,
        isLoading,
        login,
        logout,
        switchClinic,
        impersonateClinic,
        hasPermission
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
