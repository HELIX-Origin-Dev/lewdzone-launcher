import { safeStorage } from 'electron';
import fs from 'fs';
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

function vaultFilePath(): string {
  return path.join(getStandardAppDirs().configDir, 'host-vault.bin');
}

function canEncrypt(): boolean {
  try {
    return Boolean(safeStorage && typeof safeStorage.isEncryptionAvailable === 'function' && safeStorage.isEncryptionAvailable());
  } catch {
    return false;
  }
}

function loadVault(): VaultData {
  if (cachedVault) return cachedVault;
  if (!canEncrypt()) {
    cachedVault = {};
    return cachedVault;
  }
  const file = vaultFilePath();
  if (!fs.existsSync(file)) {
    cachedVault = {};
    return cachedVault;
  }
  try {
    const encrypted = fs.readFileSync(file);
    const decrypted = safeStorage.decryptString(encrypted);
    cachedVault = JSON.parse(decrypted) as VaultData;
  } catch {
    cachedVault = {};
  }
  return cachedVault;
}

function saveVault(data: VaultData): void {
  if (!canEncrypt()) {
    throw new Error('OS credential encryption (safeStorage) is unavailable on this system.');
  }
  const file = vaultFilePath();
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const encrypted = safeStorage.encryptString(JSON.stringify(data));
  fs.writeFileSync(file, encrypted, { mode: 0o600 });
  if (process.platform !== 'win32') {
    try {
      fs.chmodSync(file, 0o600);
    } catch {
      // ignore on filesystems that don't support POSIX chmod
    }
  }
  cachedVault = data;
}

export function getHostVaultSummary(): HostVaultSummary {
  const data = loadVault();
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

export function getVaultCredential(key: VaultCredentialKey): string | undefined {
  return loadVault()[key];
}

export function setVaultCredential(key: VaultCredentialKey, value: string): HostVaultSummary {
  const trimmed = value.trim();
  const data = { ...loadVault() };
  if (!trimmed) delete data[key];
  else data[key] = trimmed;
  saveVault(data);
  return getHostVaultSummary();
}

export function clearVaultCredential(key: VaultCredentialKey): HostVaultSummary {
  const data = { ...loadVault() };
  delete data[key];
  if (canEncrypt()) saveVault(data);
  else cachedVault = data;
  return getHostVaultSummary();
}
