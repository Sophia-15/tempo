// Session & Google OAuth state + automatic IndexedDB-to-backend migration helper.
import { create } from 'zustand';
import { apiFetch, clearCsrfToken, setCsrfToken } from './api';
import { allAttempts, allGames, kvGet } from './storage';
import { connectionKey, type Connection } from './chesscom';
import { lichessConnectionKey } from './lichess';
import { usePrefs, type Prefs } from './prefs';
import { useStore } from './store';
import type { Player } from './types';
import type { OpeningDef } from '../content/openings';
import type { Activity } from './streak';
import type { LessonState } from './store';
import type { Card } from './fsrs';

export interface AuthUser {
  id: string;
  displayName: string;
  email: string;
  avatarUrl: string;
  locale: 'en' | 'pt';
  timezone: string;
  localImportedAt?: string;
  createdAt: string;
}

export interface SessionInfo {
  id: string;
  userAgent: string;
  ipAddress: string;
  lastSeenAt: string;
  expiresAt: string;
  createdAt: string;
  current: boolean;
}

export interface SecurityEventInfo {
  id: number;
  eventType: string;
  ipAddress: string;
  userAgent: string;
  createdAt: string;
}

export interface ImportSummary {
  importedGames: number;
  importedAwards: number;
  importedCustomOpenings: number;
  importedLessons: number;
  importedActivityDays: number;
  importedSrs: number;
  importedAttempts: number;
  importedAt: string;
}

interface RemotePreferences extends Prefs {
  difficulty: Player['settings']['difficulty'];
  sound: boolean;
  repertoireTiers: Record<string, 'essentials' | 'full'>;
}

interface AuthState {
  status: 'loading' | 'guest' | 'authenticated';
  backendAvailable: boolean;
  googleEnabled: boolean;
  allowlistOnly: boolean;
  user: AuthUser | null;
  authError: string | null;
  promptLocalImport: boolean;
  hasLocalData: boolean;
  importingLocal: boolean;
  importSummary: ImportSummary | null;
  importError: string | null;

  init: () => Promise<void>;
  loginWithGoogle: (redirect?: string) => void;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  clearAuthError: () => void;
  dismissLocalImport: () => void;
  importLocalData: () => Promise<ImportSummary | null>;
  syncProfilePatch: (patch: { displayName?: string; locale?: 'en' | 'pt'; timezone?: string }) => Promise<void>;
  syncPrefsPatch: (patch: Partial<RemotePreferences>) => Promise<void>;
}

function readLocalErrorFromURL(): string | null {
  if (typeof window === 'undefined') return null;
  const url = new URL(window.location.href);
  const err = url.searchParams.get('auth_error');
  if (!err) return null;
  url.searchParams.delete('auth_error');
  window.history.replaceState({}, '', url.pathname + url.search + url.hash);
  return err;
}

async function detectLocalData(): Promise<boolean> {
  try {
    const [games, attempts, srs, customOpenings, awards] = await Promise.all([
      allGames(),
      allAttempts(),
      kvGet<Record<string, unknown>>('srs'),
      kvGet<OpeningDef[]>('customOpenings'),
      kvGet<Record<string, string>>('awards'),
    ]);
    return (
      games.length > 0 ||
      attempts.length > 0 ||
      Object.keys(srs ?? {}).length > 0 ||
      (customOpenings?.length ?? 0) > 0 ||
      Object.keys(awards ?? {}).length > 0
    );
  } catch {
    return false;
  }
}

function collectLocalRepertoireTiers(): Record<string, 'essentials' | 'full'> {
  const tiers: Record<string, 'essentials' | 'full'> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith('tempo.tier.')) continue;
      const v = localStorage.getItem(k);
      if (v === 'essentials' || v === 'full') {
        tiers[k.slice('tempo.tier.'.length)] = v;
      }
    }
  } catch {
    // storage blocked
  }
  return tiers;
}

