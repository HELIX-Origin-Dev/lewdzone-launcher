import React, { useMemo, useState } from 'react';
import {
  Clock,
  FolderOpen,
  FolderPlus,
  Gamepad2,
  HardDrive,
  Heart,
  LayoutGrid,
  List,
  Play,
  Plus,
  RefreshCw,
  Save,
  Smartphone,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { formatBytes, formatPlaytime, formatShortDate, getPlatformLabel } from '@shared/format';
import { useLauncher } from '@/context/LauncherContext';
import { GameCard } from '@/components/GameCard';
import { Button } from '@/components/ui/Button';
import { CoverOverlayBadges } from '@/components/ui/CoverOverlayBadges';
import { Modal } from '@/components/ui/Modal';
import { EmptyState } from '@/components/ui/EmptyState';
import { GamePropertiesModal } from '@/components/GamePropertiesModal';
import styles from './LibraryPage.module.scss';

export const LibraryPage: React.FC = () => {
  const {
    library,
    remoteFavoriteGames,
    refreshFavorites,
    collections,
    runningSlugs,
    settings,
    updateSettings,
    openGame,
    navigate,
    launchGame,
    stopGame,
    toggleFavorite,
    authState,
    notify,
  } = useLauncher();

  const [filterText, setFilterText] = useState('');
  const [selectedCollection, setSelectedCollection] = useState<string>('all');
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [propsSlug, setPropsSlug] = useState<string | null>(null);
  const [addingCol, setAddingCol] = useState(false);
  const [newColName, setNewColName] = useState('');

  // Import local game form
  const [impTitle, setImpTitle] = useState('');
  const [impDir, setImpDir] = useState('');
  const [impExe, setImpExe] = useState('');
  const [impEngine, setImpEngine] = useState("Ren'Py");

  const filtered = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return library.filter((g) => {
      if (selectedCollection === 'favorites' && !g.favorite) return false;
      if (
        selectedCollection !== 'all' &&
        selectedCollection !== 'favorites' &&
        !(g.collections || []).includes(selectedCollection)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        g.title.toLowerCase().includes(q) ||
        g.developer.toLowerCase().includes(q) ||
        g.engine.toLowerCase().includes(q)
      );
    });
  }, [library, filterText, selectedCollection]);

  const remoteOnlyFavoriteGames = useMemo(() => {
    if (selectedCollection !== 'favorites') return [];
    const q = filterText.trim().toLowerCase();
    return remoteFavoriteGames.filter((game) => {
      if (library.some((installed) => installed.slug === game.slug && installed.favorite)) return false;
      return !q || game.title.toLowerCase().includes(q) || game.developer.toLowerCase().includes(q);
    });
  }, [library, filterText, remoteFavoriteGames, selectedCollection]);

  const favoriteCount =
    library.filter((game) => game.favorite).length +
    remoteFavoriteGames.filter(
      (remote) => !library.some((installed) => installed.slug === remote.slug && installed.favorite)
    ).length;

  const propsGame = useMemo(
    () => (propsSlug ? library.find((g) => g.slug === propsSlug) || null : null),
    [library, propsSlug]
  );

  const onCreateCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newColName.trim()) return;
    const palette = ['#f43f5e', '#22c55e', '#38bdf8', '#a855f7', '#f59e0b', '#ec4899'];
    const color = palette[collections.length % palette.length];
    const col = await window.lz.library.createCollection(newColName.trim(), color);
    setNewColName('');
    setAddingCol(false);
    setSelectedCollection(col.id);
    notify(`Created collection "${col.name}"`, 'success');
  };

  const totalDisk = useMemo(
    () => library.reduce((sum, g) => sum + (g.diskSizeBytes || 0), 0),
    [library]
  );

  const onCheckUpdates = async () => {
    setCheckingUpdates(true);
    try {
      const res = await window.lz.library.checkUpdates();
      notify(
        res.updatesFound > 0
          ? `Checked ${res.checked} games: ${res.updatesFound} update(s) available!`
          : `Checked ${res.checked} games: everything is up to date.`,
        res.updatesFound > 0 ? 'info' : 'success'
      );
    } catch {
      notify('Failed to check for updates', 'danger');
    } finally {
      setCheckingUpdates(false);
    }
  };

  const onUninstall = async (slug: string, title: string) => {
    const deleteDisk = window.confirm(
      `Remove "${title}" from your library AND permanently delete its installed files from disk?\n\nClick OK to delete files, or Cancel to keep files.`
    );
    if (deleteDisk) {
      await window.lz.library.uninstall(slug, true);
      notify(`Uninstalled ${title} and removed files`, 'info');
    } else if (window.confirm(`Remove "${title}" from library list only (keeping files on disk)?`)) {
      await window.lz.library.uninstall(slug, false);
      notify(`Removed ${title} from library`, 'info');
    }
  };

  const onImportSubmit = async () => {
    if (!impTitle.trim() || !impDir.trim() || !impExe.trim()) {
      notify('Please provide title, folder, and executable', 'warning');
      return;
    }
    await window.lz.library.importLocal({
      title: impTitle.trim(),
      installDir: impDir.trim(),
      executablePath: impExe.trim(),
      engine: impEngine,
    });
    notify(`Imported ${impTitle.trim()} into Library`, 'success');
    setImportOpen(false);
    setImpTitle('');
    setImpDir('');
    setImpExe('');
  };

  const blur = Boolean(settings?.sfwBlurCovers);
  const isList = settings?.viewMode === 'list';

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div>
          <h1>My Library</h1>
          <p>
            {library.length} installed title{library.length === 1 ? '' : 's'} ·{' '}
            {formatBytes(totalDisk)} on disk
          </p>
        </div>

        <div className={styles.headerActions}>
          <Button
            variant={isList ? 'secondary' : 'primary'}
            size="sm"
            onClick={() => updateSettings({ viewMode: 'grid' })}
            title="Grid View"
          >
            <LayoutGrid size={14} />
          </Button>
          <Button
            variant={isList ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => updateSettings({ viewMode: 'list' })}
            title="Compact List View"
          >
            <List size={14} />
          </Button>
          <Button variant="secondary" onClick={onCheckUpdates} disabled={checkingUpdates || library.length === 0}>
            <RefreshCw size={14} /> {checkingUpdates ? 'Checking...' : 'Check Updates'}
          </Button>
          <Button variant="primary" onClick={() => setImportOpen(true)}>
            <FolderPlus size={14} /> Import Local Game
          </Button>
        </div>
      </div>

      {(library.length > 0 || remoteFavoriteGames.length > 0) && (
        <>
          <div className={styles.collectionsBar}>
            <button
              className={`${styles.colPill} ${selectedCollection === 'all' ? styles.colPillActive : ''}`}
              onClick={() => setSelectedCollection('all')}
            >
              All ({library.length})
            </button>
            <button
              className={`${styles.colPill} ${selectedCollection === 'favorites' ? styles.colPillActive : ''}`}
              onClick={() => {
                setSelectedCollection('favorites');
                if (authState.isAuthenticated) {
                  void refreshFavorites().catch((err) =>
                    notify(err instanceof Error ? err.message : 'Failed to sync Favorites.', 'danger')
                  );
                }
              }}
            >
              <Heart size={12} /> Favorites ({favoriteCount})
            </button>
            {collections.map((col) => {
              const count = library.filter((g) => (g.collections || []).includes(col.id)).length;
              return (
                <button
                  key={col.id}
                  className={`${styles.colPill} ${selectedCollection === col.id ? styles.colPillActive : ''}`}
                  onClick={() => setSelectedCollection(col.id)}
                >
                  <span className={styles.colDot} style={{ background: col.color }} />
                  {col.name} ({count})
                  {!['playing', 'backlog', 'completed'].includes(col.id) && (
                    <span
                      onClick={(ev) => {
                        ev.stopPropagation();
                        if (selectedCollection === col.id) setSelectedCollection('all');
                        void window.lz.library.deleteCollection(col.id);
                      }}
                      title="Delete collection"
                      style={{ display: 'inline-flex', marginLeft: 2, opacity: 0.7 }}
                    >
                      <X size={11} />
                    </span>
                  )}
                </button>
              );
            })}

            {addingCol ? (
              <form className={styles.newColForm} onSubmit={onCreateCollection}>
                <input
                  autoFocus
                  placeholder="Collection name..."
                  value={newColName}
                  onChange={(e) => setNewColName(e.target.value)}
                />
                <Button type="submit" variant="primary" size="sm">
                  Add
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => setAddingCol(false)}>
                  <X size={12} />
                </Button>
              </form>
            ) : (
              <Button variant="ghost" size="sm" onClick={() => setAddingCol(true)}>
                <Plus size={13} /> New Collection
              </Button>
            )}
          </div>

          <div className={styles.toolbar}>
            <input
              className={styles.searchInput}
              placeholder="Filter games..."
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
            />
          </div>
        </>
      )}

      {library.length === 0 &&
      !(selectedCollection === 'favorites' && remoteOnlyFavoriteGames.length > 0) ? (
        <EmptyState
          icon={<Gamepad2 size={24} />}
          title="Your Library is empty"
          description="Install any game from the LewdZone catalog with 1-click Smart Install, or import existing games already on your PC."
          action={
            <div style={{ display: 'flex', gap: 10 }}>
              <Button variant="primary" onClick={() => navigate('discover')}>
                Browse Storefront
              </Button>
              <Button variant="secondary" onClick={() => setImportOpen(true)}>
                Import Local Game
              </Button>
            </div>
          }
        />
      ) : (
        <div className={isList ? styles.listLayout : styles.grid}>
          {filtered.map((game) => {
            const isRunning = runningSlugs.has(game.slug);
            return (
              <article key={game.slug} className={styles.card}>
                <div className={styles.coverWrap} onClick={() => openGame(game.slug)}>
                  {game.coverUrl ? (
                    <img
                      src={game.coverUrl}
                      alt={game.title}
                      className={blur ? styles.blurred : ''}
                    />
                  ) : (
                    <div className={styles.coverFallback}>
                      <Gamepad2 size={32} />
                    </div>
                  )}
                  <CoverOverlayBadges
                    left={[
                      { key: 'engine', tone: 'neutral', label: game.engine || 'Game' },
                      game.platform && {
                        key: 'platform',
                        tone: game.platform === 'android' ? 'info' : 'neutral',
                        label: getPlatformLabel(game.platform),
                      },
                      { key: 'version', tone: 'neutral', label: `v${game.installedVersion}` },
                    ]}
                    right={[
                      isRunning
                        ? { key: 'running', tone: 'success', label: 'Running' }
                        : game.hasUpdate
                          ? { key: 'update', tone: 'accent', label: `Update: v${game.latestKnownVersion}` }
                          : null,
                    ]}
                  />
                </div>

                <div className={styles.body}>
                  <div className={styles.titleRow}>
                    <h3 onClick={() => openGame(game.slug)} title={game.title}>
                      {game.title}
                    </h3>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => toggleFavorite(game.slug)}
                      title="Toggle Favorite"
                    >
                      <Heart
                        size={14}
                        fill={game.favorite ? 'var(--lz-accent)' : 'none'}
                        color={game.favorite ? 'var(--lz-accent)' : 'currentColor'}
                      />
                    </Button>
                  </div>

                  <div className={styles.meta}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Clock size={12} /> {formatPlaytime(game.playtimeSeconds)}
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <HardDrive size={12} /> {formatBytes(game.diskSizeBytes)}
                    </span>
                    <span>Played: {formatShortDate(game.lastPlayedAt)}</span>
                  </div>

                  <div className={styles.actions}>
                    {isRunning ? (
                      <Button variant="danger" size="sm" fullWidth onClick={() => stopGame(game.slug)}>
                        <Square size={13} /> Stop
                      </Button>
                    ) : game.executableType === 'apk' ? (
                      <Button variant="primary" size="sm" fullWidth onClick={() => launchGame(game.slug)}>
                        <Smartphone size={13} /> Sideload (ADB)
                      </Button>
                    ) : game.executableType === 'cg' ? (
                      <Button variant="secondary" size="sm" fullWidth onClick={() => launchGame(game.slug)}>
                        <FolderOpen size={13} /> Open CG Pack
                      </Button>
                    ) : (
                      <Button variant="success" size="sm" fullWidth onClick={() => launchGame(game.slug)}>
                        <Play size={13} /> Play
                      </Button>
                    )}

                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => window.lz.window.openFolder(game.installDir)}
                      title="Open install folder"
                    >
                      <FolderOpen size={13} />
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setPropsSlug(game.slug)}
                      title="Properties, Collections & Save Backups"
                    >
                      <Save size={13} />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onUninstall(game.slug, game.title)}
                      title="Uninstall"
                    >
                      <Trash2 size={13} />
                    </Button>
                  </div>
                </div>
              </article>
            );
          })}
          {remoteOnlyFavoriteGames.map((game) => (
            <GameCard key={game.slug} game={game} listMode={isList} />
          ))}
        </div>
      )}

      <Modal
        open={importOpen}
        title="Import Local Game"
        subtitle="Add an existing downloaded game folder on your PC to your LewdZone Library."
        onClose={() => setImportOpen(false)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setImportOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={onImportSubmit}>
              Add to Library
            </Button>
          </>
        }
      >
        <div className={styles.formGrid}>
          <label>
            Game Title
            <input
              placeholder="e.g. Being A DIK"
              value={impTitle}
              onChange={(e) => setImpTitle(e.target.value)}
            />
          </label>
          <label>
            Engine
            <input
              placeholder="Ren'Py, Unity, RPGM, HTML..."
              value={impEngine}
              onChange={(e) => setImpEngine(e.target.value)}
            />
          </label>
          <label>
            Game Install Folder
            <div className={styles.pathRow}>
              <input value={impDir} onChange={(e) => setImpDir(e.target.value)} placeholder="Select folder..." />
              <Button
                variant="secondary"
                onClick={async () => {
                  const d = await window.lz.window.pickDirectory();
                  if (d) setImpDir(d);
                }}
              >
                Browse
              </Button>
            </div>
          </label>
          <label>
            Launch Executable (.exe or .html)
            <div className={styles.pathRow}>
              <input value={impExe} onChange={(e) => setImpExe(e.target.value)} placeholder="Select executable..." />
              <Button
                variant="secondary"
                onClick={async () => {
                  const f = await window.lz.window.pickExecutable(impDir || undefined);
                  if (f) setImpExe(f);
                }}
              >
                Browse
              </Button>
            </div>
          </label>
        </div>
      </Modal>
      <GamePropertiesModal game={propsGame} onClose={() => setPropsSlug(null)} />
    </div>
  );
};
