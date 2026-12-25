import { createContext, useContext, useEffect, useState } from "react";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem("novabank_user");
    return saved ? JSON.parse(saved) : null;
  });

  const [token, setToken] = useState(() => {
    return localStorage.getItem("novabank_token") || null;
  });

  function login(newToken, newUser) {
    localStorage.setItem("novabank_token", newToken);
    localStorage.setItem("novabank_user", JSON.stringify(newUser));
    setToken(newToken);
    setUser(newUser);
  }

  function logout() {
    localStorage.removeItem("novabank_token");
    localStorage.removeItem("novabank_user");
    setToken(null);
    setUser(null);
  }

  // Listen for expired/invalid tokens triggered by api/client.js
  useEffect(() => {
    const handleUnauthorized = () => logout();
    window.addEventListener("novabank:unauthorized", handleUnauthorized);
    return () => {
      window.removeEventListener("novabank:unauthorized", handleUnauthorized);
    };
  }, []);

  return (
    <AuthContext.Provider value={{ user, token, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}