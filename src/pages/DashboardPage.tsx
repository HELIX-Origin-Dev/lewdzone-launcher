import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Clock,
  Download,
  ExternalLink,
  Flame,
  Gamepad2,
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
import type { CommunityTab, HomeData } from '@shared/types';
import { formatPlaytime } from '@shared/format';
import { useLauncher } from '@/context/LauncherContext';
import { GameCard } from '@/components/GameCard';
import { Button } from '@/components/ui/Button';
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

  const blur = Boolean(settings?.sfwBlurCovers);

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
        </>
      )}
    </div>
  );
};
