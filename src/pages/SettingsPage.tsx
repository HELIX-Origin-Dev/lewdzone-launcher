import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowDown,
  ArrowUp,
  Bell,
  ExternalLink,
  FolderCog,
  KeyRound,
  Lock,
  LogOut,
  MessageSquare,
  Palette,
  RefreshCw,
  RotateCcw,
  Server,
  ShieldCheck,
  Sliders,
  Trash2,
  UserCheck,
} from 'lucide-react';
import type { AccentPreset, HostVaultSummary, PlatformFilter, SevenZipStatus, ToolDownloadProgress } from '@shared/types';
import { formatBytes } from '@shared/format';
import { DEFAULT_MIRROR_PRIORITY, getHostMeta } from '@shared/hosts';
import { LAUNCHER_ISSUES_URL, LEWDZONE_DISCORD_DISCLAIMER } from '@shared/links';
import { useLauncher } from '@/context/LauncherContext';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { DiscordButton } from '@/components/ui/DiscordButton';
import { SessionTokenSignIn } from '@/components/SessionTokenSignIn';
import styles from './SettingsPage.module.scss';

type VaultKey = 'pixeldrainApiKey' | 'gofileToken' | 'fileknotCookie' | 'transfazeCookie';

const VAULT_FIELDS: { key: VaultKey; label: string; hint: string; placeholder: string }[] = [
  {
    key: 'pixeldrainApiKey',
    label: 'Pixeldrain API Key',
    hint: 'Removes free 6 GB/day throttle if you have a Pixeldrain Pro key.',
    placeholder: 'Paste Pixeldrain API key...',
  },
  {
    key: 'gofileToken',
    label: 'Gofile Account Token',
    hint: 'Optional personal Gofile token (otherwise anonymous guest sessions are used).',
    placeholder: 'Paste Gofile token...',
  },
  {
    key: 'fileknotCookie',
    label: 'FileKnot Session Cookie',
    hint: 'Optional Cookie header for FileKnot Premium instant downloads.',
    placeholder: 'filehost=...',
  },
  {
    key: 'transfazeCookie',
    label: 'Transfaze Session Cookie',
    hint: 'Optional Cookie header for Transfaze Premium instant downloads.',
    placeholder: 'xfss=...',
  },
];

const SPEED_OPTIONS = [
  { kbps: 0, label: 'Unlimited' },
  { kbps: 1024, label: '1 MB/s' },
  { kbps: 2560, label: '2.5 MB/s' },
  { kbps: 5120, label: '5 MB/s' },
  { kbps: 10240, label: '10 MB/s' },
  { kbps: 25600, label: '25 MB/s' },
  { kbps: 51200, label: '50 MB/s' },
];

const ACCENT_PRESETS: { id: AccentPreset; label: string; color: string }[] = [
  { id: 'crimson', label: 'Crimson', color: '#f43f5e' },
  { id: 'cyan', label: 'LZ Cyan', color: '#22b8cf' },
  { id: 'violet', label: 'Violet', color: '#a855f7' },
  { id: 'emerald', label: 'Emerald', color: '#10b981' },
  { id: 'amber', label: 'Amber', color: '#f59e0b' },
];

