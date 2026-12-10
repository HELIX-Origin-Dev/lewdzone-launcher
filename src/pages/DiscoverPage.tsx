import React, { useEffect, useState } from 'react';
import { ArrowRight, Clock, Flame, RefreshCw, Sparkles } from 'lucide-react';
import type { HomeData } from '@shared/types';
import { getGameStateTone } from '@shared/format';
import { useLauncher } from '@/context/LauncherContext';
import { GameCard } from '@/components/GameCard';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import styles from './DiscoverPage.module.scss';

export const DiscoverPage: React.FC = () => {
  const { openGame, navigate, catalogQuery, settings, syncDiscordUrl } = useLauncher();
  const [data, setData] = useState<HomeData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [heroIdx, setHeroIdx] = useState(0);

  const load = async (force = false) => {
    setLoading(true);
    setError(null);
    try {
      const res = await window.lz.store.getHome(force);
      setData(res);
      syncDiscordUrl(res.discordUrl);
    } catch (err: any) {
      setError(err?.message || 'Failed to load LewdZone storefront.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load(false);
  }, []);

  useEffect(() => {
    if (!data || data.featured.length <= 1) return;
    const t = setInterval(() => {
      setHeroIdx((prev) => (prev + 1) % data.featured.length);
    }, 6500);
    return () => clearInterval(t);
  }, [data]);

  if (loading && !data) {
    return (
      <div className={styles.page}>
        <div className={styles.skeletonHero} />
        <div className={styles.grid}>
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className={styles.skeletonCard} />
          ))}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <EmptyState
        icon={<RefreshCw size={22} />}
        title="Could not reach LewdZone"
        description={error || 'Check your internet connection and try refreshing the catalog.'}
        action={
          <Button variant="primary" onClick={() => load(true)}>
            <RefreshCw size={14} /> Retry
          </Button>
        }
      />
    );
  }

  const spotlight = data.featured[heroIdx] || data.popular[0];
  const blur = Boolean(settings?.sfwBlurCovers);

  return (
    <div className={styles.page}>
      {spotlight && (
        <section className={styles.hero}>
          {spotlight.coverUrl && (
            <img
              src={spotlight.coverUrl}
              alt={spotlight.title}
              className={`${styles.heroBg} ${blur ? styles.heroBgBlurred : ''}`}
            />
          )}
          <div className={styles.heroGradient} />
          <div className={styles.heroContent}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Badge overlay tone="accent">Featured Spotlight</Badge>
              {spotlight.engine && <Badge overlay tone="neutral">{spotlight.engine}</Badge>}
              {spotlight.state && (
                <Badge overlay tone={getGameStateTone(spotlight.state)}>{spotlight.state}</Badge>
              )}
              {spotlight.version && <Badge overlay tone="neutral">v{spotlight.version}</Badge>}
            </div>
            <h1 className={styles.heroTitle}>{spotlight.title}</h1>
            {spotlight.excerpt && <p className={styles.heroExcerpt}>{spotlight.excerpt}</p>}
            <div className={styles.heroActions}>
              <Button variant="primary" size="lg" onClick={() => openGame(spotlight.slug)}>
                View Game & Install <ArrowRight size={15} />
              </Button>
              <Button variant="secondary" size="lg" onClick={() => load(true)}>
                <RefreshCw size={14} /> Refresh
              </Button>
            </div>
          </div>

          {data.featured.length > 1 && (
            <div className={styles.heroDots}>
              {data.featured.map((g, i) => (
                <button
                  key={g.slug}
                  className={`${styles.dot} ${i === heroIdx ? styles.dotActive : ''}`}
                  onClick={() => setHeroIdx(i)}
                  aria-label={`Spotlight ${g.title}`}
                />
              ))}
            </div>
          )}
        </section>
      )}

      <section>
        <div className={styles.sectionHeader}>
          <h2>
            <Flame size={18} color="var(--lz-accent)" /> Popular Right Now
          </h2>
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              navigate('catalog', { catalogQuery: { ...catalogQuery, sort: 'Popularity', page: 1 } })
            }
          >
            Browse All <ArrowRight size={13} />
          </Button>
        </div>
        <div className={styles.grid}>
          {data.popular.slice(0, 8).map((g) => (
            <GameCard key={g.slug} game={g} />
          ))}
        </div>
      </section>

      <section>
        <div className={styles.sectionHeader}>
          <h2>
            <Clock size={18} color="#38bdf8" /> Recently Updated
          </h2>
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              navigate('catalog', { catalogQuery: { ...catalogQuery, sort: 'Last Update', page: 1 } })
            }
          >
            Browse All <ArrowRight size={13} />
          </Button>
        </div>
        <div className={styles.grid}>
          {data.recentlyUpdated.slice(0, 8).map((g) => (
            <GameCard key={g.slug} game={g} />
          ))}
        </div>
      </section>

      <section>
        <div className={styles.sectionHeader}>
          <h2>
            <Sparkles size={18} color="#22c55e" /> New Releases
          </h2>
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              navigate('catalog', { catalogQuery: { ...catalogQuery, sort: 'New to Old', page: 1 } })
            }
          >
            Browse All <ArrowRight size={13} />
          </Button>
        </div>
        <div className={styles.grid}>
          {data.newGames.slice(0, 8).map((g) => (
            <GameCard key={g.slug} game={g} />
          ))}
        </div>
      </section>
    </div>
  );
};
