import React, { useState } from 'react';
import { CalendarClock, Play, RefreshCw, X } from 'lucide-react';
import { useLauncher } from '@/context/LauncherContext';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Modal } from '@/components/ui/Modal';
import styles from './UpdateCenterModal.module.scss';

function toLocalInputValue(date: Date): string {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function defaultScheduleValue(): string {
  const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
  d.setMinutes(0, 0, 0);
  return toLocalInputValue(d);
}

/**
 * Review available game updates, install them immediately through the
 * save-preserving Smart Install path, or schedule them for later. Scheduled
 * entries only notify when due — they never install on their own.
 */
export const UpdateCenterModal: React.FC = () => {
  const {
    updateCenterOpen,
    closeUpdateCenter,
    pendingUpdates,
    scheduledUpdates,
    runningSlugs,
    startGameUpdate,
    scheduleUpdate,
    cancelScheduledUpdate,
    checkForUpdates,
    notify,
  } = useLauncher();

  const [checking, setChecking] = useState(false);
  const [busySlug, setBusySlug] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  const now = Date.now();
  const scheduledSlugs = new Set(scheduledUpdates.map((s) => s.slug));
  const available = pendingUpdates.filter((g) => !scheduledSlugs.has(g.slug));

  const recheck = async () => {
    setChecking(true);
    try {
      const res = await checkForUpdates();
      notify(
        res.updatesFound > 0
          ? `Checked ${res.checked} games: ${res.updatesFound} update(s) available.`
          : `Checked ${res.checked} games: everything is up to date.`,
        res.updatesFound > 0 ? 'info' : 'success'
      );
    } catch {
      notify('Failed to check for updates', 'danger');
    } finally {
      setChecking(false);
    }
  };

  const startNow = async (slug: string) => {
    setBusySlug(slug);
    try {
      await startGameUpdate(slug);
    } finally {
      setBusySlug(null);
    }
  };

  const schedule = async (slug: string) => {
    const raw = drafts[slug] || defaultScheduleValue();
    const when = new Date(raw).getTime();
    setBusySlug(slug);
    try {
      await scheduleUpdate(slug, when);
    } finally {
      setBusySlug(null);
    }
  };

  return (
    <Modal
      open={updateCenterOpen}
      title="Game Updates"
      subtitle="Review updates, install now, or schedule for later. Smart Install preserves your saves, and nothing ever installs automatically."
      onClose={closeUpdateCenter}
      footer={
        <>
          <Button variant="secondary" onClick={() => void recheck()} disabled={checking}>
            <RefreshCw size={13} /> {checking ? 'Checking…' : 'Re-check Versions'}
          </Button>
          <Button variant="primary" onClick={closeUpdateCenter}>
            Done
          </Button>
        </>
      }
    >
      <div className={styles.sections}>
        <section className={styles.section}>
          <h3>Available updates ({available.length})</h3>
          {available.length === 0 ? (
            <EmptyState
              icon={<RefreshCw size={20} />}
              title="No pending updates"
              description="Games with a newer LewdZone version will appear here after a version check."
            />
          ) : (
            available.map((game) => {
              const running = runningSlugs.has(game.slug);
              return (
                <div key={game.slug} className={styles.row}>
                  <div className={styles.rowInfo}>
                    <strong>{game.title}</strong>
                    <span>
                      v{game.installedVersion || '?'} → v{game.latestKnownVersion || '?'}
                    </span>
                    {running && <Badge tone="warning">Running — stop before updating</Badge>}
                  </div>
                  <div className={styles.rowActions}>
                    <Button
                      variant="success"
                      size="sm"
                      disabled={running || busySlug === game.slug}
                      title={running ? 'Stop the game before updating its files' : 'Update now with Smart Install'}
                      onClick={() => void startNow(game.slug)}
                    >
                      <Play size={12} /> {busySlug === game.slug ? 'Starting…' : 'Update Now'}
                    </Button>
                    <input
                      type="datetime-local"
                      className={styles.whenInput}
                      value={drafts[game.slug] || defaultScheduleValue()}
                      onChange={(e) =>
                        setDrafts((prev) => ({ ...prev, [game.slug]: e.target.value }))
                      }
                      aria-label={`Schedule ${game.title} update`}
                    />
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={busySlug === game.slug}
                      onClick={() => void schedule(game.slug)}
                    >
                      <CalendarClock size={12} /> Schedule
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </section>

        <section className={styles.section}>
          <h3>Scheduled ({scheduledUpdates.length})</h3>
          {scheduledUpdates.length === 0 ? (
            <p className={styles.muted}>
              Nothing scheduled. Pick a time above and you will be notified when it is due.
            </p>
          ) : (
            [...scheduledUpdates]
              .sort((a, b) => a.scheduledAt - b.scheduledAt)
              .map((item) => {
                const due = item.scheduledAt <= now;
                const running = runningSlugs.has(item.slug);
                return (
                  <div key={item.slug} className={styles.row}>
                    <div className={styles.rowInfo}>
                      <strong>{item.title}</strong>
                      <span>{new Date(item.scheduledAt).toLocaleString()}</span>
                      {due && <Badge tone="accent">Due — confirm to install</Badge>}
                      {running && <Badge tone="warning">Running</Badge>}
                    </div>
                    <div className={styles.rowActions}>
                      <Button
                        variant="success"
                        size="sm"
                        disabled={running || busySlug === item.slug}
                        onClick={() => void startNow(item.slug)}
                      >
                        <Play size={12} /> Start Now
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={busySlug === item.slug}
                        onClick={() => void cancelScheduledUpdate(item.slug)}
                      >
                        <X size={12} /> Cancel
                      </Button>
                    </div>
                  </div>
                );
              })
          )}
        </section>
      </div>
    </Modal>
  );
};
