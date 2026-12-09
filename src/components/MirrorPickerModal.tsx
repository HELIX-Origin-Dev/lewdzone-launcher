import React, { useEffect, useMemo, useState } from 'react';
import { Download, Layers, ShieldCheck, Zap } from 'lucide-react';
import type { GameDetail, MirrorHealthRecord, MirrorLink, MirrorPlatform } from '@shared/types';
import { getHostMeta } from '@shared/hosts';
import { getPlatformLabel } from '@shared/format';
import { useLauncher } from '@/context/LauncherContext';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import styles from './MirrorPickerModal.module.scss';

export interface MirrorPickerModalProps {
  open: boolean;
  game: GameDetail;
  onClose: () => void;
  onSelectMirror: (mirror: MirrorLink) => void;
  onSelectSplitGroup: (mirrors: MirrorLink[]) => void;
}

export const MirrorPickerModal: React.FC<MirrorPickerModalProps> = ({
  open,
  game,
  onClose,
  onSelectMirror,
  onSelectSplitGroup,
}) => {
  const { preferredMirrorPlatform } = useLauncher();
  const availablePlatforms = useMemo(() => {
    const set = new Set<MirrorPlatform>();
    for (const m of game.mirrors) set.add(m.platform);
    return [...set];
  }, [game.mirrors]);

  const [platform, setPlatform] = useState<MirrorPlatform>(
    availablePlatforms.includes(preferredMirrorPlatform)
      ? preferredMirrorPlatform
      : availablePlatforms[0] || preferredMirrorPlatform
  );
  const [healthMap, setHealthMap] = useState<Record<string, MirrorHealthRecord>>({});

  useEffect(() => {
    if (!open) return;
    if (!availablePlatforms.includes(platform) && availablePlatforms.length > 0) {
      setPlatform(
        availablePlatforms.includes(preferredMirrorPlatform)
          ? preferredMirrorPlatform
          : availablePlatforms[0]
      );
    }
    window.lz.downloads
      .getMirrorHealth()
      .then(setHealthMap)
      .catch(() => setHealthMap({}));
  }, [open, game.slug, availablePlatforms, preferredMirrorPlatform]);

  const getHealth = (mirror: MirrorLink): MirrorHealthRecord | undefined => {
    if (mirror.token && healthMap[`tok:${mirror.token.slice(0, 48)}`]) {
      return healthMap[`tok:${mirror.token.slice(0, 48)}`];
    }
    if (mirror.directUrl && healthMap[`url:${mirror.directUrl}`]) {
      return healthMap[`url:${mirror.directUrl}`];
    }
    return healthMap[`id:${mirror.id}`];
  };

  const filtered = useMemo(
    () => game.mirrors.filter((m) => m.platform === platform),
    [game.mirrors, platform]
  );

  // Detect complete multi-part split groups on the same host
  const splitGroups = useMemo(() => {
    const groups = new Map<string, MirrorLink[]>();
    for (const m of filtered) {
      if (!m.splitGroup || !m.splitPart) continue;
      const key = `${m.host}::${m.splitGroup}`;
      const list = groups.get(key) || [];
      list.push(m);
      groups.set(key, list);
    }
    return [...groups.values()].filter((g) => g.length > 1);
  }, [filtered]);

  const official = filtered.filter((m) => m.source === 'official' && !m.splitPart);
  const community = filtered.filter((m) => m.source !== 'official' && !m.splitPart);

  const renderRow = (mirror: MirrorLink) => {
    const meta = getHostMeta(mirror.host);
    const isDead = mirror.tier === 'dead';
    const health = getHealth(mirror);
    return (
      <div key={mirror.id} className={styles.mirrorRow}>
        <div className={styles.mirrorInfo}>
          <div className={styles.mirrorTitle}>
            <span>{mirror.hostLabel}</span>
            {mirror.tier === 'native' && (
              <Badge tone="success" title="Direct automated streaming download">
                <Zap size={10} /> Auto
              </Badge>
            )}
            {mirror.tier === 'interactive' && (
              <Badge tone="info" title="Opens in ad-blocked Safe Download View">
                <ShieldCheck size={10} /> Safe View
              </Badge>
            )}
            {isDead && <Badge tone="danger">Legacy / Dead</Badge>}
            {health?.status === 'ok' && <Badge tone="success">Verified Live</Badge>}
            {health?.status === 'quota' && (
              <Badge tone="warning" title={health.detail}>
                Quota Cap
              </Badge>
            )}
            {health?.status === 'dead' && (
              <Badge tone="danger" title={health.detail}>
                404 / Expired
              </Badge>
            )}
            {health?.status === 'failed' && (
              <Badge tone="warning" title={health.detail}>
                Recent Error
              </Badge>
            )}
            <Badge tone="neutral">{mirror.variant}</Badge>
          </div>
          <div className={styles.mirrorMeta}>{meta.notes}</div>
        </div>
        <Button
          variant={mirror.tier === 'native' ? 'primary' : 'secondary'}
          size="sm"
          disabled={isDead}
          onClick={() => {
            onSelectMirror(mirror);
            onClose();
          }}
        >
          <Download size={13} /> Download
        </Button>
      </div>
    );
  };

  return (
    <Modal
      open={open}
      title={`Select Download Mirror — ${game.title}`}
      subtitle="Transfer links are resolved automatically via API with zero pop-under ads."
      wide
      onClose={onClose}
    >
      <div className={styles.tabs}>
        {availablePlatforms.map((p) => (
          <button
            key={p}
            className={`${styles.tab} ${platform === p ? styles.tabActive : ''}`}
            onClick={() => setPlatform(p)}
          >
            {getPlatformLabel(p)}
          </button>
        ))}
      </div>

      {splitGroups.length > 0 && (
        <div className={styles.section}>
          <h4 className={styles.sectionTitle}>Multi-Part Split Archives (Auto-Download & Extract)</h4>
          {splitGroups.map((group) => {
            const first = group[0];
            return (
              <div key={`${first.host}-${first.splitGroup}`} className={styles.splitCard}>
                <div className={styles.mirrorInfo}>
                  <div className={styles.mirrorTitle}>
                    <Layers size={14} />
                    <span>
                      {first.hostLabel} — {first.splitGroup} ({group.length} parts)
                    </span>
                  </div>
                  <div className={styles.mirrorMeta}>
                    Downloads all {group.length} parts sequentially and extracts automatically.
                  </div>
                </div>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    onSelectSplitGroup(group);
                    onClose();
                  }}
                >
                  <Download size={13} /> Install All Parts
                </Button>
              </div>
            );
          })}
        </div>
      )}

      {community.length > 0 && (
        <div className={styles.section}>
          <h4 className={styles.sectionTitle}>Community Mirrors (Fastest Uncapped Hosts)</h4>
          <div className={styles.list}>{community.map(renderRow)}</div>
        </div>
      )}

      {official.length > 0 && (
        <div className={styles.section}>
          <h4 className={styles.sectionTitle}>Official LewdZone Mirrors (3s Transfer Wait)</h4>
          <div className={styles.list}>{official.map(renderRow)}</div>
        </div>
      )}
    </Modal>
  );
};
