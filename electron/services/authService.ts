import { BrowserWindow, safeStorage, session, type Session } from 'electron';
import fsp from 'fs/promises';
import path from 'path';
import type {
  GameSummary,
  LewdZoneAuthState,
  LewdZoneGameUserState,
  LewdZoneUserProfile,
} from '../../shared/types';
import { LEWDZONE_BASE_URL, parseProfileCollectionHtml } from '../../shared/lewdzoneParser';
import { attachAdBlockerToSession } from './adblocker';
import { USER_AGENT } from './httpUtils';
import { hardenSessionPermissions } from './security';
import { getStandardAppDirs } from './store';

export const LZ_PARTITION = 'persist:lz';

const OAUTH_ALLOWED_HOSTS = [
  'lewdzone.com',
  'accounts.google.com',
  'apis.google.com',
  'oauth2.googleapis.com',
  'myaccount.google.com',
  'gds.google.com',
  'accounts.youtube.com',
];

interface AuthVaultHint {
  lastIdentifier?: string;
}

const listeners = new Set<(state: LewdZoneAuthState) => void>();
let cachedState: LewdZoneAuthState = { isAuthenticated: false, user: null };
let sessionInitialized = false;
let appIconPath: string | undefined;
let onAuthChangedCallback: (() => void) | undefined;

function emitState(): void {
  const snapshot: LewdZoneAuthState = {
    isAuthenticated: cachedState.isAuthenticated,
    user: cachedState.user ? { ...cachedState.user } : null,
  };
  for (const cb of listeners) cb(snapshot);
}

function isOAuthAllowedUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    const host = u.hostname.toLowerCase();
    return OAUTH_ALLOWED_HOSTS.some((d) => host === d || host.endsWith(`.${d}`));
  } catch {
    return false;
  }
}

function hintFilePath(): string {
  return path.join(getStandardAppDirs().configDir, 'lz-account-hint.json');
}

async function saveAccountHint(hint: AuthVaultHint): Promise<void> {
  try {
    const file = hintFilePath();
    await fsp.mkdir(path.dirname(file), { recursive: true });
    const raw = JSON.stringify(hint);
    const payload = safeStorage.isEncryptionAvailable()
      ? { encrypted: true, data: safeStorage.encryptString(raw).toString('base64') }
      : { encrypted: false, data: Buffer.from(raw, 'utf8').toString('base64') };
    await fsp.writeFile(file, JSON.stringify(payload, null, 2), 'utf8');
  } catch {
    // non-fatal
  }
}

export function setAuthServiceContext(opts: {
  iconPath?: string;
  onSessionChanged?: () => void;
}): void {
  if (opts.iconPath) appIconPath = opts.iconPath;
  if (opts.onSessionChanged) onAuthChangedCallback = opts.onSessionChanged;
}

export function getAuthSession(): Session {
  const sess = session.fromPartition(LZ_PARTITION);
  if (!sessionInitialized) {
    sessionInitialized = true;
    sess.setUserAgent(USER_AGENT);
    hardenSessionPermissions(sess);
    attachAdBlockerToSession(sess);
  }
  return sess;
}

