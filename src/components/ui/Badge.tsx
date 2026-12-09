import React from 'react';
import type { BadgeTone } from '@shared/format';
import styles from './Badge.module.scss';

export interface BadgeProps {
  tone?: BadgeTone;
  overlay?: boolean;
  children: React.ReactNode;
  className?: string;
  title?: string;
}

export const Badge: React.FC<BadgeProps> = ({
  tone = 'neutral',
  overlay = false,
  children,
  className = '',
  title,
}) => (
  <span
    className={`${styles.badge} ${styles[tone]} ${overlay ? styles.overlay : ''} ${className}`}
    title={title}
  >
    {children}
  </span>
);
