import { createContext, useContext, useState, useEffect, type ReactNode } from "react";
import { loadPrefs, applyTheme } from "../lib/prefs";

interface CounselorInfo {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
}

interface AuthContextValue {
  token: string | null;
  counselor: CounselorInfo | null;
  isLoading: boolean;          // true while verifying a stored token on startup
  login: (token: string, counselor: CounselorInfo) => void;
  logout: () => void;
  updateCounselor: (counselor: CounselorInfo, newToken?: string) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

// Storage key — sessionStorage keeps the token alive for the tab session
// but clears it when the tab is closed, which is appropriate for a
// professional tool. More persistent than memory alone (survives page
// refresh), less persistent than localStorage (doesn't outlive the session).
const TOKEN_KEY = "casefile_token";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  const [counselor, setCounselor] = useState<CounselorInfo | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Apply saved theme immediately on mount, before any API calls complete,
  // so there's no flash of the wrong theme on page load.
  useEffect(() => {
    applyTheme(loadPrefs().theme);
  }, []);

  // On mount: check whether there's a token from a previous page load in
  // this session. If so, verify it's still valid with the backend before
  // trusting it — don't assume a stored token is valid just because it exists.
  useEffect(() => {
    const stored = sessionStorage.getItem(TOKEN_KEY);
    if (!stored) {
      setIsLoading(false);
      return;
    }

    fetch("/api/auth/me", {
      headers: { Authorization: `Bearer ${stored}` },
    })
      .then((res) => {
        if (!res.ok) throw new Error("Token invalid");
        return res.json();
      })
      .then((data) => {
        setToken(stored);
        setCounselor(data.counselor);
      })
      .catch(() => {
        // Token expired or invalid — clear it and show login
        sessionStorage.removeItem(TOKEN_KEY);
      })
      .finally(() => setIsLoading(false));
  }, []);

  function login(newToken: string, newCounselor: CounselorInfo) {
    sessionStorage.setItem(TOKEN_KEY, newToken);
    setToken(newToken);
    setCounselor(newCounselor);
  }

  function logout() {
    sessionStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setCounselor(null);
  }

  function updateCounselor(updated: CounselorInfo, newToken?: string) {
    if (newToken) {
      sessionStorage.setItem(TOKEN_KEY, newToken);
      setToken(newToken);
    }
    setCounselor(updated);
  }

  return (
    <AuthContext.Provider value={{ token, counselor, isLoading, login, logout, updateCounselor }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