export function onAuthStateChanged(cb: (state: LewdZoneAuthState) => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function getAuthState(): LewdZoneAuthState {
  return {
    isAuthenticated: cachedState.isAuthenticated,
    user: cachedState.user ? { ...cachedState.user } : null,
  };
}

export async function fetchWithLzSession(url: string, init?: RequestInit): Promise<Response> {
  const sess = getAuthSession();
  const headers = new Headers(init?.headers || {});
  if (!headers.has('User-Agent')) headers.set('User-Agent', USER_AGENT);
  if (!headers.has('Accept-Language')) headers.set('Accept-Language', 'en-US,en;q=0.9');
  if (!headers.has('Referer')) headers.set('Referer', `${LEWDZONE_BASE_URL}/`);

  return sess.fetch(url, {
    ...init,
    signal: init?.signal ?? AbortSignal.timeout(25_000),
    headers,
  });
}

export async function refreshAuthState(): Promise<LewdZoneAuthState> {
  const prevAuth = cachedState.isAuthenticated;
  const prevId = cachedState.user?.id || '';
  try {
    const res = await fetchWithLzSession(`${LEWDZONE_BASE_URL}/api/auth/session`, {
      headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
    });
    if (!res.ok) {
      return getAuthState();
    }
    const payload = (await res.json()) as {
      user?: {
        id?: string | number;
        name?: string | null;
        email?: string | null;
        image?: string | null;
      };
    } | null;

    if (payload?.user && (payload.user.id || payload.user.email || payload.user.name)) {
      const user: LewdZoneUserProfile = {
        id: String(payload.user.id || payload.user.email || payload.user.name),
        name: String(payload.user.name || payload.user.email || 'LewdZone Member'),
        email: payload.user.email ? String(payload.user.email) : undefined,
        image: payload.user.image ? String(payload.user.image) : undefined,
        profileUrl: `${LEWDZONE_BASE_URL}/profile/`,
      };
      cachedState = { isAuthenticated: true, user };
    } else {
      cachedState = { isAuthenticated: false, user: null };
    }
  } catch {
    return getAuthState();
  }

  if (prevAuth !== cachedState.isAuthenticated || prevId !== (cachedState.user?.id || '')) {
    onAuthChangedCallback?.();
  }
  emitState();
  return getAuthState();
}

export async function loginWithCredentials(
  emailOrUsername: string,
  password: string
): Promise<LewdZoneAuthState> {
  const identifier = emailOrUsername.trim();
  if (!identifier || !password) {
    throw new Error('Username/email and password are required.');
  }

  const csrfRes = await fetchWithLzSession(`${LEWDZONE_BASE_URL}/api/auth/csrf`, {
    headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
  });
  if (!csrfRes.ok) {
    throw new Error(`Could not start sign-in (HTTP ${csrfRes.status}).`);
  }
  const csrfJson = (await csrfRes.json()) as { csrfToken?: string };
  const csrfToken = csrfJson?.csrfToken || '';
  if (!csrfToken) {
    throw new Error('LewdZone did not provide a sign-in CSRF token.');
  }

  const form = new URLSearchParams({
    email: identifier,
    password,
    csrfToken,
    callbackUrl: `${LEWDZONE_BASE_URL}/`,
    json: 'true',
  });

  const postRes = await fetchWithLzSession(`${LEWDZONE_BASE_URL}/api/auth/callback/credentials`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'X-Auth-Return-Redirect': '1',
      Origin: LEWDZONE_BASE_URL,
      Referer: `${LEWDZONE_BASE_URL}/login/`,
    },
    body: form.toString(),
  });

  const bodyText = await postRes.text();
  let redirectUrl = '';
  try {
    const parsed = JSON.parse(bodyText) as { url?: string };
    redirectUrl = parsed?.url || '';
  } catch {
    redirectUrl = postRes.url || '';
  }

  if (redirectUrl) {
    try {
      const u = new URL(redirectUrl, LEWDZONE_BASE_URL);
      const errCode = u.searchParams.get('error');
      if (errCode) {
        if (errCode === 'CredentialsSignin') {
          throw new Error('Invalid email/username or password.');
        }
        throw new Error(`Sign-in failed (${errCode}). Try Safe Browser Sign-In.`);
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('Sign-in') || err instanceof Error && err.message.includes('Invalid')) {
        throw err;
      }
    }
  }

  const nextState = await refreshAuthState();
  if (!nextState.isAuthenticated) {
    throw new Error('Invalid credentials or verification required. Try Safe Browser Sign-In.');
  }

  await saveAccountHint({ lastIdentifier: identifier });
  return nextState;
}

export async function openAuthWindow(parent: BrowserWindow | null): Promise<LewdZoneAuthState> {
  const sess = getAuthSession();

  await new Promise<void>((resolve) => {
    const win = new BrowserWindow({
      width: 540,
      height: 720,
      parent: parent || undefined,
      modal: Boolean(parent),
      title: 'Sign In to LewdZone — LZ Launcher',
      icon: appIconPath,
      autoHideMenuBar: true,
      backgroundColor: '#09090d',
      webPreferences: {
        partition: LZ_PARTITION,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
        allowRunningInsecureContent: false,
      },
    });

    // Generic Chrome UA ensures Google OAuth does not block sign-in as an embedded Electron frame
    win.webContents.setUserAgent(USER_AGENT);

    // Allow Google OAuth / LewdZone auth popups in-window; deny all ads or unrelated popups
    win.webContents.setWindowOpenHandler(({ url }) => {
      if (url && isOAuthAllowedUrl(url)) {
        void win.loadURL(url, { userAgent: USER_AGENT });
      }
      return { action: 'deny' };
    });

    win.webContents.on('will-navigate', (event, navUrl) => {
      if (!isOAuthAllowedUrl(navUrl)) {
        event.preventDefault();
      }
    });

    let settled = false;
    const finish = () => {
      if (!settled) {
        settled = true;
        if (!win.isDestroyed()) win.close();
        resolve();
      }
    };

    const checkSession = async () => {
      if (settled || win.isDestroyed()) return;
      try {
        const curUrl = win.webContents.getURL();
        if (
          curUrl.startsWith(LEWDZONE_BASE_URL) &&
          !curUrl.includes('/login') &&
          !curUrl.includes('/register') &&
          !curUrl.includes('/api/auth/signin')
        ) {
          const state = await refreshAuthState();
          if (state.isAuthenticated) {
            finish();
          }
        }
      } catch {
        // ignore transient checks
      }
    };

    win.webContents.on('did-finish-load', () => {
      void checkSession();
    });

    win.on('closed', () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    });

    // Ensure session uses generic Chrome UA before loading login page
    sess.setUserAgent(USER_AGENT);
    void win.loadURL(`${LEWDZONE_BASE_URL}/login/`, { userAgent: USER_AGENT });
  });

  return refreshAuthState();
}

