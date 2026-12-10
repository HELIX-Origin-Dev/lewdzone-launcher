import React from 'react';
import type { BadgeTone } from '@shared/format';
import { Badge } from '@/components/ui/Badge';
import styles from './CoverOverlayBadges.module.scss';

export interface CoverBadgeItem {
  key: string;
  label: React.ReactNode;
  tone?: BadgeTone;
}

export interface CoverOverlayBadgesProps {
  left?: Array<CoverBadgeItem | '' | 0 | false | null | undefined>;
  right?: Array<CoverBadgeItem | '' | 0 | false | null | undefined>;
}

/**
 * Shared high-contrast overlay badge bar for cover images and artwork thumbnails.
 * Renders a subtle top scrim gradient plus frosted dark pills so tags remain
 * crisp over white, bright, or high-contrast artwork across all pages.
 */
export const CoverOverlayBadges: React.FC<CoverOverlayBadgesProps> = ({ left = [], right = [] }) => {
  const leftItems = left.filter((item): item is CoverBadgeItem => Boolean(item));
  const rightItems = right.filter((item): item is CoverBadgeItem => Boolean(item));

  if (leftItems.length === 0 && rightItems.length === 0) return null;

  return (
    <div className={styles.topScrim}>
      <div className={styles.group}>
        {leftItems.map((item) => (
          <Badge key={item.key} overlay tone={item.tone || 'neutral'}>
            {item.label}
          </Badge>
        ))}
      </div>
      {rightItems.length > 0 && (
        <div className={`${styles.group} ${styles.rightGroup}`}>
          {rightItems.map((item) => (
            <Badge key={item.key} overlay tone={item.tone || 'neutral'}>
              {item.label}
            </Badge>
          ))}
        </div>
      )}
    </div>
  );
};
