import React from 'react';
import { LauncherProvider, useLauncher } from '@/context/LauncherContext';
import { TitleBar } from '@/components/TitleBar';
import { Sidebar } from '@/components/Sidebar';
import { DashboardPage } from '@/pages/DashboardPage';
import { CatalogPage } from '@/pages/CatalogPage';
import { CommunityPage } from '@/pages/CommunityPage';
import { GameDetailPage } from '@/pages/GameDetailPage';
import { LibraryPage } from '@/pages/LibraryPage';
import { DownloadsPage } from '@/pages/DownloadsPage';
import { RequestsPage } from '@/pages/RequestsPage';
import { ProfilePage } from '@/pages/ProfilePage';
import { SettingsPage } from '@/pages/SettingsPage';
import { PrivacyLockOverlay } from '@/components/PrivacyLockOverlay';
import styles from './App.module.scss';

const AppShell: React.FC = () => {
  const { view, selectedSlug, locked, unlockApp, toasts, dismissToast, routeUid } = useLauncher();

  // Discover is consolidated into the Dashboard (hero + rails merged);
  // the legacy 'discover' view now lands on the dashboard.
  const renderPage = () => {
    switch (view) {
      case 'dashboard':
        return <DashboardPage key={routeUid} />;
      case 'discover':
        return <DashboardPage key={routeUid} />;
      case 'catalog':
        return <CatalogPage key={routeUid} />;
      case 'community':
        return <CommunityPage key={routeUid} />;
      case 'detail':
        return selectedSlug ? <GameDetailPage key={routeUid} slug={selectedSlug} /> : <DashboardPage key={routeUid} />;
      case 'library':
        return <LibraryPage key={routeUid} />;
      case 'downloads':
        return <DownloadsPage key={routeUid} />;
      case 'requests':
        return <RequestsPage key={routeUid} />;
      case 'profile':
        return <ProfilePage key={routeUid} />;
      case 'settings':
        return <SettingsPage key={routeUid} />;
    }
  };

  return (
    <div className={styles.shell}>
      <TitleBar />
      <div className={styles.workspace}>
        <Sidebar />
        <main id="lz-scroll" className={styles.main}>{renderPage()}</main>
      </div>

      {locked && <PrivacyLockOverlay onUnlocked={unlockApp} />}

      {toasts.length > 0 && (
        <div className={styles.toasts}>
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`${styles.toast} ${
                t.tone === 'success'
                  ? styles.toastSuccess
                  : t.tone === 'danger'
                    ? styles.toastDanger
                    : t.tone === 'warning'
                      ? styles.toastWarning
                      : ''
              }`}
              onClick={() => dismissToast(t.id)}
            >
              {t.text}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const App: React.FC = () => (
  <LauncherProvider>
    <AppShell />
  </LauncherProvider>
);

export default App;
