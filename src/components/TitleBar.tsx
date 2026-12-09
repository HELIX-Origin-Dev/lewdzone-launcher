import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  Lock,
  Minus,
  Search,
  ShieldCheck,
  ShieldOff,
  Square,
  X,
} from 'lucide-react';
import { useLauncher } from '@/context/LauncherContext';
import styles from './TitleBar.module.scss';

export const TitleBar: React.FC = () => {
  const {
    canGoBack,
    goBack,
    navigate,
    catalogQuery,
    adblockStats,
    settings,
    hostOS,
    lockApp,
    updateSettings,
  } = useLauncher();
  const [searchValue, setSearchValue] = useState(catalogQuery.q || '');

  useEffect(() => {
    setSearchValue(catalogQuery.q || '');
  }, [catalogQuery.q]);

  const totalBlocked =
    adblockStats.blockedRequests + adblockStats.blockedPopups + adblockStats.blockedNavigations;

  const onSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    navigate('catalog', {
      catalogQuery: { ...catalogQuery, q: searchValue.trim(), page: 1 },
    });
  };

  const blurOn = Boolean(settings?.sfwBlurCovers);
  const isMac = hostOS === 'darwin';
  const isAndroid = hostOS === 'android';

  return (
    <header className={`${styles.titlebar} ${isMac ? styles.macInset : ''} ${isAndroid ? styles.mobileBar : ''}`}>
      <div className={styles.left}>
        <button className={styles.brand} onClick={() => navigate('discover')} title="LewdZone Launcher Home">
          <img src="./icons/icon-64x64.png" alt="LewdZone" className={styles.brandIcon} />
          <span>LEWDZONE</span>
        </button>
        <button
          className={styles.navBtn}
          onClick={goBack}
          disabled={!canGoBack}
          title="Go Back"
          aria-label="Go Back"
        >
          <ArrowLeft size={15} />
        </button>
      </div>

      <form className={styles.searchForm} onSubmit={onSearchSubmit}>
        <Search size={14} className={styles.searchIcon} />
        <input
          className={styles.searchInput}
          type="search"
          placeholder="Search 24,000+ games on LewdZone..."
          value={searchValue}
          onChange={(e) => setSearchValue(e.target.value)}
        />
      </form>

      <div className={styles.right}>
        {settings?.privacyPinEnabled && (
          <button
            className={styles.pill}
            onClick={lockApp}
            title="Lock launcher with Privacy PIN"
          >
            <Lock size={13} />
            <span>Lock</span>
          </button>
        )}

        <button
          className={`${styles.pill} ${blurOn ? styles.pillWarn : ''}`}
          onClick={() => updateSettings({ sfwBlurCovers: !blurOn })}
          title="Toggle cover blur for privacy / streaming"
        >
          {blurOn ? <EyeOff size={13} /> : <Eye size={13} />}
          <span>{blurOn ? 'Blur On' : 'Blur Off'}</span>
        </button>

        <button
          className={`${styles.pill} ${adblockStats.enabled ? styles.pillActive : ''}`}
          onClick={() => navigate('settings')}
          title="Built-in AdShield & Popup Blocker"
        >
          {adblockStats.enabled ? <ShieldCheck size={14} /> : <ShieldOff size={14} />}
          <span>AdShield {adblockStats.enabled ? `(${totalBlocked})` : 'Off'}</span>
        </button>

        {!isMac && !isAndroid && (
          <div className={styles.winControls}>
            <button
              className={styles.winBtn}
              onClick={() => window.lz.window.minimize()}
              aria-label="Minimize"
            >
              <Minus size={14} />
            </button>
            <button
              className={styles.winBtn}
              onClick={() => window.lz.window.maximizeToggle()}
              aria-label="Maximize"
            >
              <Square size={12} />
            </button>
            <button
              className={`${styles.winBtn} ${styles.winClose}`}
              onClick={() => window.lz.window.close()}
              aria-label="Close"
            >
              <X size={15} />
            </button>
          </div>
        )}
      </div>
    </header>
  );
};
