import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  CheckCheck,
  ChevronRight,
  Clock,
  ExternalLink,
  Heart,
  List,
  LogOut,
  RefreshCw,
  UserCheck,
} from 'lucide-react';
import type { GameSummary, LewdZoneNotification, ProfileListItem } from '@shared/types';
import { isSlugTitle, normalizeGameSummary } from '@shared/gameSummary';
import { getPlatformLabel } from '@shared/format';
import { useLauncher } from '@/context/LauncherContext';
import { GameCard } from '@/components/GameCard';
import { ListGamesView } from '@/components/ListGamesView';
import { SessionTokenSignIn } from '@/components/SessionTokenSignIn';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import styles from './ProfilePage.module.scss';

type ProfileTab = 'favorites' | 'history' | 'lists' | 'notifications';

/**
 * Profile collection markup is sparse (often only cover + title), which made
 * uninstalled favorites render stripped-down cards next to fully-badged
 * installed ones. Enrich every profile game from its canonical Game Detail
 * (cached) so all cards carry the same engine/version/platform/state data;
 * the only remaining difference is the Installed badge itself.
 */
async function enrichProfileGames(games: GameSummary[]): Promise<GameSummary[]> {
  const needsEnrichment = (g: GameSummary) =>
    !g.engine || !g.version || !g.platforms?.length || !g.state;

  const enriched = [...games];
  const targets = games.map((g, i) => ({ g, i })).filter(({ g }) => needsEnrichment(g));

  const BATCH = 4;
  for (let start = 0; start < targets.length; start += BATCH) {
    const batch = targets.slice(start, start + BATCH);
    await Promise.all(
      batch.map(async ({ g, i }) => {
        try {
          const detail = await window.lz.store.getGameDetail(g.slug);
          const merged: GameSummary = { ...g };
          if (!merged.engine && detail.engine) merged.engine = detail.engine;
          if (!merged.version && detail.version) merged.version = detail.version;
          if (!merged.developer && detail.developer) merged.developer = detail.developer;
          if (!merged.state && detail.state) merged.state = detail.state;
          if (!merged.excerpt && detail.synopsis) merged.excerpt = detail.synopsis;
          if (!merged.coverUrl && detail.coverUrl) merged.coverUrl = detail.coverUrl;
          if (!merged.views && detail.views) merged.views = detail.views;
          if (merged.rating === undefined && detail.rating?.votes > 0) {
            merged.rating = detail.rating.average;
          }
          if (!merged.tags?.length && detail.tags?.length) merged.tags = detail.tags;
          if (!merged.platforms?.length && detail.mirrors?.length) {
            merged.platforms = [...new Set(detail.mirrors.map((m) => getPlatformLabel(m.platform)))];
          }
          if (isSlugTitle(merged.title, merged.slug) && detail.title) {
            merged.title = detail.title;
          }
          enriched[i] = normalizeGameSummary(merged);
        } catch {
          // Keep the sparse profile card; enrichment is best-effort.
        }
      })
    );
  }

  return enriched.map(normalizeGameSummary);
}

