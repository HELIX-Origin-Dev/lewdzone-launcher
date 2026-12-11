import React from 'react';
import { Gamepad2 } from 'lucide-react';
import { CoverOverlayBadges, type CoverOverlayBadgesProps } from '@/components/ui/CoverOverlayBadges';
import styles from './GameCover.module.scss';

export interface GameCoverProps extends CoverOverlayBadgesProps {
  src?: string;
  alt: string;
  blurred?: boolean;
  listMode?: boolean;
  className?: string;
  bottom?: React.ReactNode;
  onClick?: () => void;
}

/**
 * Shared cover artwork block for every game card surface (catalog, dashboard,
 * profile collections, library). Guarantees identical aspect ratio, cropping,
 * SFW blur behavior, overlay badges, and a real fallback when no artwork exists
 * instead of collapsing the card body.
 */
export const GameCover: React.FC<GameCoverProps> = ({
  src,
  alt,
  blurred = false,
  listMode = false,
  className = '',
  left,
  right,
  bottom,
  onClick,
}) => {
  return (
    <div
      className={`${styles.mediaWrap} ${listMode ? styles.list : ''} ${className}`.trim()}
      onClick={onClick}
    >
      {src ? (
        <img
          src={src}
          alt={alt}
          loading="lazy"
          className={`${styles.cover} ${blurred ? styles.blurred : ''}`}
        />
      ) : (
        <div className={styles.coverFallback}>
          <Gamepad2 size={30} />
        </div>
      )}
      <CoverOverlayBadges left={left} right={right} />
      {bottom}
    </div>
  );
};
