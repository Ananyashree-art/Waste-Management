// Who is signed in. Checked again on every page change, so a sign-out in another tab is noticed.
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { api } from './api.js';

const SessionContext = createContext(null);

export function SessionProvider({ children }) {
  const [state, setState] = useState({ user: null, ready: false });
  const location = useLocation();

  const refresh = useCallback(async () => {
    try {
      const s = await api.get('/session');
      setState({ user: s.user, ready: true });
    } catch {
      setState({ user: null, ready: true });
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh, location.pathname]);

  return <SessionContext.Provider value={{ ...state, refresh }}>{children}</SessionContext.Provider>;
}

export const useSession = () => useContext(SessionContext);
export const homeFor = (user) => (user ? '/home' : '/');
