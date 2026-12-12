import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Clock,
  Database,
  Download,
  ExternalLink,
  Flame,
  Gamepad2,
  HardDrive,
  Heart,
  List,
  Newspaper,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trophy,
  UserCheck,
  Users,
} from 'lucide-react';
import type { CacheStats, CommunityTab, HomeData } from '@shared/types';
import { formatBytes, formatPlaytime, getGameStateTone } from '@shared/format';
import { useLauncher } from '@/context/LauncherContext';
import { useRouteScrollRestoration } from '@/components/useRouteScrollRestoration';
import { GameCard } from '@/components/GameCard';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import storeStyles from './DiscoverPage.module.scss';
import styles from './DashboardPage.module.scss';

const COMMUNITY_LINKS: { label: string; tab: CommunityTab; icon: React.ElementType }[] = [
  { label: 'Leaderboard', tab: 'leaderboard', icon: Trophy },
  { label: 'Curated Lists', tab: 'lists', icon: List },
  { label: 'Blog & News', tab: 'blog', icon: Newspaper },
  { label: 'Developers', tab: 'developers', icon: Users },
  { label: 'A–Z Games', tab: 'az', icon: Sparkles },
];

export const DashboardPage: React.FC = () => {
  const {
    library,
    remoteFavoriteGames,
    activeDownloadsCount,
    downloads,
    authState,
    settings,
    navigate,
    openUpdateCenter,
    openGame,
    launchGame,
  } = useLauncher();

  const [home, setHome] = useState<HomeData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [heroIdx, setHeroIdx] = useState(0);
  const [cacheStats, setCacheStats] = useState<CacheStats | null>(null);

  useRouteScrollRestoration(!loading);

  useEffect(() => {
    let alive = true;
    void window.lz.store
      .getCacheStats()
      .then((s) => alive && setCacheStats(s))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!home || home.featured.length <= 1) return;
    const t = setInterval(() => {
      setHeroIdx((prev) => (prev + 1) % home.featured.length);
    }, 6500);
    return () => clearInterval(t);
  }, [home]);

  const load = async (force = false) => {
    setLoading(true);
    setError(null);
    try {
      setHome(await window.lz.store.getHome(force));
    } catch (err: any) {
      setError(err?.message || 'Failed to load LewdZone storefront.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load(false);
  }, []);

  const updatesCount = library.filter((g) => g.hasUpdate).length;
  const favoriteCount =
    library.filter((game) => game.favorite).length +
    remoteFavoriteGames.filter(
      (remote) => !library.some((installed) => installed.slug === remote.slug && installed.favorite)
    ).length;

  const recentGames = useMemo(
    () =>
      [...library]
        .sort((a, b) => (b.lastPlayedAt || b.installedAt) - (a.lastPlayedAt || a.installedAt))
        .slice(0, 5),
    [library]
  );

  const libraryStorageBytes = useMemo(
    () => library.reduce((sum, g) => sum + (g.diskSizeBytes || 0), 0),
    [library]
  );
  const activeDownloadTasks = useMemo(
    () =>
      downloads.filter(
        (d) => d.stage !== 'completed' && d.stage !== 'failed' && d.stage !== 'cancelled' && d.stage !== 'paused'
      ),
    [downloads]
  );

  const blur = Boolean(settings?.sfwBlurCovers);
  const spotlight = home?.featured?.[heroIdx] || home?.popular?.[0];

  return (
    <div className={styles.page}>
      <section className={styles.header}>
        <div>
          <h1>
            Dashboard
            <Sparkles size={18} color="var(--lz-accent)" />
          </h1>
          <p>
            Your LewdZone command center — library health, downloads, account perks, and fresh
            releases in one place.
          </p>
        </div>
        <div className={styles.headerActions}>
          {authState.isAuthenticated ? (
            <Button variant="secondary" size="sm" onClick={() => navigate('profile')}>
              <UserCheck size={13} /> {authState.user?.name || 'Connected'}
            </Button>
          ) : (
            <Button variant="secondary" size="sm" onClick={() => navigate('profile')}>
              <ShieldCheck size={13} /> Sign in to unlock mirrors
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={() => void load(true)} disabled={loading}>
            <RefreshCw size={13} /> Refresh
          </Button>
        </div>
      </section>

      {spotlight && (
        <section className={storeStyles.hero}>
          {spotlight.coverUrl && (
            <img
              src={spotlight.coverUrl}
              alt={spotlight.title}
              className={`${storeStyles.heroBg} ${blur ? storeStyles.heroBgBlurred : ''}`}
            />
          )}
          <div className={storeStyles.heroGradient} />
          <div className={storeStyles.heroContent}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Badge overlay tone="accent">Featured Spotlight</Badge>
              {spotlight.engine && <Badge overlay tone="neutral">{spotlight.engine}</Badge>}
              {spotlight.state && (
                <Badge overlay tone={getGameStateTone(spotlight.state)}>{spotlight.state}</Badge>
              )}
              {spotlight.version && <Badge overlay tone="neutral">v{spotlight.version}</Badge>}
            </div>
            <h1 className={storeStyles.heroTitle}>{spotlight.title}</h1>
            {spotlight.excerpt && <p className={storeStyles.heroExcerpt}>{spotlight.excerpt}</p>}
            <div className={storeStyles.heroActions}>
              <Button variant="primary" size="lg" onClick={() => openGame(spotlight.slug)}>
                View Game & Install <ArrowRight size={15} />
              </Button>
              <Button variant="secondary" size="lg" onClick={() => void load(true)}>
                <RefreshCw size={14} /> Refresh
              </Button>
            </div>
          </div>

          {home && home.featured.length > 1 && (
            <div className={storeStyles.heroDots}>
              {home.featured.map((g, i) => (
                <button
                  key={g.slug}
                  className={`${storeStyles.dot} ${i === heroIdx ? storeStyles.dotActive : ''}`}
                  onClick={() => setHeroIdx(i)}
                  aria-label={`Spotlight ${g.title}`}
                />
              ))}
            </div>
          )}
        </section>
      )}

      <section className={styles.stats}>
        <button className={styles.statCard} onClick={() => navigate('library')}>
          <span className={styles.statIcon}>
            <Gamepad2 size={18} />
          </span>
          <span className={styles.statBody}>
            <strong>{library.length}</strong>
            <span>Installed games</span>
          </span>
        </button>
        <button
          className={styles.statCard}
          onClick={() => {
            navigate('library');
            openUpdateCenter();
          }}
        >
          <span className={`${styles.statIcon} ${updatesCount > 0 ? styles.statIconAccent : ''}`}>
            <RefreshCw size={18} />
          </span>
          <span className={styles.statBody}>
            <strong>{updatesCount}</strong>
            <span>Updates available</span>
          </span>
        </button>
        <button className={styles.statCard} onClick={() => navigate('downloads')}>
          <span className={`${styles.statIcon} ${activeDownloadsCount > 0 ? styles.statIconInfo : ''}`}>
            <Download size={18} />
          </span>
          <span className={styles.statBody}>
            <strong>{activeDownloadsCount}</strong>
            <span>Active downloads</span>
          </span>
        </button>
        <button className={styles.statCard} onClick={() => navigate('profile')}>
          <span className={styles.statIcon}>
            <Heart size={18} />
          </span>
          <span className={styles.statBody}>
            <strong>{favoriteCount}</strong>
            <span>Favorites synced</span>
          </span>
        </button>
        <button className={styles.statCard} onClick={() => navigate('library')}>
          <span className={styles.statIcon}>
            <HardDrive size={18} />
          </span>
          <span className={styles.statBody}>
            <strong>{formatBytes(libraryStorageBytes)}</strong>
            <span>Library storage</span>
          </span>
        </button>
        <button className={styles.statCard} onClick={() => navigate('settings')}>
          <span className={styles.statIcon}>
            <Database size={18} />
          </span>
          <span className={styles.statBody}>
            <strong>{cacheStats ? cacheStats.entries : '—'}</strong>
            <span>Store cache{cacheStats ? ` · ${formatBytes(cacheStats.bytes)}` : ''}</span>
          </span>
        </button>
      </section>

      <section className={styles.quickActions}>
        <Button variant="primary" onClick={() => navigate('catalog')}>
          <Sparkles size={14} /> Browse Catalog
        </Button>
        <Button variant="secondary" onClick={() => navigate('library')}>
          <Gamepad2 size={14} /> My Library
        </Button>
        <Button variant="secondary" onClick={() => navigate('downloads')}>
          <Download size={14} /> Downloads
        </Button>
        <Button variant="secondary" onClick={() => navigate('requests')}>
          <List size={14} /> Game Requests
        </Button>
      </section>

      <div className={styles.split}>
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <h2>
              <Clock size={17} color="#38bdf8" /> Continue Playing
            </h2>
            <Button variant="ghost" size="sm" onClick={() => navigate('library')}>
              All games <ArrowRight size={13} />
            </Button>
          </div>

          {recentGames.length === 0 ? (
            <EmptyState
              icon={<Gamepad2 size={22} />}
              title="Nothing installed yet"
              description="Install a game from the storefront or import an existing folder to start tracking playtime."
              action={
                <Button variant="primary" size="sm" onClick={() => navigate('catalog')}>
                  Browse Catalog
                </Button>
              }
            />
          ) : (
            <div className={styles.continueList}>
              {recentGames.map((game) => (
                <article key={game.slug} className={styles.continueRow}>
                  <button
                    type="button"
                    className={styles.continueMain}
                    onClick={() => openGame(game.slug)}
                  >
                    {game.coverUrl ? (
                      <img
                        src={game.coverUrl}
                        alt=""
                        loading="lazy"
                        className={`${styles.cover} ${blur ? styles.blurred : ''}`}
                      />
                    ) : (
                      <span className={styles.coverFallback}>
                        <Gamepad2 size={18} />
                      </span>
                    )}
                    <span className={styles.continueMeta}>
                      <strong>{game.title}</strong>
                      <span>
                        {game.engine || 'Game'} · {formatPlaytime(game.playtimeSeconds)} played
                      </span>
                      {game.hasUpdate && (
                        <span className={styles.updateBadge}>
                          Update to v{game.latestKnownVersion}
                        </span>
                      )}
                    </span>
                  </button>
                  <Button
                    variant="success"
                    size="sm"
                    onClick={() => void launchGame(game.slug)}
                    title={`Launch ${game.title}`}
                  >
                    <Play size={13} /> Play
                  </Button>
                </article>
              ))}
            </div>
          )}
        </section>

        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <h2>
              <Users size={17} color="var(--lz-accent)" /> LewdZone Community
            </h2>
          </div>
          <div className={styles.communityList}>
            {COMMUNITY_LINKS.map((link) => {
              const Icon = link.icon;
              return (
                <button
                  key={link.label}
                  type="button"
                  className={styles.communityLink}
                  onClick={() => navigate('community', { communityTab: link.tab })}
                >
                  <span>
                    <Icon size={15} />
                    {link.label}
                  </span>
                  <ExternalLink size={13} />
                </button>
              );
            })}
          </div>
          <p className={styles.accountHint}>
            {authState.isAuthenticated
              ? 'Your account is active across the launcher, including community mirror unlocking and profile sync.'
              : 'Sign in with your LewdZone username and password to unlock community download hosts, favorites sync, and profile tools.'}
          </p>
        </section>
      </div>

      <section className={styles.panel}>
        <div className={styles.panelHeader}>
          <h2>
            <Download size={17} color="#38bdf8" /> {activeDownloadTasks.length > 0 ? 'Downloading Now' : 'Downloads'}
          </h2>
          <Button variant="ghost" size="sm" onClick={() => navigate('downloads')}>
            All downloads <ArrowRight size={13} />
          </Button>
        </div>
        {activeDownloadTasks.length === 0 ? (
          <EmptyState
            icon={<Download size={22} />}
            title="No active downloads"
            description="Smart Installs and mirror downloads in progress will appear here with live progress."
            action={
              <Button variant="primary" size="sm" onClick={() => navigate('catalog')}>
                Browse Catalog
              </Button>
            }
          />
        ) : (
          <div className={styles.continueList}>
            {activeDownloadTasks.slice(0, 5).map((task) => (
              <article key={task.id} className={styles.continueRow}>
                <button type="button" className={styles.continueMain} onClick={() => navigate('downloads')}>
                  {task.gameCover ? (
                    <img src={task.gameCover} alt="" loading="lazy" className={`${styles.cover} ${blur ? styles.blurred : ''}`} />
                  ) : (
                    <span className={styles.coverFallback}>
                      <Download size={18} />
                    </span>
                  )}
                  <span className={styles.continueMeta}>
                    <strong>{task.gameTitle}</strong>
                    <span>
                      {task.stageMessage || task.stage}
                      {typeof task.progress === 'number' ? ` · ${Math.round(task.progress)}%` : ''}
                      {task.speedBytesPerSec > 0 ? ` · ${formatBytes(task.speedBytesPerSec)}/s` : ''}
                    </span>
                    <span className={styles.progressTrack}>
                      <span className={styles.progressBar} style={{ width: `${Math.min(100, Math.max(0, task.progress || 0))}%` }} />
                    </span>
                  </span>
                </button>
              </article>
            ))}
          </div>
        )}
      </section>

      {error && !home ? (
        <EmptyState
          icon={<RefreshCw size={22} />}
          title="Could not reach LewdZone"
          description={error}
          action={
            <Button variant="primary" onClick={() => void load(true)}>
              <RefreshCw size={14} /> Retry
            </Button>
          }
        />
      ) : (
        <>
          <section>
            <div className={storeStyles.sectionHeader}>
              <h2>
                <Flame size={18} color="var(--lz-accent)" /> Popular Right Now
              </h2>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => navigate('catalog', { catalogQuery: { page: 1, sort: 'Popularity' } })}
              >
                Browse All <ArrowRight size={13} />
              </Button>
            </div>
            {loading && !home ? (
              <div className={storeStyles.grid}>
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className={storeStyles.skeletonCard} />
                ))}
              </div>
            ) : (
              <div className={storeStyles.grid}>
                {(home?.popular || []).slice(0, 8).map((game) => (
                  <GameCard key={game.slug} game={game} />
                ))}
              </div>
            )}
          </section>

          <section>
            <div className={storeStyles.sectionHeader}>
              <h2>
                <Clock size={18} color="#38bdf8" /> Recently Updated
              </h2>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => navigate('catalog', { catalogQuery: { page: 1, sort: 'Last Update' } })}
              >
                Browse All <ArrowRight size={13} />
              </Button>
            </div>
            <div className={storeStyles.grid}>
              {(home?.recentlyUpdated || []).slice(0, 8).map((game) => (
                <GameCard key={game.slug} game={game} />
              ))}
            </div>
          </section>

          <section>
            <div className={storeStyles.sectionHeader}>
              <h2>
                <Sparkles size={18} color="#22c55e" /> New Releases
              </h2>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => navigate('catalog', { catalogQuery: { page: 1, sort: 'New to Old' } })}
              >
                Browse All <ArrowRight size={13} />
              </Button>
            </div>
            <div className={storeStyles.grid}>
              {(home?.newGames || []).slice(0, 8).map((game) => (
                <GameCard key={game.slug} game={game} />
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
};
