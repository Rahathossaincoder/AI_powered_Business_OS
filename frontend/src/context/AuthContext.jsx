import { useEffect, useState } from "react";
import {
  getCurrentOwner,
  hasStoredToken,
  login as loginRequest,
  logout as clearTokens,
} from "../services/authService";
import { AuthContext } from "./useAuth";

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    async function verifySession() {
      if (!hasStoredToken()) {
        if (active) setLoading(false);
        return;
      }

      try {
        const owner = await getCurrentOwner();
        if (active) setUser(owner);
      } catch {
        clearTokens();
        if (active) setUser(null);
      } finally {
        if (active) setLoading(false);
      }
    }

    verifySession();

    const handleUnauthorized = () => setUser(null);
    window.addEventListener("auth:unauthorized", handleUnauthorized);
    return () => {
      active = false;
      window.removeEventListener("auth:unauthorized", handleUnauthorized);
    };
  }, []);

  const login = async (email, password) => {
    const owner = await loginRequest(email, password);
    setUser(owner);
    return owner;
  };

  const logout = () => {
    clearTokens();
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: Boolean(user),
        loading,
        login,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