export const ProfilePage: React.FC = () => {
  const {
    authState,
    loginWithCredentials,
    logoutAccount,
    refreshAuth,
    settings,
    notify,
    routeUid,
    getViewState,
    setViewState,
  } = useLauncher();
  const blur = Boolean(settings?.sfwBlurCovers);

  const saved = getViewState(routeUid);
  const [tab, setTab] = useState<ProfileTab>(
    saved.profileTab === 'history' || saved.profileTab === 'lists' || saved.profileTab === 'notifications'
      ? saved.profileTab
      : 'favorites'
  );
  const [selectedList, setSelectedList] = useState<ProfileListItem | null>(
    (saved.selectedList as ProfileListItem | null) || null
  );

  useEffect(() => {
    setViewState({ profileTab: tab, selectedList });
  }, [tab, selectedList, setViewState]);
  const [games, setGames] = useState<GameSummary[]>([]);
  const [profileLists, setProfileLists] = useState<ProfileListItem[]>([]);
  const [notifications, setNotifications] = useState<LewdZoneNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [identifierInput, setIdentifierInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');

  const loadTab = useCallback(
    async (activeTab: ProfileTab) => {
      if (!authState.isAuthenticated) return;
      setLoading(true);
      try {
        if (activeTab === 'notifications') {
          const res = await window.lz.auth.getNotifications(30);
          setNotifications(res.notifications);
          setUnreadCount(res.unreadCount);
        } else if (activeTab === 'lists') {
          setProfileLists(await window.lz.auth.getProfileLists());
        } else {
          const items = await window.lz.auth.getProfileCollection(activeTab);
          setGames(await enrichProfileGames(items));
        }
      } catch (err: any) {
        notify(err?.message || 'Failed to load LewdZone profile data', 'danger');
      } finally {
        setLoading(false);
      }
    },
    [authState.isAuthenticated, notify]
  );

  useEffect(() => {
    void loadTab(tab);
  }, [tab, loadTab]);

  if (!authState.isAuthenticated || !authState.user) {
    return (
      <div className={styles.page}>
        <div className={styles.signInBox}>
          <h2>LewdZone Profile &amp; Cloud Sync</h2>
          <p>
            Sign in with your LewdZone account to unlock all community download mirrors (Pixeldrain,
            Gofile, MEGA, Buzzheavier, AkiraBox, DataNodes), view your Favorites, Play
            History, Lists, and LewdZone notifications. These account sections live here on your
            Profile, while My Library is reserved for games installed on this device.
          </p>

          <form
            className={styles.formRow}
            onSubmit={async (e) => {
              e.preventDefault();
              if (!identifierInput.trim() || !passwordInput) return;
              setAuthBusy(true);
              try {
                await loginWithCredentials(identifierInput, passwordInput);
                setPasswordInput('');
              } catch (err: any) {
                notify(err?.message || 'Sign-in failed', 'danger');
              } finally {
                setAuthBusy(false);
              }
            }}
          >
            <input
              type="text"
              placeholder="Username or email"
              value={identifierInput}
              onChange={(e) => setIdentifierInput(e.target.value)}
              disabled={authBusy}
            />
            <input
              type="password"
              placeholder="Password"
              value={passwordInput}
              onChange={(e) => setPasswordInput(e.target.value)}
              disabled={authBusy}
            />
            <Button
              type="submit"
              variant="secondary"
              size="md"
              disabled={authBusy || !identifierInput.trim() || !passwordInput}
            >
              Sign In
            </Button>
          </form>

          <SessionTokenSignIn />
        </div>
      </div>
    );
  }

  // Mirror the site's /profile/lists/ grouping: created lists first,
  // then lists saved from other players.
  const mineLists = profileLists.filter((item) => item.section !== 'saved');
  const savedLists = profileLists.filter((item) => item.section === 'saved');
  const listGroups = [
    {
      key: 'mine',
      heading: 'My Lists',
      sub: `${mineLists.length} list${mineLists.length === 1 ? '' : 's'}`,
      items: mineLists,
    },
    {
      key: 'saved',
      heading: 'Saved Lists',
      sub: `${savedLists.length} list${savedLists.length === 1 ? '' : 's'} from other players`,
      items: savedLists,
    },
  ].filter((group) => group.items.length > 0);

  return (
    <div className={styles.page}>
      <section className={styles.header}>
        <div className={styles.identity}>
          <div className={styles.avatar}>
            {authState.user.image ? (
              <img src={authState.user.image} alt={authState.user.name} />
            ) : (
              authState.user.name.slice(0, 1).toUpperCase()
            )}
          </div>
          <div className={styles.identityMeta}>
            <h1 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {authState.user.name}
              <Badge tone="success">
                <UserCheck size={11} /> Connected
              </Badge>
            </h1>
            <span>
              {authState.user.email || 'Community mirrors & profile sync unlocked'}
            </span>
          </div>
        </div>

        <div className={styles.actions}>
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
            onClick={() => {
              void refreshAuth();
              void loadTab(tab);
            }}
          >
            <RefreshCw size={13} /> Refresh
          </Button>
          <Button variant="danger" size="sm" onClick={() => void logoutAccount()}>
            <LogOut size={13} /> Sign Out
          </Button>
        </div>
      </section>

      <div className={styles.tabs}>
        <button
          className={`${styles.tabBtn} ${tab === 'favorites' ? styles.tabActive : ''}`}
          onClick={() => {
            setTab('favorites');
            setSelectedList(null);
          }}
        >
          <Heart size={14} /> Favorites
        </button>
        <button
          className={`${styles.tabBtn} ${tab === 'history' ? styles.tabActive : ''}`}
          onClick={() => {
            setTab('history');
            setSelectedList(null);
          }}
        >
          <Clock size={14} /> History
        </button>
        <button
          className={`${styles.tabBtn} ${tab === 'lists' ? styles.tabActive : ''}`}
          onClick={() => {
            setTab('lists');
            setSelectedList(null);
          }}
        >
          <List size={14} /> Lists
        </button>
        <button
          className={`${styles.tabBtn} ${tab === 'notifications' ? styles.tabActive : ''}`}
          onClick={() => {
            setTab('notifications');
            setSelectedList(null);
          }}
        >
          <Bell size={14} /> Notifications {unreadCount > 0 ? `(${unreadCount})` : ''}
        </button>
      </div>

      {loading ? (
        <EmptyState
          icon={<RefreshCw size={20} />}
          title="Loading profile data..."
          description="Syncing your LewdZone profile items."
        />
      ) : tab === 'notifications' ? (
        notifications.length === 0 ? (
          <EmptyState
            icon={<Bell size={22} />}
            title="No notifications"
            description="Game updates, forum replies, and developer alerts appear here."
          />
        ) : (
          <div className={styles.notifList}>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <Button
                variant="secondary"
                size="sm"
                onClick={async () => {
                  await window.lz.auth.markNotificationsRead();
                  setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
                  setUnreadCount(0);
                  notify('Marked all notifications as read', 'success');
                }}
              >
                <CheckCheck size={13} /> Mark All Read
              </Button>
            </div>
            {notifications.map((n) => (
              <div
                key={n.id}
                className={`${styles.notifRow} ${!n.isRead ? styles.notifUnread : ''}`}
              >
                <div className={styles.notifBody}>
                  <strong>{n.title || 'LewdZone Notification'}</strong>
                  {n.message && <span>{n.message}</span>}
                </div>
                {n.url && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      void window.lz.window.openExternal(
                        n.url!.startsWith('http') ? n.url! : `https://lewdzone.com${n.url}`
                      )
                    }
                  >
                    <ExternalLink size={13} /> View
                  </Button>
                )}
              </div>
            ))}
          </div>
        )
      ) : tab === 'lists' ? (
        selectedList ? (
          <ListGamesView item={selectedList} onBack={() => setSelectedList(null)} />
        ) : profileLists.length === 0 ? (
          <EmptyState
            icon={<List size={22} />}
            title="No lists yet"
            description="Lists you create on LewdZone will appear here."
          />
        ) : (
          <div className={styles.listsSections}>
            {listGroups.map((group) => (
              <section key={group.key} className={styles.listSection}>
                <div className={styles.listSectionHead}>
                  <h3>{group.heading}</h3>
                  <span>{group.sub}</span>
                </div>
                <div className={styles.listRows}>
                  {group.items.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={styles.listRow}
                      onClick={() => setSelectedList(item)}
                      aria-label={`Open list ${item.title}`}
                    >
                      {item.coverUrl ? (
                        <img
                          className={`${styles.listThumb} ${blur ? styles.blurred : ''}`}
                          src={item.coverUrl}
                          alt=""
                          loading="lazy"
                        />
                      ) : (
                        <span className={styles.listIcon}>
                          {item.visibility === 'System' ? <Clock size={18} /> : <List size={18} />}
                        </span>
                      )}
                      <span className={styles.listBody}>
                        <span className={styles.listTitleRow}>
                          <strong>{item.title}</strong>
                          {item.visibility && (
                            <span className={styles.visibilityBadge}>{item.visibility}</span>
                          )}
                        </span>
                        <span className={styles.listSub}>
                          {[
                            item.author ? `by ${item.author}` : '',
                            item.gameCount !== undefined
                              ? `${item.gameCount} game${item.gameCount === 1 ? '' : 's'}`
                              : '',
                            item.viewCount !== undefined
                              ? `${item.viewCount.toLocaleString()} views`
                              : '',
                            item.saveCount !== undefined
                              ? `${item.saveCount} save${item.saveCount === 1 ? '' : 's'}`
                              : '',
                            item.isAutomatic ? 'Auto-updated' : '',
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      </span>
                      <ChevronRight size={16} className={styles.listArrow} />
                    </button>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )
      ) : games.length === 0 ? (
        <EmptyState
          icon={tab === 'favorites' ? <Heart size={22} /> : <Clock size={22} />}
          title={`No items in ${tab}`}
          description={
            tab === 'favorites'
              ? 'Favorite games on LewdZone and they will sync here.'
              : 'Games you track on LewdZone will appear here.'
          }
        />
      ) : (
        <div className={styles.grid}>
          {games.map((g) => (
            <GameCard key={g.slug} game={g} />
          ))}
        </div>
      )}
    </div>
  );
};
