import { createContext, useContext, useEffect, useMemo, useReducer, useState, type Dispatch, type ReactNode } from 'react';
import { getProfile } from '../data/businesses';
import { computeMetrics, type Metrics } from '../lib/metrics';
import { loadState, saveState } from '../lib/storage';
import type { AppState, BusinessProfile, Workspace } from '../types';
import { reducer, type Action } from './reducer';

interface Store {
  state: AppState;
  dispatch: Dispatch<Action>;
  profile: BusinessProfile;
  workspace: Workspace;
  metrics: Metrics;
  /** Refreshes every 30 seconds so "3 min ago" stays true. */
  now: number;
  /** False when the browser refuses to save, so the UI can say so. */
  saved: boolean;
}

const StoreContext = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, () => loadState());
  const [now, setNow] = useState(() => Date.now());
  const [saved, setSaved] = useState(true);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  // Save shortly after the last change, and at once if the page is closing.
  useEffect(() => {
    const flush = () => setSaved(saveState(state));
    const id = setTimeout(flush, 250);
    window.addEventListener('pagehide', flush);
    return () => {
      clearTimeout(id);
      window.removeEventListener('pagehide', flush);
    };
  }, [state, now]);

  const value = useMemo<Store>(() => {
    const profile = getProfile(state.activeBusinessId);
    const workspace = state.workspaces[state.activeBusinessId];
    return { state, dispatch, profile, workspace, metrics: computeMetrics(workspace, profile), now, saved };
  }, [state, now, saved]);

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error('useStore must be used inside StoreProvider');
  return store;
}
