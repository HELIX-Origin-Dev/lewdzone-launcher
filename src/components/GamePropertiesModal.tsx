import React, { useEffect, useState } from 'react';
import { FolderOpen, HardDriveDownload, RotateCcw, Save, Tags, Trash2, Wrench } from 'lucide-react';
import type { LibraryGame, RpgMakerRtpStatus, SaveBackupSnapshot } from '@shared/types';
import { formatBytes, formatShortDate } from '@shared/format';
import { useLauncher } from '@/context/LauncherContext';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import styles from './GamePropertiesModal.module.scss';

export interface GamePropertiesModalProps {
  game: LibraryGame | null;
  onClose: () => void;
}

export const GamePropertiesModal: React.FC<GamePropertiesModalProps> = ({ game, onClose }) => {
  const { collections, notify } = useLauncher();
  const [savePaths, setSavePaths] = useState<string[]>([]);
  const [backups, setBackups] = useState<SaveBackupSnapshot[]>([]);
  const [rtpStatus, setRtpStatus] = useState<RpgMakerRtpStatus | null>(null);
  const [backupLabel, setBackupLabel] = useState('');
  const [busy, setBusy] = useState(false);

  const loadSaveData = async (slug: string) => {
    const [paths, bks, rtp] = await Promise.all([
      window.lz.library.detectSavePaths(slug),
      window.lz.library.listSaveBackups(slug),
      window.lz.library.checkRpgMakerRtp(slug),
    ]);
    setSavePaths(paths);
    setBackups(bks);
    setRtpStatus(rtp);
  };

  useEffect(() => {
    if (game) void loadSaveData(game.slug);
  }, [game?.slug, game?.customSaveDir]);

  if (!game) return null;

  const assigned = game.collections || [];

  const toggleCollection = async (colId: string) => {
    const next = assigned.includes(colId)
      ? assigned.filter((id) => id !== colId)
      : [...assigned, colId];
    await window.lz.library.setGameCollections(game.slug, next);
  };

  const onBackupNow = async () => {
    setBusy(true);
    try {
      const res = await window.lz.library.backupSaves(
        game.slug,
        backupLabel.trim() || `Manual Backup (v${game.installedVersion})`
      );
      if (res.ok) {
        notify(`Saved backup (${res.snapshot?.fileCount || 0} files)`, 'success');
        setBackupLabel('');
        await loadSaveData(game.slug);
      } else {
        notify(res.error || 'Backup failed', 'warning');
      }
    } finally {
      setBusy(false);
    }
  };

  const onRestore = async (bk: SaveBackupSnapshot) => {
    if (!window.confirm(`Restore "${bk.label}" into:\n${bk.sourcePath}\n\nExisting files there will be overwritten.`)) {
      return;
    }
    const res = await window.lz.library.restoreSaveBackup(game.slug, bk.id);
    if (res.ok) notify('Save snapshot restored successfully', 'success');
    else notify(res.error || 'Restore failed', 'danger');
  };

  const onDeleteBackup = async (backupId: string) => {
    await window.lz.library.deleteSaveBackup(game.slug, backupId);
    await loadSaveData(game.slug);
    notify('Backup snapshot deleted', 'info');
  };

  return (
    <Modal
      open={Boolean(game)}
      title={`Properties & Saves — ${game.title}`}
      subtitle={`v${game.installedVersion} · ${game.engine || 'Game'}`}
      wide
      onClose={onClose}
    >
      <section className={styles.section}>
        <h3>
          <Tags size={15} /> Collections
        </h3>
        <div className={styles.chips}>
          {collections.map((col) => {
            const active = assigned.includes(col.id);
            return (
              <button
                key={col.id}
                className={`${styles.colChip} ${active ? styles.colChipActive : ''}`}
                onClick={() => toggleCollection(col.id)}
              >
                <span className={styles.dot} style={{ background: col.color }} />
                {col.name}
              </button>
            );
          })}
        </div>
      </section>

      <section className={styles.section}>
        <h3>
          <Wrench size={15} /> Install &amp; Launch Target
        </h3>
        <div className={styles.pathRow}>
          <code title={game.executablePath || game.installDir}>
            {game.executablePath || 'Not configured'}
          </code>
          <Button
            variant="secondary"
            size="sm"
            onClick={async () => {
              const picked = await window.lz.window.pickExecutable(game.installDir);
              if (picked) {
                await window.lz.library.setExecutable(game.slug, picked);
                notify('Launch target updated', 'success');
              }
            }}
          >
            Change Executable
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => window.lz.window.openFolder(game.installDir)}
          >
            <FolderOpen size={13} />
          </Button>
        </div>
        {rtpStatus?.isRpgMaker && rtpStatus.note && (
          <p className={styles.muted} style={{ color: rtpStatus.requiredRtp ? '#fcd34d' : '#86efac' }}>
            RPG Maker Check: {rtpStatus.note}
          </p>
        )}
      </section>

      <section className={styles.section}>
        <h3>
          <Save size={15} /> Save-Game Backup &amp; Restore
        </h3>
        <div className={styles.pathRow}>
          <code title={savePaths[0] || game.customSaveDir || 'No save folder detected'}>
            {savePaths[0] || game.customSaveDir || 'No save folder detected yet'}
          </code>
          <Button
            variant="secondary"
            size="sm"
            onClick={async () => {
              const dir = await window.lz.window.pickDirectory();
              if (dir) {
                await window.lz.library.setCustomSaveDir(game.slug, dir);
                notify('Custom save folder saved', 'success');
              }
            }}
          >
            Set Save Folder
          </Button>
          {savePaths[0] && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => window.lz.window.openFolder(savePaths[0])}
            >
              <FolderOpen size={13} />
            </Button>
          )}
        </div>

        <div className={styles.backupBar}>
          <input
            placeholder="Optional snapshot note (e.g. Before Episode 8)..."
            value={backupLabel}
            onChange={(e) => setBackupLabel(e.target.value)}
          />
          <Button variant="primary" size="sm" disabled={busy} onClick={onBackupNow}>
            <HardDriveDownload size={13} /> Backup Now
          </Button>
        </div>

        {backups.length === 0 ? (
          <p className={styles.muted}>
            No save snapshots yet. Snapshots are also created automatically before in-place game updates.
          </p>
        ) : (
          <div className={styles.backupList}>
            {backups.map((bk) => (
              <div key={bk.id} className={styles.backupRow}>
                <div className={styles.backupInfo}>
                  <strong>{bk.label}</strong>
                  <span>
                    v{bk.gameVersion} · {formatShortDate(bk.createdAt)} · {bk.fileCount} files (
                    {formatBytes(bk.totalBytes)})
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <Button variant="secondary" size="sm" onClick={() => onRestore(bk)}>
                    <RotateCcw size={12} /> Restore
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => onDeleteBackup(bk.id)}>
                    <Trash2 size={12} />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </Modal>
  );
};
