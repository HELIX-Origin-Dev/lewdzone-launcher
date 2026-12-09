import React from 'react';
import type { BadgeTone } from '@shared/format';
import styles from './Badge.module.scss';

export interface BadgeProps {
  tone?: BadgeTone;
  children: React.ReactNode;
  className?: string;
  title?: string;
}

export const Badge: React.FC<BadgeProps> = ({ tone = 'neutral', children, className = '', title }) => (
  <span className={`${styles.badge} ${styles[tone]} ${className}`} title={title}>
    {children}
  </span>
);
