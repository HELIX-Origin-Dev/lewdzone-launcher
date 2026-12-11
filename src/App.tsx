import React from 'react';
import { LauncherProvider, useLauncher } from '@/context/LauncherContext';
import { TitleBar } from '@/components/TitleBar';
import { Sidebar } from '@/components/Sidebar';
import { DiscoverPage } from '@/pages/DiscoverPage';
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
  const { view, selectedSlug, locked, unlockApp, toasts, dismissToast } = useLauncher();

  const renderPage = () => {
    switch (view) {
      case 'dashboard':
        return <DashboardPage />;
      case 'discover':
        return <DiscoverPage />;
      case 'catalog':
        return <CatalogPage />;
      case 'community':
        return <CommunityPage />;
      case 'detail':
        return selectedSlug ? <GameDetailPage slug={selectedSlug} /> : <DiscoverPage />;
      case 'library':
        return <LibraryPage />;
      case 'downloads':
        return <DownloadsPage />;
      case 'requests':
        return <RequestsPage />;
      case 'profile':
        return <ProfilePage />;
      case 'settings':
        return <SettingsPage />;
    }
  };

  return (
    <div className={styles.shell}>
      <TitleBar />
      <div className={styles.workspace}>
        <Sidebar />
        <main className={styles.main}>{renderPage()}</main>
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
