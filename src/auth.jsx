import { createContext, useContext, useEffect, useState } from 'react';
import { api } from './api.js';

const AuthContext = createContext(null);
const KEY = 'unamove.token';

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem(KEY));
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(!!token);

  useEffect(() => {
    if (!token) return;
    api('/auth/me', { token })
      .then(({ user }) => setUser(user))
      .catch(() => logout())
      .finally(() => setLoading(false));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function saveSession({ token, user }) {
    localStorage.setItem(KEY, token);
    setToken(token);
    setUser(user);
  }
  function logout() {
    localStorage.removeItem(KEY);
    setToken(null);
    setUser(null);
    setLoading(false);
  }

  const login = (phone, password) => api('/auth/login', { method: 'POST', body: { phone, password } }).then(saveSession);
  const testLogin = (role) => api('/auth/test-login', { method: 'POST', body: { role } }).then(saveSession);
  const register = (form) => api('/auth/register', { method: 'POST', body: form }).then(saveSession);

  return (
    <AuthContext.Provider value={{ token, user, loading, login, testLogin, register, logout }}>{children}</AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
