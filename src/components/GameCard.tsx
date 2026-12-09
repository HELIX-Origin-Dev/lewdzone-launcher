import React, { useEffect, useState } from 'react';
import { CheckCircle2, Eye } from 'lucide-react';
import type { GameSummary } from '@shared/types';
import { getGameStateTone } from '@shared/format';
import { useLauncher } from '@/context/LauncherContext';
import { Badge } from '@/components/ui/Badge';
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

  const installed = libraryBySlug.has(game.slug);
  const blurred = Boolean(settings?.sfwBlurCovers);
  const images = game.previewImages.length > 0 ? game.previewImages : game.coverUrl ? [game.coverUrl] : [];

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

  const activeSrc = images[imgIdx] || game.coverUrl;

  return (
    <button
      className={`${styles.card} ${listMode ? styles.listRow : ''}`}
      onClick={() => openGame(game.slug)}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div className={styles.mediaWrap}>
        {activeSrc && (
          <img
            src={activeSrc}
            alt={game.title}
            loading="lazy"
            className={`${styles.cover} ${blurred ? styles.blurred : ''}`}
          />
        )}
        <div className={styles.topBadges}>
          <div style={{ display: 'flex', gap: 5 }}>
            {game.engine && (
              <Badge overlay tone="neutral">
                {game.engine}
              </Badge>
            )}
            {installed && (
              <Badge overlay tone="success">
                <CheckCircle2 size={11} /> Installed
              </Badge>
            )}
          </div>
          {game.state && (
            <Badge overlay tone={getGameStateTone(game.state)}>
              {game.state}
            </Badge>
          )}
        </div>

        {(game.views || images.length > 1) && (
          <div className={styles.bottomOverlay}>
            <span>
              {game.views && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Eye size={11} /> {game.views}
                </span>
              )}
            </span>
            {images.length > 1 && (
              <span>
                {imgIdx + 1}/{images.length}
              </span>
            )}
          </div>
        )}
      </div>

      <div className={styles.body}>
        <div className={styles.titleRow}>
          <h3 className={styles.title} title={game.title}>
            {game.title}
          </h3>
          {game.version && <span className={styles.version}>v{game.version}</span>}
        </div>

        {game.developer && <div className={styles.developer}>by {game.developer}</div>}
        {!compact && game.excerpt && <p className={styles.excerpt}>{game.excerpt}</p>}

        <div className={styles.footer}>
          <div className={styles.platforms}>
            {game.platforms.slice(0, 4).map((p) => (
              <span key={p} className={styles.platformPill}>
                {p}
              </span>
            ))}
          </div>
          {game.updatedAt && <span>{game.updatedAt}</span>}
        </div>
      </div>
    </button>
  );
};