export async function logoutLewdZone(): Promise<LewdZoneAuthState> {
  try {
    const csrfRes = await fetchWithLzSession(`${LEWDZONE_BASE_URL}/api/auth/csrf`, {
      headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
    });
    const csrfJson = (await csrfRes.json().catch(() => ({}))) as { csrfToken?: string };
    if (csrfJson?.csrfToken) {
      await fetchWithLzSession(`${LEWDZONE_BASE_URL}/api/auth/signout`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Origin: LEWDZONE_BASE_URL,
          Referer: `${LEWDZONE_BASE_URL}/`,
        },
        body: new URLSearchParams({
          csrfToken: csrfJson.csrfToken,
          callbackUrl: `${LEWDZONE_BASE_URL}/`,
          json: 'true',
        }).toString(),
      });
    }
  } catch {
    // ignore remote signout errors; clear local session below
  }

  await getAuthSession().clearStorageData({ storages: ['cookies'] });
  cachedState = { isAuthenticated: false, user: null };
  onAuthChangedCallback?.();
  emitState();
  return getAuthState();
}

export async function fetchRemoteGameStates(gameIds: number[]): Promise<LewdZoneGameUserState> {
  const cleanIds = [...new Set(gameIds.filter((n) => Number.isFinite(n) && n > 0))];
  if (cleanIds.length === 0 || !cachedState.isAuthenticated) {
    return { favorites: {}, shelves: {} };
  }

  try {
    const res = await fetchWithLzSession(
      `${LEWDZONE_BASE_URL}/api/user/game-state?ids=${cleanIds.join(',')}`,
      { headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' } }
    );
    if (!res.ok) return { favorites: {}, shelves: {} };
    const data = (await res.json()) as {
      favorites?: number[];
      shelves?: Record<string, string>;
    };
    const favorites: Record<number, boolean> = {};
    for (const id of data.favorites || []) {
      favorites[Number(id)] = true;
    }
    const shelves: Record<number, string> = {};
    for (const [k, v] of Object.entries(data.shelves || {})) {
      shelves[Number(k)] = String(v);
    }
    return { favorites, shelves };
  } catch {
    return { favorites: {}, shelves: {} };
  }
}

export async function toggleRemoteFavorite(
  gameId: number
): Promise<{ ok: boolean; isFavorited: boolean }> {
  if (!cachedState.isAuthenticated) {
    throw new Error('Sign in to your LewdZone account to manage remote favorites.');
  }
  const res = await fetchWithLzSession(`${LEWDZONE_BASE_URL}/api/favorites/toggle`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: LEWDZONE_BASE_URL,
    },
    body: JSON.stringify({ game_id: gameId }),
  });
  if (!res.ok) {
    throw new Error(`LewdZone favorites API returned HTTP ${res.status}.`);
  }
  const json = (await res.json()) as { is_favorited?: boolean };
  return { ok: true, isFavorited: Boolean(json?.is_favorited) };
}

export async function fetchProfileCollection(
  kind: 'favorites' | 'library'
): Promise<GameSummary[]> {
  if (!cachedState.isAuthenticated) {
    return [];
  }
  const res = await fetchWithLzSession(`${LEWDZONE_BASE_URL}/profile/${kind}/`, {
    headers: {
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Cache-Control': 'no-cache',
    },
  });
  if (!res.ok) {
    throw new Error(`Failed to load LewdZone profile ${kind} (HTTP ${res.status}).`);
  }
  const html = await res.text();
  return parseProfileCollectionHtml(html);
}
