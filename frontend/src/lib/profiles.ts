// Public profiles: find a player by username. The server leaves out whatever the owner hides.
import { apiFetch } from './api';

export const SECTIONS = ['photo', 'ratings', 'games', 'puzzles', 'streak', 'awards'] as const;
export type Section = (typeof SECTIONS)[number];

export interface ProfileSettings { username: string; show: Record<Section, boolean> }
export interface ProfileSummary { username: string; displayName: string; avatarUrl?: string }
interface PublicRating { value: number; rd: number; best: number }
/** A null section is hidden by its owner. */
export interface PublicProfile extends ProfileSummary {
  memberSince: string; isMe: boolean;
  ratings: { rapid: PublicRating; puzzle: PublicRating } | null;
  games: { wins: number; draws: number; losses: number } | null;
  puzzles: { solved: number; daily?: Record<string, number> } | null;
  streak: { current: number; best: number } | null;
  awards: Record<string, string> | null;
}

export const USERNAME_RE = /^[a-z0-9_]{3,20}$/;
export const cleanUsername = (raw: string) => raw.trim().replace(/^@/, '').toLowerCase();

export const loadProfileSettings = () => apiFetch<ProfileSettings>('/profiles/me');
export const saveProfileSettings = (s: ProfileSettings) => apiFetch<ProfileSettings>('/profiles/me', { method: 'PUT', bodyJson: s });
export const searchProfiles = (q: string) =>
  apiFetch<{ profiles: ProfileSummary[] }>(`/profiles/search?q=${encodeURIComponent(q)}`).then((r) => r.profiles);
export const loadProfile = (username: string) => apiFetch<PublicProfile>(`/profiles/u/${encodeURIComponent(username)}`);
