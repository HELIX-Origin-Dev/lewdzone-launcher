import React, { useState } from 'react';
import { Lock } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import styles from './PrivacyLockOverlay.module.scss';

export interface PrivacyLockOverlayProps {
  onUnlocked: () => void;
}

export const PrivacyLockOverlay: React.FC<PrivacyLockOverlayProps> = ({ onUnlocked }) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pin.trim()) return;
    setChecking(true);
    setError('');
    try {
      const ok = await window.lz.privacy.verifyPin(pin);
      if (ok) {
        setPin('');
        onUnlocked();
      } else {
        setError('Incorrect PIN. Please try again.');
        setPin('');
      }
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className={styles.overlay}>
      <div className={styles.card}>
        <div className={styles.iconBox}>
          <Lock size={24} />
        </div>
        <h2>LewdZone Launcher Locked</h2>
        <p>Enter your Privacy PIN to unlock your storefront and library.</p>
        <form className={styles.form} onSubmit={onSubmit}>
          <input
            autoFocus
            type="password"
            inputMode="numeric"
            placeholder="••••"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
          />
          {error && <div className={styles.error}>{error}</div>}
          <Button type="submit" variant="primary" size="lg" fullWidth disabled={checking || !pin.trim()}>
            {checking ? 'Verifying...' : 'Unlock'}
          </Button>
        </form>
      </div>
    </div>
  );
};
