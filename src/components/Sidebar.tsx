import React from 'react';
import {
  Compass,
  Download,
  Flame,
  Gamepad2,
  Grid2x2,
  Inbox,
  LogIn,
  Settings,
  Sparkles,
  Star,
  UserCheck,
} from 'lucide-react';
import { useLauncher } from '@/context/LauncherContext';
import { DiscordButton } from '@/components/ui/DiscordButton';
import { formatSpeed } from '@shared/format';
import styles from './Sidebar.module.scss';

export const Sidebar: React.FC = () => {
  const { view, navigate, library, downloads, activeDownloadsCount, catalogQuery, authState } = useLauncher();

  const activeTask = downloads.find(
    (d) => d.stage !== 'completed' && d.stage !== 'failed' && d.stage !== 'cancelled'
  );

  const updatesCount = library.filter((g) => g.hasUpdate).length;

  return (
    <aside className={styles.sidebar}>
      <div className={styles.section}>
        <div className={styles.sectionLabel}>Storefront</div>
        <button
          className={`${styles.navItem} ${view === 'discover' ? styles.active : ''}`}
          onClick={() => navigate('discover')}
        >
          <span className={styles.navItemLeft}>
            <Compass size={16} />
            <span>Discover</span>
          </span>
        </button>

        <button
          className={`${styles.navItem} ${view === 'catalog' ? styles.active : ''}`}
          onClick={() => navigate('catalog')}
        >
          <span className={styles.navItemLeft}>
            <Grid2x2 size={16} />
            <span>Browse Catalog</span>
          </span>
        </button>

        <button
          className={styles.navItem}
          onClick={() =>
            navigate('catalog', {
              catalogQuery: { ...catalogQuery, sort: 'Popularity', page: 1 },
            })
          }
        >
          <span className={styles.navItemLeft}>
            <Flame size={16} />
            <span>Top Popular</span>
          </span>
        </button>

        <button
          className={styles.navItem}
          onClick={() =>
            navigate('catalog', {
              catalogQuery: { ...catalogQuery, sort: 'Rating', state: 'Finished', page: 1 },
            })
          }
        >
          <span className={styles.navItemLeft}>
            <Star size={16} />
            <span>Top Finished</span>
          </span>
        </button>

        <button
          className={styles.navItem}
          onClick={() =>
            navigate('catalog', {
              catalogQuery: { ...catalogQuery, sort: 'New to Old', page: 1 },
            })
          }
        >
          <span className={styles.navItemLeft}>
            <Sparkles size={16} />
            <span>New Releases</span>
          </span>
        </button>
      </div>

      <div className={styles.section}>
        <div className={styles.sectionLabel}>Collection</div>
        <button
          className={`${styles.navItem} ${view === 'library' ? styles.active : ''}`}
          onClick={() => navigate('library')}
        >
          <span className={styles.navItemLeft}>
            <Gamepad2 size={16} />
            <span>My Library</span>
          </span>
          <span className={`${styles.counter} ${updatesCount > 0 ? styles.counterActive : ''}`}>
            {library.length}
          </span>
        </button>

        <button
          className={`${styles.navItem} ${view === 'downloads' ? styles.active : ''}`}
          onClick={() => navigate('downloads')}
        >
          <span className={styles.navItemLeft}>
            <Download size={16} />
            <span>Downloads</span>
          </span>
          {activeDownloadsCount > 0 && (
            <span className={`${styles.counter} ${styles.counterActive}`}>
              {activeDownloadsCount}
            </span>
          )}
        </button>
      </div>

      <div className={styles.spacer} />

      {activeTask && (
        <button className={styles.miniDownload} onClick={() => navigate('downloads')}>
          <div className={styles.miniHead}>
            <span>{activeTask.stage === 'extracting' ? 'EXTRACTING' : 'DOWNLOADING'}</span>
            <span>{activeTask.progress}%</span>
          </div>
          <div className={styles.miniTitle}>{activeTask.gameTitle}</div>
          <div className={styles.miniBar}>
            <div className={styles.miniFill} style={{ width: `${activeTask.progress}%` }} />
          </div>
          <div className={styles.miniMeta}>
            {activeTask.speedBytesPerSec > 0
              ? `${activeTask.host} · ${formatSpeed(activeTask.speedBytesPerSec)}`
              : activeTask.stageMessage}
          </div>
        </button>
      )}

      <div className={styles.section}>
        <div className={styles.communityWrap}>
          <DiscordButton variant="sidebar" size="sm" label="LewdZone Discord" />
        </div>
        <button
          className={`${styles.navItem} ${view === 'requests' ? styles.active : ''}`}
          onClick={() => navigate('requests')}
        >
          <span className={styles.navItemLeft}>
            <Inbox size={16} />
            <span>Game Requests</span>
          </span>
        </button>
        <button
          className={`${styles.navItem} ${view === 'profile' ? styles.active : ''}`}
          onClick={() => navigate('profile')}
          title={
            authState.isAuthenticated
              ? `Signed in as ${authState.user?.name}`
              : 'Sign in to LewdZone to unlock community mirrors & profile sync'
          }
        >
          <span className={styles.navItemLeft}>
            {authState.isAuthenticated ? <UserCheck size={16} color="#22c55e" /> : <LogIn size={16} />}
            <span>{authState.isAuthenticated ? authState.user?.name || 'Profile' : 'Profile / Sign In'}</span>
          </span>
          {authState.isAuthenticated && <span className={styles.counter}>Online</span>}
        </button>
        <button
          className={`${styles.navItem} ${view === 'settings' ? styles.active : ''}`}
          onClick={() => navigate('settings')}
        >
          <span className={styles.navItemLeft}>
            <Settings size={16} />
            <span>Settings</span>
          </span>
        </button>
      </div>
    </aside>
  );
};
