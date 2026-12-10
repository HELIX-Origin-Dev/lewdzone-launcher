import { safeStorage } from 'electron';
import fsp from 'fs/promises';
import path from 'path';
import type { HostVaultSummary } from '../../shared/types';
import { getStandardAppDirs } from './store';

export type VaultCredentialKey =
  | 'pixeldrainApiKey'
  | 'gofileToken'
  | 'fileknotCookie'
  | 'transfazeCookie';

type VaultData = Partial<Record<VaultCredentialKey, string>>;

let cachedVault: VaultData | null = null;
let loadPromise: Promise<VaultData> | null = null;
let writeQueue: Promise<void> = Promise.resolve();

function vaultFilePath(): string {
  return path.join(getStandardAppDirs().configDir, 'host-vault.bin');
}

function canEncrypt(): boolean {
  try {
    return Boolean(
      safeStorage &&
        typeof safeStorage.isEncryptionAvailable === 'function' &&
        safeStorage.isEncryptionAvailable()
    );
  } catch {
    return false;
  }
}

async function ensureVaultLoaded(): Promise<VaultData> {
  if (cachedVault) return cachedVault;
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    if (!canEncrypt()) {
      cachedVault = {};
      return cachedVault;
    }
    const file = vaultFilePath();
    try {
      const encrypted = await fsp.readFile(file);
      const decrypted = safeStorage.decryptString(encrypted);
      cachedVault = JSON.parse(decrypted) as VaultData;
    } catch {
      cachedVault = {};
    }
    return cachedVault;
  })();

  try {
    return await loadPromise;
  } finally {
    loadPromise = null;
  }
}

export async function initCredentialsVault(): Promise<void> {
  await ensureVaultLoaded();
}

function scheduleVaultSave(data: VaultData): Promise<void> {
  if (!canEncrypt()) {
    return Promise.reject(
      new Error('OS credential encryption (safeStorage) is unavailable on this system.')
    );
  }
  const encrypted = safeStorage.encryptString(JSON.stringify(data));
  cachedVault = data;

  const job = async () => {
    const file = vaultFilePath();
    await fsp.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
    const tmp = `${file}.tmp`;
    await fsp.writeFile(tmp, encrypted, { mode: 0o600 });
    if (process.platform !== 'win32') {
      await fsp.chmod(tmp, 0o600).catch(() => undefined);
    }
    await fsp.rename(tmp, file);
  };

  const next = writeQueue.then(job, job);
  writeQueue = next.catch(() => undefined);
  return next;
}

export async function flushCredentialsVault(): Promise<void> {
  await writeQueue;
}

export async function getHostVaultSummary(): Promise<HostVaultSummary> {
  const data = await ensureVaultLoaded();
  return {
    encryptionAvailable: canEncrypt(),
    configuredHosts: {
      pixeldrainApiKey: Boolean(data.pixeldrainApiKey),
      gofileToken: Boolean(data.gofileToken),
      fileknotCookie: Boolean(data.fileknotCookie),
      transfazeCookie: Boolean(data.transfazeCookie),
    },
  };
}

export async function getVaultCredential(key: VaultCredentialKey): Promise<string | undefined> {
  const data = await ensureVaultLoaded();
  return data[key];
}

export async function setVaultCredential(
  key: VaultCredentialKey,
  value: string
): Promise<HostVaultSummary> {
  const trimmed = value.trim();
  const data = { ...(await ensureVaultLoaded()) };
  if (!trimmed) delete data[key];
  else data[key] = trimmed;
  await scheduleVaultSave(data);
  return getHostVaultSummary();
}

export async function clearVaultCredential(key: VaultCredentialKey): Promise<HostVaultSummary> {
  const data = { ...(await ensureVaultLoaded()) };
  delete data[key];
  if (canEncrypt()) await scheduleVaultSave(data);
  else cachedVault = data;
  return getHostVaultSummary();
}
