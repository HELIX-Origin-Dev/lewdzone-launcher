import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Gamepad2,
  List,
  Newspaper,
  RefreshCw,
  Search,
  Trophy,
  Users,
} from 'lucide-react';
import type {
  AzGameEntry,
  BlogPostItem,
  CommunityTab,
  DeveloperItem,
  LeaderboardData,
  ProfileListItem,
} from '@shared/types';
import { useLauncher } from '@/context/LauncherContext';
import { ListGamesView } from '@/components/ListGamesView';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import styles from './CommunityPage.module.scss';

const TABS: { id: CommunityTab; label: string; icon: React.ElementType }[] = [
  { id: 'developers', label: 'Developers', icon: Users },
  { id: 'lists', label: 'Member Lists', icon: List },
  { id: 'blog', label: 'Blog & News', icon: Newspaper },
  { id: 'az', label: 'A–Z Index', icon: Gamepad2 },
  { id: 'leaderboard', label: 'Leaderboard', icon: Trophy },
];

const AZ_PAGE_SIZE = 300;

export const CommunityPage: React.FC = () => {
  const { communityTab, setCommunityTab, openGame, settings, notify, routeUid, getViewState, setViewState } =
    useLauncher();
  const blur = Boolean(settings?.sfwBlurCovers);
  const tab = communityTab;

  const saved = getViewState(routeUid);
  const [developers, setDevelopers] = useState<DeveloperItem[]>([]);
  const [lists, setLists] = useState<ProfileListItem[]>([]);
  const [selectedList, setSelectedList] = useState<ProfileListItem | null>(
    (saved.selectedList as ProfileListItem | null) || null
  );

  useEffect(() => {
    setViewState({ selectedList });
  }, [selectedList, setViewState]);
  const [posts, setPosts] = useState<BlogPostItem[]>([]);
  const [az, setAz] = useState<AzGameEntry[]>([]);
  const [board, setBoard] = useState<LeaderboardData>({ topUsers: [], rules: [] });
  const [loading, setLoading] = useState(false);
  const [azFilter, setAzFilter] = useState('');

  const load = useCallback(
    async (force = false) => {
      setLoading(true);
      try {
        if (tab === 'developers') setDevelopers(await window.lz.store.getDevelopers(force));
        else if (tab === 'lists') setLists(await window.lz.store.getCommunityLists(force));
        else if (tab === 'blog') setPosts(await window.lz.store.getBlogPosts(force));
        else if (tab === 'az') setAz(await window.lz.store.getAzGames(force));
        else setBoard(await window.lz.store.getLeaderboard(force));
      } catch (err: any) {
        notify(err?.message || 'Failed to load LewdZone community data', 'danger');
      } finally {
        setLoading(false);
      }
    },
    [tab, notify]
  );

  useEffect(() => {
    void load();
  }, [load]);

  const openExternal = (url: string) => {
    void window.lz.window
      .openExternal(url)
      .catch(() => notify('Could not open that LewdZone page.', 'danger'));
  };

  const azFiltered = useMemo(() => {
    const q = azFilter.trim().toLowerCase();
    const matches = q ? az.filter((g) => g.title.toLowerCase().includes(q)) : az;
    return { total: matches.length, visible: matches.slice(0, AZ_PAGE_SIZE) };
  }, [az, azFilter]);

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div>
          <h1>Community</h1>
          <p>Developers, member lists, news, the full game index, and LewdZone points.</p>
        </div>
        <Button variant="ghost" size="sm" onClick={() => void load(true)} disabled={loading}>
          <RefreshCw size={13} /> Refresh
        </Button>
      </div>

      <div className={styles.tabs}>
        {TABS.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              className={`${styles.tabBtn} ${tab === t.id ? styles.tabActive : ''}`}
              onClick={() => {
                setCommunityTab(t.id);
                setSelectedList(null);
              }}
            >
              <Icon size={14} /> {t.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <EmptyState
          icon={<RefreshCw size={20} />}
          title="Loading community data..."
          description="Fetching the latest content from LewdZone."
        />
      ) : tab === 'developers' ? (
        developers.length === 0 ? (
          <EmptyState icon={<Users size={22} />} title="No developers found" description="Try refreshing." />
        ) : (
          <div className={styles.devGrid}>
            {developers.map((dev) => (
              <button
                key={dev.slug}
                className={styles.devCard}
                onClick={() => openExternal(dev.url)}
                title={`Open ${dev.name} on LewdZone`}
              >
                {dev.covers.length > 0 ? (
                  <span className={styles.devCovers}>
                    {dev.covers.map((src, i) => (
                      <img
                        key={i}
                        src={src}
                        alt=""
                        loading="lazy"
                        className={blur ? styles.blurred : ''}
                      />
                    ))}
                  </span>
                ) : (
                  <span className={styles.devCoverFallback} aria-hidden="true">
                    {dev.name.slice(0, 1).toUpperCase()}
                  </span>
                )}
                <span className={styles.devNameRow}>
                  <span className={styles.devName}>{dev.name}</span>
                  <ArrowUpRight size={14} className={styles.devOpenIcon} />
                </span>
                <span className={styles.devMeta}>
                  {dev.gameCount !== undefined
                    ? `${dev.gameCount} game${dev.gameCount === 1 ? '' : 's'}`
                    : 'Developer'}
                  {dev.plays ? ` · ${dev.plays} plays` : ''}
                </span>
              </button>
            ))}
          </div>
        )
      ) : tab === 'lists' ? (
        selectedList ? (
          <ListGamesView item={selectedList} onBack={() => setSelectedList(null)} />
        ) : lists.length === 0 ? (
          <EmptyState icon={<List size={22} />} title="No lists found" description="Try refreshing." />
        ) : (
          <div className={styles.listGrid}>
            {lists.map((item) => (
              <button
                key={item.id}
                className={styles.listCard}
                onClick={() => setSelectedList(item)}
                aria-label={`Open list ${item.title}`}
              >
                {item.coverUrl ? (
                  <img
                    className={`${styles.listCover} ${blur ? styles.blurred : ''}`}
                    src={item.coverUrl}
                    alt=""
                    loading="lazy"
                  />
                ) : (
                  <div className={styles.listCoverPlaceholder}>
                    <List size={22} />
                  </div>
                )}
                <span className={styles.listDetails}>
                  <strong>{item.title}</strong>
                  {item.description && <span>{item.description}</span>}
                  <span className={styles.listStats}>
                    {[
                      item.gameCount !== undefined
                        ? `${item.gameCount} game${item.gameCount === 1 ? '' : 's'}`
                        : '',
                      item.viewCount !== undefined
                        ? `${item.viewCount.toLocaleString()} views`
                        : '',
                      item.isAutomatic ? 'Auto-updated' : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
              </button>
            ))}
          </div>
        )
      ) : tab === 'blog' ? (
        posts.length === 0 ? (
          <EmptyState icon={<Newspaper size={22} />} title="No posts found" description="Try refreshing." />
        ) : (
          <div className={styles.postList}>
            {posts.map((post) => (
              <button key={post.slug} className={styles.postCard} onClick={() => openExternal(post.url)}>
                <span className={styles.postBody}>
                  {post.date && <span className={styles.postDate}>{post.date}</span>}
                  <strong>{post.title}</strong>
                  {post.excerpt && <span className={styles.postExcerpt}>{post.excerpt}</span>}
                </span>
                <ArrowUpRight size={16} className={styles.postArrow} />
              </button>
            ))}
          </div>
        )
      ) : tab === 'az' ? (
        <>
          <div className={styles.azToolbar}>
            <div className={styles.azSearch}>
              <Search size={14} />
              <input
                placeholder={`Filter ${az.length.toLocaleString()} games...`}
                value={azFilter}
                onChange={(e) => setAzFilter(e.target.value)}
              />
            </div>
            <span className={styles.azCount}>
              {azFiltered.total.toLocaleString()} match{azFiltered.total === 1 ? '' : 'es'}
              {azFiltered.total > AZ_PAGE_SIZE ? ` · showing first ${AZ_PAGE_SIZE}` : ''}
            </span>
          </div>
          {azFiltered.visible.length === 0 ? (
            <EmptyState icon={<Gamepad2 size={22} />} title="No games match" description="Try another filter." />
          ) : (
            <div className={styles.azGrid}>
              {azFiltered.visible.map((g) => (
                <button key={g.slug} className={styles.azLink} onClick={() => openGame(g.slug)} title={g.title}>
                  {g.title}
                </button>
              ))}
            </div>
          )}
        </>
      ) : (
        <div className={styles.boardLayout}>
          <section className={styles.panel}>
            <h2>Top Users</h2>
            {board.topUsers.length === 0 ? (
              <p className={styles.muted}>No ranked members returned. Try refreshing.</p>
            ) : (
              board.topUsers.map((user, i) => (
                <button key={user.url} className={styles.userRow} onClick={() => openExternal(user.url)}>
                  <span className={styles.userRank}>#{i + 1}</span>
                  <span className={styles.userName}>{user.username}</span>
                  {user.tier && <Badge tone="accent">{user.tier}</Badge>}
                  {user.note && <span className={styles.userNote}>{user.note}</span>}
                </button>
              ))
            )}
          </section>
          <section className={styles.panel}>
            <h2>How Points Are Earned</h2>
            {board.rules.length === 0 ? (
              <p className={styles.muted}>Points rules unavailable.</p>
            ) : (
              board.rules.map((rule) => (
                <div key={rule.action} className={styles.ruleRow}>
                  <div>
                    <strong>{rule.action}</strong>
                    {rule.description && <span>{rule.description}</span>}
                  </div>
                  <div className={styles.rulePoints}>
                    <strong>{rule.points}</strong>
                    {rule.dailyCap && <span>{rule.dailyCap}</span>}
                  </div>
                </div>
              ))
            )}
          </section>
        </div>
      )}
    </div>
  );
};
