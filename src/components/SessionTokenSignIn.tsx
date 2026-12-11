import React, { useState } from 'react';
import { ExternalLink, KeyRound, ShieldCheck } from 'lucide-react';
import { LEWDZONE_SESSION_URL } from '@shared/links';
import { useLauncher } from '@/context/LauncherContext';
import { Button } from '@/components/ui/Button';
import styles from './SessionTokenSignIn.module.scss';

/**
 * Optional sign-in method for users who prefer not to type their password into
 * the launcher. They copy their Auth.js session cookie from a browser where
 * they are already signed in; the token stays in the encrypted session
 * partition and is verified against /api/auth/session before it is accepted.
 */
export const SessionTokenSignIn: React.FC = () => {
  const { importSessionToken, notify } = useLauncher();
  const [tokenInput, setTokenInput] = useState('');
  const [busy, setBusy] = useState(false);

  const openSessionPage = () => {
    void window.lz.window.openExternal(LEWDZONE_SESSION_URL);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tokenInput.trim() || busy) return;
    setBusy(true);
    try {
      await importSessionToken(tokenInput);
      setTokenInput('');
    } catch (err: any) {
      notify(err?.message || 'Session token sign-in failed', 'danger');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.box}>
      <div className={styles.heading}>
        <KeyRound size={15} />
        <h3>Use a browser session instead</h3>
      </div>
      <p>
        Optional: sign in without entering your password here. Your session token is kept in the
        launcher&apos;s encrypted session store and is never logged.
      </p>

      <ol className={styles.steps}>
        <li>Sign in to lewdzone.com in your normal browser.</li>
        <li>
          Open your session page to confirm you are logged in:{' '}
          <button type="button" className={styles.linkButton} onClick={openSessionPage}>
            Open session.json <ExternalLink size={11} />
          </button>
        </li>
        <li>
          In that browser open DevTools → Application (or Storage) → Cookies →
          https://lewdzone.com and copy the <strong>value</strong> of{' '}
          <code>__Secure-authjs.session-token</code>.
        </li>
        <li>Paste it below and save.</li>
      </ol>

      <form className={styles.formRow} onSubmit={submit}>
        <input
          type="password"
          placeholder="Paste session token"
          value={tokenInput}
          onChange={(e) => setTokenInput(e.target.value)}
          disabled={busy}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-label="LewdZone session token"
        />
        <Button type="submit" variant="primary" size="md" disabled={busy || !tokenInput.trim()}>
          {busy ? 'Verifying…' : 'Save Session'}
        </Button>
      </form>

      <p className={styles.note}>
        <ShieldCheck size={12} /> The <code>id</code> inside the session JSON is only your account
        ID and cannot sign you in — the cookie value above is required. Signing out of the launcher
        removes the imported token.
      </p>
    </div>
  );
};
