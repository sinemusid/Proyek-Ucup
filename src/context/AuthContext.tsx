import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AuthApiError,
  changeUserPasswordApi,
  loginUserApi,
  logoutAccountApi,
  registerUserApi,
  restoreSessionsApi,
  saveUserSpreadsheetApi,
  setActiveSessionApi,
  setAuthToken,
  type AuthSession,
  type AuthUser,
} from '../services/authApi';
import type { SheetsApiConfig } from '../types/finance';

const MAX_CLIENT_SESSIONS = 8;

interface AuthContextValue {
  user: AuthUser | null;
  sessions: AuthSession[];
  activeUserId: string | null;
  isAuthenticated: boolean;
  isHydrating: boolean;
  addAccountModalOpen: boolean;
  setAddAccountModalOpen: (open: boolean) => void;
  login: (username: string, password: string) => Promise<void>;
  register: (username: string, password: string) => Promise<void>;
  switchAccount: (userId: string) => Promise<void>;
  logout: (userId?: string) => void;
  logoutAll: () => void;
  saveAccountSpreadsheet: (config: SheetsApiConfig) => Promise<AuthUser>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<string>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function upsertSession(prev: AuthSession[], nextSession: AuthSession): AuthSession[] {
  const filtered = prev.filter((s) => s.user.id !== nextSession.user.id);
  const updated = [...filtered, nextSession];
  return updated.slice(-MAX_CLIENT_SESSIONS);
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [sessions, setSessions] = useState<AuthSession[]>([]);
  const [activeUserId, setActiveUserId] = useState<string | null>(null);
  const [isHydrating, setIsHydrating] = useState(true);
  const [addAccountModalOpen, setAddAccountModalOpen] = useState(false);

  const sessionsRef = useRef<AuthSession[]>(sessions);
  sessionsRef.current = sessions;
  const activeUserIdRef = useRef<string | null>(activeUserId);
  activeUserIdRef.current = activeUserId;

  useEffect(() => {
    let cancelled = false;
    async function hydrate() {
      try {
        const res = await restoreSessionsApi();
        if (cancelled) return;
        if (Array.isArray(res.sessions) && res.sessions.length > 0) {
          const active =
            res.sessions.find((s) => s.user.id === res.activeUserId) ?? res.sessions[0];
          setAuthToken(active.token);
          setSessions(res.sessions);
          setActiveUserId(active.user.id);
        }
      } catch {
        // Ignore network/hydration errors and fall back to login screen.
      } finally {
        if (!cancelled) {
          setIsHydrating(false);
        }
      }
    }
    void hydrate();
    return () => {
      cancelled = true;
    };
  }, []);

  const user = useMemo(
    () => sessions.find((s) => s.user.id === activeUserId)?.user ?? null,
    [sessions, activeUserId]
  );

  const login = useCallback(async (username: string, password: string) => {
    const res = await loginUserApi(username, password);
    const nextSession: AuthSession = { token: res.token, user: res.user };
    setAuthToken(res.token);
    setSessions((prev) => upsertSession(prev, nextSession));
    setActiveUserId(res.user.id);
    setAddAccountModalOpen(false);
  }, []);

  const register = useCallback(async (username: string, password: string) => {
    const res = await registerUserApi(username, password);
    const nextSession: AuthSession = { token: res.token, user: res.user };
    setAuthToken(res.token);
    setSessions((prev) => upsertSession(prev, nextSession));
    setActiveUserId(res.user.id);
    setAddAccountModalOpen(false);
  }, []);

  const switchAccount = useCallback(async (targetUserId: string) => {
    const target = sessionsRef.current.find((s) => s.user.id === targetUserId);
    if (!target) return;

    setAuthToken(target.token);
    setActiveUserId(target.user.id);

    try {
      const res = await setActiveSessionApi(target.token);
      setSessions((prev) =>
        prev.map((s) => (s.user.id === targetUserId ? { ...s, user: res.user } : s))
      );
    } catch (err) {
      if (err instanceof AuthApiError && err.status === 401) {
        const remaining = sessionsRef.current.filter((s) => s.user.id !== targetUserId);
        setSessions(remaining);
        if (remaining.length > 0) {
          setAuthToken(remaining[0].token);
          setActiveUserId(remaining[0].user.id);
        } else {
          setAuthToken(null);
          setActiveUserId(null);
        }
      }
    }
  }, []);

  const logout = useCallback((userId?: string) => {
    const targetId = userId ?? activeUserIdRef.current;
    if (!targetId) return;

    const remaining = sessionsRef.current.filter((s) => s.user.id !== targetId);
    setSessions(remaining);

    if (targetId === activeUserIdRef.current) {
      if (remaining.length > 0) {
        setAuthToken(remaining[0].token);
        setActiveUserId(remaining[0].user.id);
      } else {
        setAuthToken(null);
        setActiveUserId(null);
      }
    }

    void logoutAccountApi({ userId: targetId }).catch(() => {
      // Client state already updated.
    });
  }, []);

  const logoutAll = useCallback(() => {
    setAuthToken(null);
    setSessions([]);
    setActiveUserId(null);
    setAddAccountModalOpen(false);
    void logoutAccountApi({ all: true }).catch(() => {
      // Client state already cleared.
    });
  }, []);

  const saveAccountSpreadsheet = useCallback(async (config: SheetsApiConfig): Promise<AuthUser> => {
    const res = await saveUserSpreadsheetApi(config);
    setSessions((prev) =>
      prev.map((s) => (s.user.id === res.user.id ? { ...s, user: res.user } : s))
    );
    return res.user;
  }, []);

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string): Promise<string> => {
      const res = await changeUserPasswordApi(currentPassword, newPassword);
      return res.message;
    },
    []
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        sessions,
        activeUserId,
        isAuthenticated: Boolean(user),
        isHydrating,
        addAccountModalOpen,
        setAddAccountModalOpen,
        login,
        register,
        switchAccount,
        logout,
        logoutAll,
        saveAccountSpreadsheet,
        changePassword,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
