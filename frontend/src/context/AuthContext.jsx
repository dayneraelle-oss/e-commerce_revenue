import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { authApi } from "../api/endpoints";
import { clearTokens, getAccessToken, setTokens } from "../api/client";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => getAccessToken());
  const [username, setUsername] = useState(
    () => localStorage.getItem("username") || "admin"
  );
  const [role, setRole] = useState(() => localStorage.getItem("role") || "");

  const applyProfile = useCallback((profile) => {
    if (!profile) return;
    setUsername(profile.username);
    setRole(profile.role || "");
    localStorage.setItem("username", profile.username);
    localStorage.setItem("role", profile.role || "");
  }, []);

  const login = useCallback(
    async (user, password) => {
      const response = await authApi.login({ username: user, password });
      setTokens(response.data);
      localStorage.setItem("username", user);
      setUsername(user);
      setToken(getAccessToken());
      return response.data;
    },
    []
  );

  useEffect(() => {
    if (!token) return undefined;
    let active = true;
    authApi
      .me()
      .then((response) => {
        if (active) applyProfile(response.data);
      })
      .catch(() => {
        /* token profile is best-effort */
      });
    return () => {
      active = false;
    };
  }, [token, applyProfile]);

  const logout = useCallback(() => {
    clearTokens();
    localStorage.removeItem("username");
    localStorage.removeItem("role");
    setToken(null);
    setUsername("admin");
    setRole("");
  }, []);

  const value = useMemo(
    () => ({
      token,
      username,
      role,
      isAdmin: role === "admin",
      isAuthenticated: Boolean(token),
      login,
      logout,
    }),
    [token, username, role, login, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