export const useAuth = create<AuthState>((set, get) => ({
  status: 'loading',
  backendAvailable: false,
  googleEnabled: false,
  allowlistOnly: false,
  user: null,
  authError: null,
  promptLocalImport: false,
  hasLocalData: false,
  importingLocal: false,
  importSummary: null,
  importError: null,

  init: async () => {
    const authError = readLocalErrorFromURL();
    if (authError) set({ authError });

    try {
      const [prov, me] = await Promise.all([
        apiFetch<{ providers: string[]; allowlistOnly: boolean }>('/auth/providers'),
        apiFetch<{ authenticated: boolean; csrfToken?: string; user?: AuthUser }>('/auth/me'),
      ]);

      const googleEnabled = prov.providers.includes('google');
      if (!me.authenticated || !me.user) {
        clearCsrfToken();
        set({
          status: 'guest',
          backendAvailable: true,
          googleEnabled,
          allowlistOnly: prov.allowlistOnly,
          user: null,
        });
        return;
      }

      if (me.csrfToken) setCsrfToken(me.csrfToken);

      const hasLocalData = await detectLocalData();
      set({
        status: 'authenticated',
        backendAvailable: true,
        googleEnabled,
        allowlistOnly: prov.allowlistOnly,
        user: me.user,
        hasLocalData,
        promptLocalImport: hasLocalData && !me.user.localImportedAt,
      });

      // Hydrate the main store from SQLite WAL instead of IndexedDB.
      try {
        await useStore.getState().hydrateFromRemote();
      } catch {
        // fallback to profile name if bootstrap failed transiently
        if (me.user.displayName) {
          useStore.getState().updatePlayer((p) => (p.name === me.user!.displayName ? p : { ...p, name: me.user!.displayName }));
        }
      }
      try {
        const remotePrefs = await apiFetch<RemotePreferences>('/me/preferences');
        usePrefs.getState().set({
          theme: remotePrefs.theme,
          board: remotePrefs.board,
          faces: remotePrefs.faces,
          animate: remotePrefs.animate,
          puzzleFx: remotePrefs.puzzleFx,
          liveReview: remotePrefs.liveReview,
          liveBadges: remotePrefs.liveBadges,
          liveTips: remotePrefs.liveTips,
          liveEvalBar: remotePrefs.liveEvalBar,
        });
      } catch {
        // non-fatal preference sync failure
      }

      // Sync browser IANA timezone on first login if still UTC.
      try {
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
        if (tz && me.user.timezone === 'UTC' && tz !== 'UTC') {
          void get().syncProfilePatch({ timezone: tz });
        }
      } catch {
        // ignore Intl failure
      }
    } catch {
      // Backend offline or not started: continue smoothly in Guest mode.
      clearCsrfToken();
      set({
        status: 'guest',
        backendAvailable: false,
        googleEnabled: false,
        user: null,
      });
    }
  },

  loginWithGoogle: (redirect) => {
    const target = redirect ?? window.location.pathname + window.location.search;
    window.location.assign(`/api/v1/auth/oauth/google/start?redirect=${encodeURIComponent(target)}`);
  },

  logout: async () => {
    try {
      await apiFetch<void>('/auth/logout', { method: 'POST' });
    } finally {
      clearCsrfToken();
      set({ status: 'guest', user: null, promptLocalImport: false });
      await useStore.getState().resetToLocal();
    }
  },

  logoutAll: async () => {
    try {
      await apiFetch<void>('/auth/logout-all', { method: 'POST' });
    } finally {
      clearCsrfToken();
      set({ status: 'guest', user: null, promptLocalImport: false });
      await useStore.getState().resetToLocal();
    }
  },

  clearAuthError: () => set({ authError: null }),

  dismissLocalImport: () => set({ promptLocalImport: false }),

  importLocalData: async () => {
    if (get().importingLocal || get().status !== 'authenticated') return null;
    set({ importingLocal: true, importError: null });
    try {
      const [player, games, attempts, activity, lessons, srs, awards, customOpenings, chesscom, lichess] = await Promise.all([
        kvGet<Player>('player'),
        allGames(),
        allAttempts(),
        kvGet<Activity>('activity'),
        kvGet<Record<string, LessonState>>('lessons'),
        kvGet<Record<string, Card>>('srs'),
        kvGet<Record<string, string>>('awards'),
        kvGet<OpeningDef[]>('customOpenings'),
        kvGet<Connection | null>(connectionKey),
        kvGet<Connection | null>(lichessConnectionKey),
      ]);
      const p = usePrefs.getState();
      const summary = await apiFetch<ImportSummary>('/me/import-local', {
        method: 'POST',
        bodyJson: {
          player,
          preferences: {
            difficulty: player?.settings.difficulty,
            sound: player?.settings.sound,
            theme: p.theme,
            board: p.board,
            faces: p.faces,
            animate: p.animate,
            puzzleFx: p.puzzleFx,
            liveReview: p.liveReview,
            liveBadges: p.liveBadges,
            liveTips: p.liveTips,
            liveEvalBar: p.liveEvalBar,
            repertoireTiers: collectLocalRepertoireTiers(),
          },
          games,
          attempts,
          activity,
          lessons,
          srs,
          awards,
          customOpenings,
          chesscom: chesscom ?? undefined,
          lichess: lichess ?? undefined,
        },
      });
      const curUser = get().user;
      set({
        importingLocal: false,
        promptLocalImport: false,
        importSummary: summary,
        user: curUser ? { ...curUser, localImportedAt: summary.importedAt } : null,
      });
      await useStore.getState().hydrateFromRemote().catch(() => {});
      return summary;
    } catch (err) {
      set({
        importingLocal: false,
        importError: err instanceof Error ? err.message : 'import_failed',
      });
      return null;
    }
  },

  syncProfilePatch: async (patch) => {
    if (get().status !== 'authenticated') return;
    try {
      const updated = await apiFetch<AuthUser>('/me/profile', {
        method: 'PATCH',
        bodyJson: patch,
      });
      const cur = get().user;
      if (cur) {
        set({
          user: {
            ...cur,
            displayName: updated.displayName ?? cur.displayName,
            locale: updated.locale ?? cur.locale,
            timezone: updated.timezone ?? cur.timezone,
          },
        });
      }
    } catch {
      // non-fatal background sync error
    }
  },

  syncPrefsPatch: async (patch) => {
    if (get().status !== 'authenticated') return;
    try {
      await apiFetch('/me/preferences', {
        method: 'PATCH',
        bodyJson: patch,
      });
    } catch {
      // non-fatal background sync error
    }
  },
}));
