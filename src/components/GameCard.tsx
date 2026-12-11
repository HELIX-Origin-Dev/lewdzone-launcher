import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Eye } from 'lucide-react';
import type { GameSummary } from '@shared/types';
import { normalizeGameSummary } from '@shared/gameSummary';
import { getGameStateTone, getPlatformLabel } from '@shared/format';
import { useLauncher } from '@/context/LauncherContext';
import { GameCover } from '@/components/GameCover';
import styles from './GameCard.module.scss';

export interface GameCardProps {
  game: GameSummary;
  compact?: boolean;
  listMode?: boolean;
}

export const GameCard: React.FC<GameCardProps> = ({ game, compact = false, listMode = false }) => {
  const { openGame, libraryBySlug, settings } = useLauncher();
  const [hovered, setHovered] = useState(false);
  const [imgIdx, setImgIdx] = useState(0);

  const installedEntry = libraryBySlug.get(game.slug);
  const installed = Boolean(installedEntry);
  const blurred = Boolean(settings?.sfwBlurCovers);

  // Shared normalization keeps titles/covers consistent on every surface, and
  // installed library metadata fills gaps on sparse profile/remote cards.
  const display = useMemo(() => {
    const normalized = normalizeGameSummary(game);
    if (!installedEntry) return normalized;
    return {
      ...normalized,
      engine: normalized.engine || installedEntry.engine || '',
      version: normalized.version || installedEntry.installedVersion || '',
      platforms:
        normalized.platforms.length > 0
          ? normalized.platforms
          : installedEntry.platform
            ? [getPlatformLabel(installedEntry.platform)]
            : [],
    };
  }, [game, installedEntry]);

  const images = display.previewImages;
  useEffect(() => {
    if (!hovered || images.length <= 1) {
      setImgIdx(0);
      return;
    }
    const timer = setInterval(() => {
      setImgIdx((prev) => (prev + 1) % images.length);
    }, 1150);
    return () => clearInterval(timer);
  }, [hovered, images.length]);

  const activeSrc = images[imgIdx] || display.coverUrl;

  return (
    <button
      className={`${styles.card} ${listMode ? styles.listRow : ''}`}
      onClick={() => openGame(display.slug)}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <GameCover
        src={activeSrc}
        alt={display.title}
        blurred={blurred}
        listMode={listMode}
        left={[
          display.engine && { key: 'engine', tone: 'neutral', label: display.engine },
          installed && {
            key: 'installed',
            tone: 'success',
            label: (
              <>
                <CheckCircle2 size={11} /> Installed
              </>
            ),
          },
        ]}
        right={[
          display.state && {
            key: 'state',
            tone: getGameStateTone(display.state),
            label: display.state,
          },
        ]}
        bottom={
          (display.views || images.length > 1) && (
            <div className={styles.bottomOverlay}>
              <span>
                {display.views && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <Eye size={11} /> {display.views}
                  </span>
                )}
              </span>
              {images.length > 1 && (
                <span>
                  {imgIdx + 1}/{images.length}
                </span>
              )}
            </div>
          )
        }
      />

      <div className={styles.body}>
        <div className={styles.titleRow}>
          <h3 className={styles.title} title={display.title}>
            {display.title}
          </h3>
          {display.version && <span className={styles.version}>v{display.version}</span>}
        </div>

        {display.developer && <div className={styles.developer}>by {display.developer}</div>}
        {!compact && display.excerpt && <p className={styles.excerpt}>{display.excerpt}</p>}

        <div className={styles.footer}>
          <div className={styles.platforms}>
            {display.platforms.slice(0, 4).map((p) => (
              <span key={p} className={styles.platformPill}>
                {p}
              </span>
            ))}
          </div>
          {display.updatedAt && <span>{display.updatedAt}</span>}
        </div>
      </div>
    </button>
  );
};