export const SettingsPage: React.FC = () => {
  const {
    settings,
    updateSettings,
    adblockStats,
    authState,
    loginWithCredentials,
    logoutAccount,
    refreshAuth,
    catalogTags,
    refreshCatalogTags,
    notify,
  } = useLauncher();
  const [vault, setVault] = useState<HostVaultSummary | null>(null);
  const [vaultDrafts, setVaultDrafts] = useState<Partial<Record<VaultKey, string>>>({});
  const [pinDraft, setPinDraft] = useState('');
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [sevenZipStatus, setSevenZipStatus] = useState<SevenZipStatus | null>(null);
  const [sevenZipBusy, setSevenZipBusy] = useState(false);
  const [sevenZipProgress, setSevenZipProgress] = useState<ToolDownloadProgress | null>(null);

  useEffect(() => {
    window.lz.vault
      .getSummary()
      .then(setVault)
      .catch(() => setVault(null));
    let alive = true;
    void window.lz.tools
      .getSevenZipStatus()
      .then((s) => alive && setSevenZipStatus(s))
      .catch(() => {});
    const unsubscribe = window.lz.tools.onSevenZipProgress((p) => setSevenZipProgress(p));
    return () => {
      alive = false;
      unsubscribe();
    };
  }, []);

  const downloadSevenZip = async () => {
    if (sevenZipBusy) return;
    setSevenZipBusy(true);
    setSevenZipProgress(null);
    try {
      const status = await window.lz.tools.downloadSevenZip();
      setSevenZipStatus(status);
      notify('Full 7-Zip installed', 'success');
    } catch (err: any) {
      notify(err?.message || 'Failed to download 7-Zip', 'danger');
    } finally {
      setSevenZipBusy(false);
    }
  };

  const sevenZipProgressText = (): string | null => {
    if (!sevenZipProgress || !sevenZipBusy) return null;
    if (sevenZipProgress.phase === 'download') {
      return sevenZipProgress.totalBytes
        ? `Downloading… ${formatBytes(sevenZipProgress.receivedBytes)} / ${formatBytes(sevenZipProgress.totalBytes)}`
        : `Downloading… ${formatBytes(sevenZipProgress.receivedBytes)}`;
    }
    if (sevenZipProgress.phase === 'extract') return 'Extracting…';
    return null;
  };

  if (!settings) return null;

  const moveHost = (idx: number, delta: -1 | 1) => {
    const next = [...settings.mirrorPriority];
    const target = idx + delta;
    if (target < 0 || target >= next.length) return;
    [next[idx], next[target]] = [next[target], next[idx]];
    void updateSettings({ mirrorPriority: next });
  };

  const toggleExcludedTag = (slug: string) => {
    const cur = settings.globalExcludedTags || [];
    const next = cur.includes(slug) ? cur.filter((t) => t !== slug) : [...cur, slug];
    void updateSettings({ globalExcludedTags: next });
  };

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1>Settings</h1>
        <p>Configure your LewdZone profile, game storage, Smart Install mirror ranking, AdShield, and default content filters.</p>
      </div>

      <section className={styles.card}>
        <h2>
          <Archive size={16} /> Optional Tools
        </h2>
        <div className={styles.row}>
          <div className={styles.rowInfo}>
            <strong>7-Zip (full)</strong>
            <span>
              {!sevenZipStatus
                ? 'Checking…'
                : sevenZipStatus.available
                  ? `Installed${sevenZipStatus.version ? ` v${sevenZipStatus.version}` : ''} (${
                      sevenZipStatus.source === 'managed' ? 'app-managed download' : 'system install'
                    }) — preferred extractor with full RAR/format support.`
                  : 'Not installed — game archives extract with the bundled 7za (limited formats, no RAR decoding). Download the official portable build to enable full archive support.'}
              {sevenZipProgressText() ? ` ${sevenZipProgressText()}` : ''}
            </span>
          </div>
          <div className={styles.communityActions}>
            {sevenZipStatus && !sevenZipStatus.available && (
              <Button variant="secondary" size="sm" disabled={sevenZipBusy} onClick={() => void downloadSevenZip()}>
                {sevenZipBusy ? 'Working…' : 'Download 7-Zip'}
              </Button>
            )}
          </div>
        </div>
      </section>

      <section className={styles.card}>
        <h2>
          <UserCheck size={16} /> LewdZone Account &amp; Profile
        </h2>

        {authState.isAuthenticated && authState.user ? (
          <>
            <div className={styles.row}>
              <div className={styles.rowInfo}>
                <strong style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {authState.user.name}
                  <Badge tone="success">Signed In</Badge>
                </strong>
                <span>
                  {authState.user.email
                    ? `${authState.user.email} — All community host mirrors (Pixeldrain, Gofile, MEGA, Buzzheavier, etc.) and favorite syncing are unlocked.`
                    : 'Community host mirrors and remote favorite syncing are unlocked.'}
                </span>
              </div>
              <div className={styles.communityActions}>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void window.lz.window.openExternal(authState.user!.profileUrl)}
                >
                  <ExternalLink size={13} /> Open Web Profile
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={authBusy}
                  onClick={async () => {
                    setAuthBusy(true);
                    try {
                      await refreshAuth();
                      notify('Refreshed LewdZone session', 'success');
                    } finally {
                      setAuthBusy(false);
                    }
                  }}
                >
                  <RotateCcw size={13} /> Refresh
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  disabled={authBusy}
                  onClick={async () => {
                    setAuthBusy(true);
                    try {
                      await logoutAccount();
                    } finally {
                      setAuthBusy(false);
                    }
                  }}
                >
                  <LogOut size={13} /> Sign Out
                </Button>
              </div>
            </div>
          </>
        ) : (
          <>
            <div className={styles.row}>
              <div className={styles.rowInfo}>
                <strong>Sign In to LewdZone</strong>
                <span>
                  Unlock community download hosts (Pixeldrain, Gofile, MEGA, Buzzheavier, AkiraBox, DataNodes) and sync your LewdZone favorites.
                </span>
              </div>
            </div>

            <form
              className={styles.row}
              onSubmit={async (e) => {
                e.preventDefault();
                if (!loginIdentifier.trim() || !loginPassword) return;
                setAuthBusy(true);
                try {
                  await loginWithCredentials(loginIdentifier, loginPassword);
                  setLoginPassword('');
                } catch (err: any) {
                  notify(err?.message || 'Sign-in failed', 'danger');
                } finally {
                  setAuthBusy(false);
                }
              }}
            >
              <div className={styles.rowInfo}>
                <strong>Username or Email and Password</strong>
                <span>Use your LewdZone username or email address and password.</span>
              </div>
              <div className={styles.vaultInputRow}>
                <input
                  type="text"
                  placeholder="Email or username"
                  value={loginIdentifier}
                  onChange={(e) => setLoginIdentifier(e.target.value)}
                  disabled={authBusy}
                />
                <input
                  type="password"
                  placeholder="Password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  disabled={authBusy}
                />
                <Button
                  type="submit"
                  variant="secondary"
                  size="sm"
                  disabled={authBusy || !loginIdentifier.trim() || !loginPassword}
                >
                  Sign In
                </Button>
              </div>
            </form>

            <SessionTokenSignIn />
          </>
        )}
      </section>

      <section className={styles.card}>
        <h2>
          <FolderCog size={16} /> Storage &amp; Extraction
        </h2>

        <div className={styles.row}>
          <div className={styles.rowInfo}>
            <strong>Game Library Directory</strong>
            <span>Where extracted games are installed and launched from.</span>
          </div>
          <div className={styles.pathBox}>
            <code title={settings.libraryDir}>{settings.libraryDir}</code>
            <Button
              variant="secondary"
              size="sm"
              onClick={async () => {
                const picked = await window.lz.window.pickDirectory();
                if (picked) {
                  await updateSettings({ libraryDir: picked });
                  notify('Library directory updated', 'success');
                }
              }}
            >
              Change
            </Button>
          </div>
        </div>

        <div className={styles.row}>
          <div className={styles.rowInfo}>
            <strong>Downloads Staging Directory</strong>
            <span>Temporary location for archives while downloading and verifying.</span>
          </div>
          <div className={styles.pathBox}>
            <code title={settings.downloadsDir}>{settings.downloadsDir}</code>
            <Button
              variant="secondary"
              size="sm"
              onClick={async () => {
                const picked = await window.lz.window.pickDirectory();
                if (picked) {
                  await updateSettings({ downloadsDir: picked });
                  notify('Downloads directory updated', 'success');
                }
              }}
            >
              Change
            </Button>
          </div>
        </div>

        <div className={styles.row}>
          <div className={styles.rowInfo}>
            <strong>Auto-Delete Archives After Extraction</strong>
            <span>Free disk space automatically once a game is extracted into your Library.</span>
          </div>
          <Button
            variant={settings.autoDeleteArchives ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => updateSettings({ autoDeleteArchives: !settings.autoDeleteArchives })}
          >
            {settings.autoDeleteArchives ? 'Enabled' : 'Disabled'}
          </Button>
        </div>

        <div className={styles.row}>
          <div className={styles.rowInfo}>
            <strong>Max Concurrent Downloads</strong>
            <span>Number of games downloaded simultaneously; extra installs wait cleanly in the queue.</span>
          </div>
          <select
            className={styles.select}
            value={settings.maxConcurrentDownloads || 2}
            onChange={(e) => updateSettings({ maxConcurrentDownloads: Number(e.target.value) })}
          >
            {[1, 2, 3, 4].map((n) => (
              <option key={n} value={n}>
                {n} concurrent
              </option>
            ))}
          </select>
        </div>

        <div className={styles.row}>
          <div className={styles.rowInfo}>
            <strong>Download Bandwidth Limit</strong>
            <span>Throttle download speed dynamically (takes effect immediately mid-download).</span>
          </div>
          <select
            className={styles.select}
            value={settings.speedLimitKBps || 0}
            onChange={(e) => updateSettings({ speedLimitKBps: Number(e.target.value) })}
          >
            {SPEED_OPTIONS.map((opt) => (
              <option key={opt.kbps} value={opt.kbps}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className={styles.row}>
          <div className={styles.rowInfo}>
            <strong>Default Storefront Platform</strong>
            <span>Pre-selected OS filter when browsing the catalog.</span>
          </div>
          <select
            className={styles.select}
            value={settings.defaultPlatform}
            onChange={(e) =>
              updateSettings({ defaultPlatform: e.target.value as PlatformFilter })
            }
          >
            <option value="PC">Windows</option>
            <option value="Mac">macOS</option>
            <option value="Linux">Linux</option>
            <option value="Android">Android</option>
            <option value="All">All Platforms</option>
          </select>
        </div>
      </section>

      <section className={styles.card}>
        <h2>
          <Palette size={16} /> Appearance, Tray &amp; Privacy
        </h2>

        <div className={styles.row}>
          <div className={styles.rowInfo}>
            <strong>Theme Accent Preset</strong>
            <span>Applies instantly across buttons, active navigation, and progress indicators.</span>
          </div>
          <div className={styles.swatches}>
            {ACCENT_PRESETS.map((preset) => (
              <button
                key={preset.id}
                className={`${styles.swatch} ${
                  (settings.accentPreset || 'crimson') === preset.id ? styles.swatchActive : ''
                }`}
                onClick={() => updateSettings({ accentPreset: preset.id })}
              >
                <span className={styles.swatchDot} style={{ background: preset.color }} />
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div className={styles.row}>
          <div className={styles.rowInfo}>
            <strong>Minimize to System Tray</strong>
            <span>Keep downloads running silently in the system tray when closing the window.</span>
          </div>
          <Button
            variant={settings.minimizeToTray ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => updateSettings({ minimizeToTray: !settings.minimizeToTray })}
          >
            {settings.minimizeToTray ? 'Enabled' : 'Disabled'}
          </Button>
        </div>

        <div className={styles.row}>
          <div className={styles.rowInfo}>
            <strong>
              <Bell size={13} style={{ verticalAlign: -2, marginRight: 5 }} />
              Desktop Install Notifications
            </strong>
            <span>Show a native OS notification whenever a game finishes downloading and extracting.</span>
          </div>
          <Button
            variant={settings.desktopNotifications ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => updateSettings({ desktopNotifications: !settings.desktopNotifications })}
          >
            {settings.desktopNotifications ? 'Enabled' : 'Disabled'}
          </Button>
        </div>

        <div className={styles.row}>
          <div className={styles.rowInfo}>
            <strong>
              <RefreshCw size={13} style={{ verticalAlign: -2, marginRight: 5 }} />
              Check for Game Updates on Launch
            </strong>
            <span>
              Compare installed versions with the latest LewdZone releases when the launcher starts.
              You will always be notified and can choose when to install an update.
            </span>
          </div>
          <Button
            variant={settings.autoCheckUpdatesOnLaunch ? 'primary' : 'secondary'}
            size="sm"
            onClick={() =>
              updateSettings({ autoCheckUpdatesOnLaunch: !settings.autoCheckUpdatesOnLaunch })
            }
          >
            {settings.autoCheckUpdatesOnLaunch ? 'Enabled' : 'Disabled'}
          </Button>
        </div>

        <div className={styles.row}>
          <div className={styles.rowInfo}>
            <strong style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Lock size={13} /> Launch Privacy PIN Lock
              {settings.privacyPinEnabled && <Badge tone="success">Active</Badge>}
            </strong>
            <span>
              Require a PIN (4+ digits, stored salted SHA-256) on launch. Boss Key shortcut:{' '}
              <code>Ctrl+Shift+B</code> (instant blur &amp; hide).
            </span>
          </div>
          <div className={styles.vaultInputRow}>
            <input
              type="password"
              inputMode="numeric"
              placeholder={settings.privacyPinEnabled ? 'New PIN...' : 'Enter 4+ digit PIN'}
              value={pinDraft}
              onChange={(e) => setPinDraft(e.target.value)}
            />
            <Button
              variant="secondary"
              size="sm"
              disabled={pinDraft.trim().length < 4}
              onClick={async () => {
                const ok = await window.lz.privacy.setPin(pinDraft.trim());
                if (ok) {
                  await updateSettings({ privacyPinEnabled: true });
                  setPinDraft('');
                  notify('Privacy PIN enabled', 'success');
                }
              }}
            >
              {settings.privacyPinEnabled ? 'Update PIN' : 'Enable PIN'}
            </Button>
            {settings.privacyPinEnabled && (
              <Button
                variant="ghost"
                size="sm"
                onClick={async () => {
                  await window.lz.privacy.clearPin();
                  await updateSettings({ privacyPinEnabled: false });
                  notify('Privacy PIN disabled', 'info');
                }}
              >
                Disable
              </Button>
            )}
          </div>
        </div>
      </section>

      <section className={styles.card}>
        <h2>
          <ShieldCheck size={16} color="#22c55e" /> Built-In AdShield &amp; Popup Blocker
        </h2>

        <div className={styles.row}>
          <div className={styles.rowInfo}>
            <strong>AdShield Network &amp; Popup Protection</strong>
            <span>
              Blocks EasyList/EasyPrivacy trackers, JuicyAds, Clickadu rotating pop-unders, and off-host redirects in Safe Download View &amp; Web Games.
            </span>
          </div>
          <Button
            variant={settings.adBlockEnabled ? 'success' : 'danger'}
            size="sm"
            onClick={() => updateSettings({ adBlockEnabled: !settings.adBlockEnabled })}
          >
            {settings.adBlockEnabled ? 'Active' : 'Disabled'}
          </Button>
        </div>

        <div className={styles.statsGrid}>
          <div className={styles.statBox}>
            <strong>{adblockStats.blockedRequests}</strong>
            <span>Ad &amp; Tracker Requests Blocked</span>
          </div>
          <div className={styles.statBox}>
            <strong>{adblockStats.blockedPopups}</strong>
            <span>Pop-Under Windows Killed</span>
          </div>
          <div className={styles.statBox}>
            <strong>{adblockStats.blockedNavigations}</strong>
            <span>Shady Redirects Prevented</span>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Button
            variant="ghost"
            size="sm"
            onClick={async () => {
              await window.lz.adblock.resetStats();
              notify('AdShield counters reset', 'info');
            }}
          >
            <RotateCcw size={13} /> Reset Counters
          </Button>
        </div>
      </section>

      <section className={styles.card}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h2>
            <Server size={16} /> Smart Install Mirror Priority
          </h2>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => updateSettings({ mirrorPriority: [...DEFAULT_MIRROR_PRIORITY] })}
          >
            <RotateCcw size={13} /> Reset Default Order
          </Button>
        </div>
        <div className={styles.priorityList}>
          {settings.mirrorPriority.slice(0, 12).map((slug, idx) => {
            const meta = getHostMeta(slug);
            return (
              <div key={slug} className={styles.priorityRow}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ width: 22, color: '#6c7188', fontWeight: 700 }}>#{idx + 1}</span>
                  <strong>{meta.label}</strong>
                  <Badge tone={meta.tier === 'native' ? 'success' : 'info'}>
                    {meta.tier === 'native' ? 'Auto' : 'Safe View'}
                  </Badge>
                </div>
                <div style={{ display: 'flex', gap: 4 }}>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={idx === 0}
                    onClick={() => moveHost(idx, -1)}
                  >
                    <ArrowUp size={13} />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={idx === settings.mirrorPriority.slice(0, 12).length - 1}
                    onClick={() => moveHost(idx, 1)}
                  >
                    <ArrowDown size={13} />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className={styles.card}>
        <h2>
          <KeyRound size={16} /> Optional Local Host Credentials Vault
        </h2>
        <div className={styles.rowInfo}>
          <strong>OS-Encrypted Local Storage</strong>
          <span>
            Tokens are encrypted on your machine via OS DPAPI / Keychain and never stored in plaintext or sent anywhere except the selected host.
          </span>
        </div>
        {VAULT_FIELDS.map((field) => {
          const isSet = Boolean(vault?.configuredHosts[field.key]);
          return (
            <div key={field.key} className={styles.row}>
              <div className={styles.rowInfo}>
                <strong style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {field.label}
                  {isSet && <Badge tone="success">Configured</Badge>}
                </strong>
                <span>{field.hint}</span>
              </div>
              <div className={styles.vaultInputRow}>
                <input
                  type="password"
                  placeholder={isSet ? '•••••••• (saved)' : field.placeholder}
                  value={vaultDrafts[field.key] || ''}
                  onChange={(e) =>
                    setVaultDrafts((prev) => ({ ...prev, [field.key]: e.target.value }))
                  }
                />
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={!vault?.encryptionAvailable || !(vaultDrafts[field.key] || '').trim()}
                  onClick={async () => {
                    const updated = await window.lz.vault.setCredential(
                      field.key,
                      vaultDrafts[field.key] || ''
                    );
                    setVault(updated);
                    setVaultDrafts((prev) => ({ ...prev, [field.key]: '' }));
                    notify(`Saved ${field.label} in encrypted local vault`, 'success');
                  }}
                >
                  Save
                </Button>
                {isSet && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={async () => {
                      const updated = await window.lz.vault.clearCredential(field.key);
                      setVault(updated);
                      notify(`Cleared ${field.label}`, 'info');
                    }}
                  >
                    Clear
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </section>

      <section className={styles.card}>
        <h2>
          <Sliders size={16} /> Global Excluded Tags &amp; Cache
        </h2>
        <div className={styles.row} style={{ borderBottom: 'none', paddingBottom: 0 }}>
          <div className={styles.rowInfo}>
            <strong>Default Excluded Tags ({catalogTags.length} live tags synced)</strong>
            <span>Selected tags are automatically excluded when browsing the catalog.</span>
          </div>
          <Button variant="secondary" size="sm" onClick={refreshCatalogTags}>
            <RotateCcw size={13} /> Sync Live Tags
          </Button>
        </div>
        <div className={styles.tagGrid}>
          {catalogTags.map((tag) => {
            const excluded = (settings.globalExcludedTags || []).includes(tag.slug);
            return (
              <button
                key={tag.slug}
                className={`${styles.tagBtn} ${excluded ? styles.tagExcluded : ''}`}
                onClick={() => toggleExcludedTag(tag.slug)}
              >
                {excluded ? '− ' : ''}
                {tag.label}
              </button>
            );
          })}
        </div>

        <div className={styles.row} style={{ paddingTop: 12 }}>
          <div className={styles.rowInfo}>
            <strong>Storefront Response Cache</strong>
            <span>Clear cached catalog and game detail pages to fetch fresh data immediately.</span>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={async () => {
              await window.lz.store.clearCache();
              notify('Storefront cache cleared', 'success');
            }}
          >
            <Trash2 size={13} /> Clear Cache
          </Button>
        </div>
      </section>

      <section className={styles.card}>
        <h2>
          <MessageSquare size={16} /> Community &amp; Disclaimer
        </h2>

        <div className={styles.disclaimerBox}>
          <AlertTriangle size={16} className={styles.disclaimerIcon} />
          <div>
            <strong>Independent Third-Party Client</strong>
            <p>{LEWDZONE_DISCORD_DISCLAIMER}</p>
          </div>
        </div>

        <div className={styles.row}>
          <div className={styles.rowInfo}>
            <strong>Official LewdZone Discord</strong>
            <span>
              Linked solely for accessing LewdZone&apos;s community service—launcher questions belong on GitHub Issues unless LewdZone grants direct consent.
            </span>
          </div>
          <div className={styles.communityActions}>
            <DiscordButton variant="solid" size="sm" label="Join LewdZone Discord" />
          </div>
        </div>

        <div className={styles.row}>
          <div className={styles.rowInfo}>
            <strong>LZ Launcher Support</strong>
            <span>
              Report launcher bugs, download errors, or feature requests directly to the HELIX Origin maintainers.
            </span>
          </div>
          <div className={styles.communityActions}>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void window.lz.window.openExternal(LAUNCHER_ISSUES_URL)}
            >
              <ExternalLink size={13} /> Open GitHub Issues
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
};
