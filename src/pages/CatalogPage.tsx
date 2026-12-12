import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, LayoutGrid, List, RefreshCw, SearchX } from 'lucide-react';
import type { CatalogResult } from '@shared/types';
import { useLauncher } from '@/context/LauncherContext';
import { useRouteScrollRestoration } from '@/components/useRouteScrollRestoration';
import { FilterBar } from '@/components/FilterBar';
import { GameCard } from '@/components/GameCard';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import styles from './CatalogPage.module.scss';

export const CatalogPage: React.FC = () => {
  const { catalogQuery, setCatalogQuery, settings, updateSettings } = useLauncher();
  const [result, setResult] = useState<CatalogResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const isList = settings?.viewMode === 'list';

  useRouteScrollRestoration(result !== null && !loading);

  const fetchPage = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await window.lz.store.getCatalog(catalogQuery);
      setResult(res);
    } catch (err: any) {
      setError(err?.message || 'Failed to load catalog page.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchPage();
  }, [catalogQuery]);

  const page = catalogQuery.page || 1;
  const totalPages = result?.totalPages || 1;

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div>
          <h1>Browse Catalog</h1>
          <p>
            {result
              ? `Page ${result.page} of ${result.totalPages.toLocaleString()} · Showing ${result.games.length} titles`
              : 'Searching live LewdZone catalog...'}
          </p>
        </div>
        <div className={styles.headerControls}>
          <Button
            variant={isList ? 'secondary' : 'primary'}
            size="sm"
            onClick={() => updateSettings({ viewMode: 'grid' })}
            title="Grid View"
          >
            <LayoutGrid size={13} />
          </Button>
          <Button
            variant={isList ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => updateSettings({ viewMode: 'list' })}
            title="Compact List View"
          >
            <List size={13} />
          </Button>
          <Button variant="secondary" size="sm" onClick={fetchPage} disabled={loading}>
            <RefreshCw size={13} /> Refresh
          </Button>
        </div>
      </div>

      <FilterBar query={catalogQuery} onChange={setCatalogQuery} />

      {loading ? (
        <div className={styles.grid}>
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className={styles.skeleton} />
          ))}
        </div>
      ) : error ? (
        <EmptyState
          icon={<RefreshCw size={22} />}
          title="Catalog request failed"
          description={error}
          action={
            <Button variant="primary" onClick={fetchPage}>
              Try Again
            </Button>
          }
        />
      ) : !result || result.games.length === 0 ? (
        <EmptyState
          icon={<SearchX size={22} />}
          title="No games matched your filters"
          description="Try broadening your search terms, changing platform/engine filters, or clearing excluded tags."
        />
      ) : (
        <>
          <div className={isList ? styles.listLayout : styles.grid}>
            {result.games.map((g) => (
              <GameCard key={g.slug} game={g} listMode={isList} />
            ))}
          </div>

          <div className={styles.pagination}>
            <Button
              variant="secondary"
              disabled={page <= 1}
              onClick={() => setCatalogQuery({ ...catalogQuery, page: page - 1 })}
            >
              <ChevronLeft size={15} /> Previous
            </Button>
            <span className={styles.pageInfo}>
              Page {page} / {totalPages.toLocaleString()}
            </span>
            <Button
              variant="secondary"
              disabled={page >= totalPages}
              onClick={() => setCatalogQuery({ ...catalogQuery, page: page + 1 })}
            >
              Next <ChevronRight size={15} />
            </Button>
          </div>
        </>
      )}
    </div>
  );
};
