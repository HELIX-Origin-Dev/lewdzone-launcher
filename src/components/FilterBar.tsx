import React, { useEffect, useState } from 'react';
import { Filter, RotateCcw, Search, SlidersHorizontal, X } from 'lucide-react';
import type {
  CatalogQuery,
  EngineFilter,
  PlatformFilter,
  SortOption,
  StateFilter,
} from '@shared/types';
import { useLauncher } from '@/context/LauncherContext';
import { Button } from '@/components/ui/Button';
import styles from './FilterBar.module.scss';

export interface FilterBarProps {
  query: CatalogQuery;
  onChange: (next: CatalogQuery) => void;
}

const PLATFORMS: { value: PlatformFilter; label: string }[] = [
  { value: 'All', label: 'All Platforms' },
  { value: 'PC', label: 'Windows' },
  { value: 'Mac', label: 'macOS' },
  { value: 'Linux', label: 'Linux' },
  { value: 'Android', label: 'Android' },
];

const ENGINES: EngineFilter[] = [
  'All',
  'RenPy',
  'RPG Maker',
  'Unity',
  'Unreal Engine',
  'HTML',
  'Wolf RPG',
  'Godot',
  'Flash',
  'Other',
];

const STATES: StateFilter[] = ['All', 'Finished', 'Ongoing', 'Demo', 'Onhold', 'Abandoned'];

const SORTS: SortOption[] = [
  'Last Update',
  'Popularity',
  'Trending',
  'Rating',
  'New to Old',
  'Old to New',
];

export const FilterBar: React.FC<FilterBarProps> = ({ query, onChange }) => {
  const { catalogTags } = useLauncher();
  const [searchInput, setSearchInput] = useState(query.q || '');

  useEffect(() => {
    setSearchInput(query.q || '');
  }, [query.q]);
  const [showTags, setShowTags] = useState(false);
  const [tagSearch, setTagSearch] = useState('');

  const included = query.tags || [];
  const excluded = query.excludeTags || [];

  const applySearch = (e: React.FormEvent) => {
    e.preventDefault();
    onChange({ ...query, q: searchInput.trim(), page: 1 });
  };

  // Cycle tag state: neutral -> include -> exclude -> neutral
  const cycleTag = (slug: string) => {
    if (included.includes(slug)) {
      onChange({
        ...query,
        tags: included.filter((t) => t !== slug),
        excludeTags: [...excluded, slug],
        page: 1,
      });
    } else if (excluded.includes(slug)) {
      onChange({
        ...query,
        excludeTags: excluded.filter((t) => t !== slug),
        page: 1,
      });
    } else {
      onChange({
        ...query,
        tags: [...included, slug],
        page: 1,
      });
    }
  };

  const resetAll = () => {
    setSearchInput('');
    onChange({
      page: 1,
      q: '',
      platform: 'PC',
      engine: 'All',
      state: 'All',
      sort: 'Last Update',
      tags: [],
      excludeTags: [],
    });
  };

  const filteredTags = catalogTags.filter((t) =>
    t.label.toLowerCase().includes(tagSearch.trim().toLowerCase())
  );

  return (
    <div className={styles.bar}>
      <form className={styles.row} onSubmit={applySearch}>
        <div className={styles.searchWrap}>
          <Search size={15} className={styles.searchIcon} />
          <input
            className={styles.input}
            type="search"
            placeholder="Search titles, keywords..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
        </div>

        <select
          className={styles.select}
          value={query.platform || 'All'}
          onChange={(e) => onChange({ ...query, platform: e.target.value as PlatformFilter, page: 1 })}
        >
          {PLATFORMS.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>

        <select
          className={styles.select}
          value={query.engine || 'All'}
          onChange={(e) => onChange({ ...query, engine: e.target.value as EngineFilter, page: 1 })}
        >
          {ENGINES.map((eng) => (
            <option key={eng} value={eng}>
              {eng === 'All' ? 'All Engines' : eng}
            </option>
          ))}
        </select>

        <select
          className={styles.select}
          value={query.state || 'All'}
          onChange={(e) => onChange({ ...query, state: e.target.value as StateFilter, page: 1 })}
        >
          {STATES.map((st) => (
            <option key={st} value={st}>
              {st === 'All' ? 'All Statuses' : st}
            </option>
          ))}
        </select>

        <select
          className={styles.select}
          value={query.sort || 'Last Update'}
          onChange={(e) => onChange({ ...query, sort: e.target.value as SortOption, page: 1 })}
        >
          {SORTS.map((s) => (
            <option key={s} value={s}>
              Sort: {s}
            </option>
          ))}
        </select>

        <Button type="submit" variant="primary">
          <Filter size={14} /> Apply
        </Button>

        <Button type="button" variant="secondary" onClick={() => setShowTags((s) => !s)}>
          <SlidersHorizontal size={14} />
          Tags ({included.length + excluded.length})
        </Button>

        <Button type="button" variant="ghost" onClick={resetAll} title="Reset filters">
          <RotateCcw size={14} />
        </Button>
      </form>

      {(included.length > 0 || excluded.length > 0) && (
        <div className={styles.activeChips}>
          {included.map((slug) => (
            <button
              key={`inc-${slug}`}
              className={`${styles.chip} ${styles.tagIncluded}`}
              onClick={() =>
                onChange({ ...query, tags: included.filter((t) => t !== slug), page: 1 })
              }
            >
              + {catalogTags.find((t) => t.slug === slug)?.label || slug}
              <X size={11} />
            </button>
          ))}
          {excluded.map((slug) => (
            <button
              key={`exc-${slug}`}
              className={`${styles.chip} ${styles.tagExcluded}`}
              onClick={() =>
                onChange({ ...query, excludeTags: excluded.filter((t) => t !== slug), page: 1 })
              }
            >
              − {catalogTags.find((t) => t.slug === slug)?.label || slug}
              <X size={11} />
            </button>
          ))}
        </div>
      )}

      {showTags && (
        <div className={styles.tagsDrawer}>
          <div className={styles.tagsHeader}>
            <span>Click once to Include (green), twice to Exclude (red), third time to clear.</span>
            <input
              className={styles.input}
              style={{ width: 200, height: 30, paddingLeft: 10 }}
              placeholder="Filter tags..."
              value={tagSearch}
              onChange={(e) => setTagSearch(e.target.value)}
            />
          </div>
          <div className={styles.tagGrid}>
            {filteredTags.map((tag) => {
              const isInc = included.includes(tag.slug);
              const isExc = excluded.includes(tag.slug);
              return (
                <button
                  key={tag.slug}
                  type="button"
                  className={`${styles.tagBtn} ${isInc ? styles.tagIncluded : ''} ${isExc ? styles.tagExcluded : ''}`}
                  onClick={() => cycleTag(tag.slug)}
                >
                  {isInc ? '+ ' : isExc ? '− ' : ''}
                  {tag.label}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
