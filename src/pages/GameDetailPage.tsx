import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Download,
  ExternalLink,
  Flag,
  FolderOpen,
  Globe,
  Heart,
  Lock,
  MessageSquare,
  PenLine,
  Play,
  RefreshCw,
  Server,
  Square,
  Star,
} from 'lucide-react';
import type {
  GameCommentItem,
  GameDetail,
  GameReviewSummary,
  GameStatsSummary,
  MirrorPlatform,
} from '@shared/types';
import { getGameStateTone, getPlatformLabel } from '@shared/format';
import { LEWDZONE_BASE_URL } from '@shared/lewdzoneParser';
import { useLauncher } from '@/context/LauncherContext';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { Modal } from '@/components/ui/Modal';
import { GameCard } from '@/components/GameCard';
import { MirrorPickerModal } from '@/components/MirrorPickerModal';
import styles from './GameDetailPage.module.scss';

export interface GameDetailPageProps {
  slug: string;
}

const RATING_LABELS = ['', 'Terrible', 'Poor', 'Okay', 'Good', 'Excellent'];
const REVIEW_MAX_LENGTH = 2000;

export const GameDetailPage: React.FC<GameDetailPageProps> = ({ slug }) => {
  const {
    libraryBySlug,
    runningSlugs,
    downloads,
    settings,
    authState,
    preferredMirrorPlatform,
    navigate,
    catalogQuery,
    smartInstall,
    installMirror,
    installSplitGroup,
    launchGame,
    stopGame,
    toggleFavorite,
    notify,
  } = useLauncher();

  const [game, setGame] = useState<GameDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mirrorOpen, setMirrorOpen] = useState(false);
  const [lightboxImg, setLightboxImg] = useState<string | null>(null);
  const [targetPlatform, setTargetPlatform] = useState<MirrorPlatform>(preferredMirrorPlatform);
  const [installingExtraUrl, setInstallingExtraUrl] = useState<string | null>(null);
  const [remoteFav, setRemoteFav] = useState<boolean>(false);
  const [selectedVer, setSelectedVer] = useState<string | undefined>(undefined);
  const [versionNotesHtml, setVersionNotesHtml] = useState<string | null>(null);
  const [stats, setStats] = useState<GameStatsSummary | null>(null);
  const [comments, setComments] = useState<GameCommentItem[]>([]);
  const [commentsTotal, setCommentsTotal] = useState(0);
  const [commentDraft, setCommentDraft] = useState('');
  const [commentBusy, setCommentBusy] = useState(false);
  const [reviewSummary, setReviewSummary] = useState<GameReviewSummary | null>(null);
  const [ratingScore, setRatingScore] = useState(0);
  const [hoverScore, setHoverScore] = useState(0);
  const [reviewDraft, setReviewDraft] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('Link is dead / 404');
  const [reportHost, setReportHost] = useState('');
  const [reportDetails, setReportDetails] = useState('');
  const [reportBusy, setReportBusy] = useState(false);

  const load = async (force = false, ver?: string, versionId?: number) => {
    setLoading(true);
    setError(null);
    try {
      const detail = await window.lz.store.getGameDetail(slug, force, ver);
      setGame(detail);
      const plats = [...new Set(detail.mirrors.filter((m) => m.tier !== 'dead').map((m) => m.platform))];
      if (plats.length > 0) {
        setTargetPlatform(plats.includes(preferredMirrorPlatform) ? preferredMirrorPlatform : plats[0]);
      }
      if (versionId) {
        window.lz.store
          .getVersionNotes(slug, versionId)
          .then((html) => setVersionNotesHtml(html || null))
          .catch(() => setVersionNotesHtml(null));
      } else {
        setVersionNotesHtml(null);
      }
      window.lz.store
        .getGameStats(slug)
        .then(setStats)
        .catch(() => setStats(null));
      if (detail.postId > 0) {
        window.lz.store
          .getGameComments(detail.postId)
          .then((res) => {
            setComments(res.comments);
            setCommentsTotal(res.totalCount);
          })
          .catch(() => {
            setComments([]);
            setCommentsTotal(0);
          });
        window.lz.auth
          .getGameReviews(detail.postId)
          .then((summary) => {
            setReviewSummary(summary);
            setRatingScore(summary.userRating || 0);
            setReviewError(null);
          })
          .catch((err) => {
            setReviewSummary(null);
            setReviewError(err instanceof Error ? err.message : 'Could not load rating details.');
          });
      } else {
        setReviewSummary(null);
        setRatingScore(0);
        setReviewError(null);
      }
      if (detail.postId > 0 && authState.isAuthenticated) {
        window.lz.auth
          .getGameStates([detail.postId])
          .then((st) => setRemoteFav(Boolean(st.favorites[detail.postId])))
          .catch(() => undefined);
      } else {
        setRemoteFav(false);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load game details.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setSelectedVer(undefined);
    void load(false, undefined);
  }, [slug, authState.isAuthenticated]);

  const submitComment = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!game || !commentDraft.trim() || commentBusy) return;
    if (!authState.isAuthenticated) {
      notify('Sign in with your LewdZone username and password to comment.', 'info');
      navigate('profile');
      return;
    }

    const body = commentDraft.trim();
    setCommentBusy(true);
    try {
      const result = await window.lz.auth.submitGameComment(game.postId, body);
      setCommentDraft('');
      if (result.held) {
        notify(result.message || 'Your comment is awaiting moderation.', 'info');
        return;
      }

      const comment: GameCommentItem = {
        id: result.commentId || -Date.now(),
        body,
        score: 0,
        username: authState.user?.name || 'Member',
        createdAt: new Date().toISOString(),
        repliesCount: 0,
      };
      setComments((current) => [comment, ...current].slice(0, 12));
      setCommentsTotal((total) => total + 1);
      notify(result.message || 'Comment posted.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to submit your comment.', 'danger');
    } finally {
      setCommentBusy(false);
    }
  };

  const submitReview = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!game || reviewBusy || ratingScore < 1 || ratingScore > 5) return;
    if (!authState.isAuthenticated) {
      notify('Sign in with your LewdZone username and password to rate or review this game.', 'info');
      navigate('profile');
      return;
    }

    setReviewBusy(true);
    try {
      const result = await window.lz.auth.submitGameReview(
        game.postId,
        ratingScore,
        reviewDraft.trim() || undefined
      );
      setRatingScore(result.userRating);
      setReviewDraft('');
      setReviewSummary((current) =>
        current
          ? {
              ...current,
              userRating: result.userRating,
              totalCount: current.userRating === null ? current.totalCount + 1 : current.totalCount,
            }
          : current
      );
      notify(result.message || 'Your rating was saved.', 'success');
      try {
        const refreshed = await window.lz.auth.getGameReviews(game.postId);
        setReviewSummary(refreshed);
        setRatingScore(refreshed.userRating || result.userRating);
        setReviewError(null);
      } catch (err) {
        setReviewError(
          err instanceof Error
            ? `Rating saved, but the updated summary could not be loaded: ${err.message}`
            : 'Rating saved, but the updated summary could not be loaded.'
        );
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to submit your rating.', 'danger');
    } finally {
      setReviewBusy(false);
    }
  };

  if (loading) {
    return (
      <EmptyState
        icon={<RefreshCw size={20} />}
        title="Loading game page..."
        description="Fetching metadata, gallery screenshots, and mirror index from LewdZone."
      />
    );
  }

  if (error || !game) {
    return (
      <EmptyState
        icon={<RefreshCw size={20} />}
        title="Unable to load game"
        description={error || 'The game page could not be parsed.'}
        action={
          <Button variant="primary" onClick={() => load(true)}>
            Retry
          </Button>
        }
      />
    );
  }

  const installed = libraryBySlug.get(game.slug);
  const isRunning = runningSlugs.has(game.slug);
  const activeDownload = downloads.find(
    (d) =>
      d.gameSlug === game.slug &&
      d.stage !== 'completed' &&
      d.stage !== 'failed' &&
      d.stage !== 'cancelled'
  );
  const blur = Boolean(settings?.sfwBlurCovers);
  const availablePlatforms = [
    ...new Set(game.mirrors.filter((m) => m.tier !== 'dead').map((m) => m.platform)),
  ];
  const hasDownloadMirrors = availablePlatforms.length > 0;
  const versionOptions = [...(game.versions || [])].sort(
    (a, b) => Number(Boolean(b.latest)) - Number(Boolean(a.latest))
  );
  const activeVersion =
    versionOptions.find((version) =>
      selectedVer
        ? version.label.replace(/^v\.?\s*/i, '') === selectedVer
        : Boolean(version.latest)
    ) || versionOptions[0];
  const displayedTags = game.tags.slice(0, 6);

  return (
    <div className={styles.page}>
      <section className={styles.banner}>
        {game.coverUrl && (
          <img
            src={game.coverUrl}
            alt={game.title}
            className={`${styles.bannerImg} ${blur ? styles.blurred : ''}`}
          />
        )}
        <div className={styles.bannerOverlay} />

        <div className={styles.bannerInner}>
          <div className={styles.titleBlock}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {game.engine && <Badge overlay tone="neutral">{game.engine}</Badge>}
              {game.state && <Badge overlay tone={getGameStateTone(game.state)}>{game.state}</Badge>}
              {game.version && <Badge overlay tone="accent">v{game.version}</Badge>}
              {game.rating.votes > 0 && (
                <Badge overlay tone="warning">
                  <Star size={11} /> {game.rating.average.toFixed(2)} ({game.rating.votes})
                </Badge>
              )}
              {installed?.hasUpdate && <Badge overlay tone="info">Update Available</Badge>}
            </div>

            <h1>{game.title}</h1>

            <div className={styles.devRow}>
              <span>by {game.developer}</span>
              {game.developerUrl && (
                <button
                  className={styles.devLink}
                  style={{ background: 'none', border: 'none', padding: 0 }}
                  onClick={() => window.lz.window.openExternal(game.developerUrl!)}
                >
                  Support Developer <ExternalLink size={12} />
                </button>
              )}
            </div>
          </div>

          <div className={styles.ctaGroup}>
            {installed ? (
              <>
                {isRunning ? (
                  <Button variant="danger" size="lg" onClick={() => stopGame(game.slug)}>
                    <Square size={15} /> Stop Game
                  </Button>
                ) : (
                  <Button variant="success" size="lg" onClick={() => launchGame(game.slug)}>
                    <Play size={15} /> Play Now
                  </Button>
                )}
                <Button
                  variant="secondary"
                  size="lg"
                  onClick={() => window.lz.window.openFolder(installed.installDir)}
                >
                  <FolderOpen size={15} /> Folder
                </Button>
              </>
            ) : null}

            {activeDownload ? (
              <Button variant="primary" size="lg" onClick={() => navigate('downloads')}>
                <Download size={15} />
                {activeDownload.stage === 'extracting'
                  ? `Extracting ${activeDownload.progress}%`
                  : `Downloading ${activeDownload.progress}%`}
              </Button>
            ) : hasDownloadMirrors ? (
              <>
                {availablePlatforms.length > 1 && (
                  <select
                    className={styles.platformSelect}
                    value={targetPlatform}
                    onChange={(e) => setTargetPlatform(e.target.value as MirrorPlatform)}
                    aria-label="Target platform"
                  >
                    {availablePlatforms.map((p) => (
                      <option key={p} value={p}>
                        {getPlatformLabel(p)}
                      </option>
                    ))}
                  </select>
                )}
                <Button
                  variant="primary"
                  size="lg"
                  onClick={() => smartInstall(game, targetPlatform)}
                >
                  <Download size={15} />{' '}
                  {installed
                    ? 'Reinstall / Update'
                    : `Install (${getPlatformLabel(targetPlatform)})`}
                </Button>
                <Button variant="secondary" size="lg" onClick={() => setMirrorOpen(true)}>
                  <Server size={15} /> Mirrors ({game.mirrors.length})
                </Button>
              </>
            ) : null}

            {(game.postId > 0 || installed) && (
              <Button
                variant="secondary"
                size="lg"
                onClick={async () => {
                  if (!authState.isAuthenticated && !installed) {
                    notify('Sign in with your LewdZone username and password to favorite this game.', 'info');
                    navigate('profile');
                    return;
                  }
                  try {
                    const nextFavorite = await toggleFavorite(game.slug, game.postId);
                    setRemoteFav(authState.isAuthenticated && nextFavorite);
                    notify(
                      nextFavorite ? 'Added to Favorites' : 'Removed from Favorites',
                      'success'
                    );
                  } catch (err) {
                    notify(err instanceof Error ? err.message : 'Failed to update Favorites.', 'danger');
                  }
                }}
                title={(Boolean(installed?.favorite) || remoteFav) ? 'Remove from Favorites' : 'Add to Favorites'}
              >
                <Heart
                  size={15}
                  fill={Boolean(installed?.favorite) || remoteFav ? 'var(--lz-accent)' : 'none'}
                  color={Boolean(installed?.favorite) || remoteFav ? 'var(--lz-accent)' : 'currentColor'}
                />
                <span>{Boolean(installed?.favorite) || remoteFav ? 'Favorited' : 'Favorite'}</span>
              </Button>
            )}

            {game.webPlayUrls.length > 0 && (
              <Button
                variant={hasDownloadMirrors ? 'secondary' : 'primary'}
                size="lg"
                onClick={() =>
                  window.lz.window.openWebGame(game.title, game.webPlayUrls[0].url)
                }
              >
                <Globe size={15} /> Play Online (Ad-Blocked)
              </Button>
            )}
          </div>
        </div>
      </section>

      <div className={styles.layout}>
        <div className={styles.mainCol}>
          {!authState.isAuthenticated && Boolean(game.lockedMirrorsCount) && (
            <section
              className={styles.panel}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Lock size={16} color="var(--lz-accent)" />
                <div>
                  <strong>{game.lockedMirrorsCount} community mirrors locked</strong>
                  {game.lockedMirrorsSummary && (
                    <div style={{ fontSize: 12, opacity: 0.78 }}>{game.lockedMirrorsSummary}</div>
                  )}
                </div>
              </div>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  notify('Sign in with your LewdZone username and password to unlock community mirrors.', 'info');
                  navigate('profile');
                }}
              >
                Sign In to Unlock
              </Button>
            </section>
          )}

          {game.screenshots.length > 0 && (
            <section className={styles.panel}>
              <h2>Screenshots ({game.screenshots.length})</h2>
              <div className={styles.gallery}>
                {game.screenshots.map((src) => (
                  <button
                    key={src}
                    className={styles.shotBtn}
                    onClick={() => setLightboxImg(src)}
                  >
                    <img
                      src={src}
                      alt={`${game.title} screenshot`}
                      loading="lazy"
                      className={blur ? styles.blurred : ''}
                    />
                  </button>
                ))}
              </div>
            </section>
          )}

          <section className={styles.panel}>
            <h2>Overview</h2>
            <p className={styles.synopsis}>{game.synopsis}</p>
          </section>

          {(versionNotesHtml || game.changelogHtml) && (
            <section className={styles.panel}>
              <h2>What&apos;s New in v{selectedVer || game.version}</h2>
              <div
                className={styles.changelog}
                dangerouslySetInnerHTML={{ __html: versionNotesHtml || game.changelogHtml || '' }}
              />
            </section>
          )}

          {game.postId > 0 && (
            <section className={styles.panel}>
              <h2>
                <Star size={16} /> Rate &amp; Review
              </h2>
              {reviewError && <p className={styles.reviewError}>{reviewError}</p>}
              <div className={styles.reviewLayout}>
                <div className={styles.reviewScoreCard}>
                  {reviewSummary ? (
                    <>
                      <span className={styles.reviewScoreValue}>
                        {reviewSummary.totalCount > 0 ? reviewSummary.average.toFixed(2) : '—'}
                      </span>
                      <div
                        className={styles.avgStars}
                        aria-label={`Average rating ${reviewSummary.average.toFixed(2)} out of 5`}
                      >
                        <div className={styles.avgStarsRow}>
                          {[1, 2, 3, 4, 5].map((s) => (
                            <Star key={s} size={15} />
                          ))}
                        </div>
                        <div
                          className={styles.avgStarsFill}
                          style={{
                            width: `${Math.min(100, Math.max(0, (reviewSummary.average / 5) * 100))}%`,
                          }}
                        >
                          <div className={styles.avgStarsRow}>
                            {[1, 2, 3, 4, 5].map((s) => (
                              <Star key={s} size={15} />
                            ))}
                          </div>
                        </div>
                      </div>
                      <span className={styles.reviewScoreCount}>
                        {reviewSummary.totalCount > 0
                          ? `${reviewSummary.totalCount.toLocaleString()} ratings`
                          : 'No ratings yet'}
                      </span>
                    </>
                  ) : !reviewError ? (
                    <span className={styles.reviewScoreCount}>Loading rating details...</span>
                  ) : null}
                </div>

                <div className={styles.reviewInteract}>
                  {authState.isAuthenticated ? (
                    <form className={styles.reviewForm} onSubmit={submitReview}>
                      <div className={styles.ratingHeader}>
                        <span className={styles.ratingLabel}>Your rating</span>
                        {reviewSummary?.userRating ? (
                          <span className={styles.userRatingPill}>
                            Saved: {reviewSummary.userRating}/5
                          </span>
                        ) : null}
                      </div>
                      <div
                        className={styles.ratingStars}
                        role="radiogroup"
                        aria-label="Your rating"
                        onMouseLeave={() => setHoverScore(0)}
                      >
                        {[1, 2, 3, 4, 5].map((score) => (
                          <button
                            key={score}
                            type="button"
                            role="radio"
                            aria-checked={ratingScore === score}
                            aria-label={`${score} star${score === 1 ? '' : 's'} — ${RATING_LABELS[score]}`}
                            className={`${styles.ratingStar} ${
                              (hoverScore || ratingScore) >= score ? styles.ratingStarActive : ''
                            }`}
                            onMouseEnter={() => setHoverScore(score)}
                            onFocus={() => setHoverScore(score)}
                            onBlur={() => setHoverScore(0)}
                            onClick={() => setRatingScore(score)}
                            disabled={reviewBusy}
                          >
                            <Star size={24} />
                          </button>
                        ))}
                        <span className={styles.ratingHint}>
                          {(hoverScore || ratingScore) > 0
                            ? `${hoverScore || ratingScore}/5 · ${RATING_LABELS[hoverScore || ratingScore]}`
                            : 'Select a star to rate'}
                        </span>
                      </div>
                      <details className={styles.reviewOptional}>
                        <summary>
                          <PenLine size={13} /> Write an optional review
                        </summary>
                        <textarea
                          className={`${styles.commentInput} ${styles.reviewText}`}
                          aria-label="Optional written review"
                          placeholder="What did you like or dislike? Written reviews need 200+ characters and staff approval on LewdZone."
                          rows={4}
                          maxLength={REVIEW_MAX_LENGTH}
                          value={reviewDraft}
                          onChange={(event) => setReviewDraft(event.target.value)}
                          disabled={reviewBusy}
                        />
                        <div className={styles.reviewMeta}>
                          <span>
                            {reviewDraft.trim().length > 0 && reviewDraft.trim().length < 200
                              ? `${200 - reviewDraft.trim().length} more characters recommended for approval`
                              : 'Reviews are public on LewdZone'}
                          </span>
                          <span>
                            {reviewDraft.length}/{REVIEW_MAX_LENGTH}
                          </span>
                        </div>
                      </details>
                      <div className={styles.reviewActions}>
                        <Button
                          type="submit"
                          variant="primary"
                          size="sm"
                          disabled={reviewBusy || ratingScore < 1}
                        >
                          {reviewBusy
                            ? 'Saving…'
                            : reviewSummary?.userRating
                              ? 'Update Rating'
                              : 'Submit Rating'}
                        </Button>
                        {reviewDraft.trim() && (
                          <span className={styles.reviewActionsNote}>Includes your written review</span>
                        )}
                      </div>
                    </form>
                  ) : (
                    <div className={styles.commentSignIn}>
                      <span>Sign in to rate or review this game.</span>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          notify('Sign in with your LewdZone username and password to rate or review.', 'info');
                          navigate('profile');
                        }}
                      >
                        Sign In
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            </section>
          )}

          {game.postId > 0 && (
            <section className={styles.panel}>
              <h2>
                <MessageSquare size={16} /> Community Comments ({commentsTotal})
              </h2>
              {authState.isAuthenticated ? (
                <details className={styles.commentDisclosure}>
                  <summary>Add a comment</summary>
                  <form className={styles.commentForm} onSubmit={submitComment}>
                    <textarea
                      className={styles.commentInput}
                      aria-label="Write a comment"
                      placeholder="Write a comment..."
                      rows={3}
                      value={commentDraft}
                      onChange={(event) => setCommentDraft(event.target.value)}
                      disabled={commentBusy}
                    />
                    <Button
                      type="submit"
                      variant="primary"
                      size="sm"
                      disabled={commentBusy || !commentDraft.trim()}
                    >
                      {commentBusy ? 'Posting...' : 'Post'}
                    </Button>
                  </form>
                </details>
              ) : (
                <div className={styles.commentSignIn}>
                  <span>Sign in to join the conversation.</span>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      notify('Sign in with your LewdZone username and password to comment.', 'info');
                      navigate('profile');
                    }}
                  >
                    Sign In
                  </Button>
                </div>
              )}
              {comments.length > 0 ? (
                <div className={styles.commentList}>
                  {comments.slice(0, 3).map((c) => (
                    <div key={c.id} className={styles.commentItem}>
                      <div className={styles.commentMeta}>
                        <strong>{c.username}</strong>
                        <span>
                          {c.score !== 0 ? `${c.score > 0 ? '+' : ''}${c.score} · ` : ''}
                          {c.createdAt ? new Date(c.createdAt).toLocaleDateString() : ''}
                        </span>
                      </div>
                      <p className={styles.commentBody}>{c.body}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className={styles.commentEmpty}>No comments yet.</p>
              )}
            </section>
          )}

          {(game.installNotes || game.systemRequirements) && (
            <section className={styles.panel}>
              <h2>Install &amp; System Notes</h2>
              {game.installNotes && <p className={styles.synopsis}>{game.installNotes}</p>}
              {game.systemRequirements && (
                <p className={styles.synopsis} style={{ marginTop: 10 }}>
                  {game.systemRequirements}
                </p>
              )}
            </section>
          )}
        </div>

        <aside className={styles.sideCol}>
          <section className={styles.panel}>
            <h2>Game Info</h2>
            <div className={styles.metaList}>
              <div className={styles.metaRow}>
                <span>Version</span>
                {versionOptions.length > 1 && activeVersion ? (
                  <select
                    className={styles.versionSelect}
                    value={activeVersion.label}
                    aria-label="Game version"
                    onChange={(event) => {
                      const version = versionOptions.find((item) => item.label === event.target.value);
                      if (!version) return;
                      const nextVer = version.latest
                        ? undefined
                        : version.label.replace(/^v\.?\s*/i, '');
                      setSelectedVer(nextVer);
                      void load(false, nextVer, version.id);
                    }}
                  >
                    {versionOptions.map((version) => (
                      <option key={`${version.label}-${version.href}`} value={version.label}>
                        {version.label.replace(/^v\.?\s*/i, '')}
                        {version.latest ? ' (Latest)' : ''}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span>{selectedVer || game.version || '—'}</span>
                )}
              </div>
              <div className={styles.metaRow}>
                <span>Status</span>
                <span>{game.state || '—'}</span>
              </div>
              <div className={styles.metaRow}>
                <span>Engine</span>
                <span>{game.engine || '—'}</span>
              </div>
              <div className={styles.metaRow}>
                <span>File Size</span>
                <span>{game.gameSize || '—'}</span>
              </div>
              <div className={styles.metaRow}>
                <span>Release Date</span>
                <span>{game.releaseDate || '—'}</span>
              </div>
              <div className={styles.metaRow}>
                <span>Censorship</span>
                <span>{game.censorship || '—'}</span>
              </div>
              <div className={styles.metaRow}>
                <span>Views</span>
                <span>{game.views || '—'}</span>
              </div>
              <div className={styles.metaRow}>
                <span>Mirrors</span>
                <span>{game.mirrors.length} available</span>
              </div>
              {stats && stats.downloadsLast30 > 0 && (
                <div className={styles.metaRow}>
                  <span>30d Downloads</span>
                  <span>{stats.downloadsLast30.toLocaleString()}</span>
                </div>
              )}
            </div>
          </section>

          {displayedTags.length > 0 && (
            <section className={styles.panel}>
              <h2>Genres &amp; Tags</h2>
              <div className={styles.tagsWrap}>
                {displayedTags.map((t) => (
                  <button
                    key={t.slug}
                    className={styles.tagChip}
                    onClick={() =>
                      navigate('catalog', {
                        catalogQuery: { ...catalogQuery, tags: [t.slug], page: 1 },
                      })
                    }
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </section>
          )}

          {game.extras.length > 0 && (
            <section className={styles.panel}>
              <h2>
                <BookOpen size={15} /> Walkthroughs &amp; Extras
              </h2>
              <div className={styles.extraList}>
                {game.extras.slice(0, 8).map((ex) => {
                  const isArticle = ex.category === 'guide';
                  return (
                    <div key={ex.url} className={styles.extraRow}>
                      <div className={styles.extraInfo}>
                        <span className={styles.extraTitle} title={ex.label}>
                          {ex.label}
                        </span>
                        <span className={styles.extraSub}>
                          <span className={styles.extraCat}>{ex.category}</span> · {ex.host}
                        </span>
                      </div>
                      <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                        {installed && !isArticle && (
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={installingExtraUrl === ex.url}
                            title="Auto-download & place into game folder"
                            onClick={async () => {
                              setInstallingExtraUrl(ex.url);
                              try {
                                const res = await window.lz.downloads.installExtra(game.slug, ex);
                                notify(res.message, res.ok ? 'success' : 'warning');
                              } finally {
                                setInstallingExtraUrl(null);
                              }
                            }}
                          >
                            <Download size={12} />
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          title={isArticle ? 'Open guide in browser' : 'Open external link'}
                          onClick={() => window.lz.window.openExternal(ex.url)}
                        >
                          <ExternalLink size={12} />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          <section className={styles.panel}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <Button
                variant="secondary"
                size="sm"
                fullWidth
                onClick={() => window.lz.window.openExternal(game.url)}
              >
                <ExternalLink size={13} /> Open on LewdZone
              </Button>
              <div className={styles.forumLinks}>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    window.lz.window.openExternal(
                      `${LEWDZONE_BASE_URL}/forum/game/${encodeURIComponent(game.slug)}/discussions/`
                    )
                  }
                >
                  Discussions <ExternalLink size={12} />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    window.lz.window.openExternal(
                      `${LEWDZONE_BASE_URL}/forum/game/${encodeURIComponent(game.slug)}/help/`
                    )
                  }
                >
                  Help Forum <ExternalLink size={12} />
                </Button>
              </div>
              <Button
                variant="ghost"
                size="sm"
                fullWidth
                onClick={() => setReportOpen(true)}
              >
                <Flag size={13} /> Report Broken Link
              </Button>
            </div>
          </section>
        </aside>
      </div>

      {game.relatedGames.length > 0 && (
        <section>
          <h2 style={{ margin: '0 0 14px', fontSize: 18, fontWeight: 800 }}>Related Games</h2>
          <div className={styles.relatedGrid}>
            {game.relatedGames.map((g) => (
              <GameCard key={g.slug} game={g} compact />
            ))}
          </div>
        </section>
      )}

      <MirrorPickerModal
        open={mirrorOpen}
        game={game}
        onClose={() => setMirrorOpen(false)}
        onSelectMirror={(m) => installMirror(game, m)}
        onSelectSplitGroup={(ms) => installSplitGroup(game, ms)}
      />

      <Modal
        open={reportOpen}
        title={`Report Broken Link — ${game.title}`}
        onClose={() => setReportOpen(false)}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <p style={{ margin: 0, fontSize: 13, opacity: 0.8 }}>
            Submit a broken-link report to LewdZone for <strong>{game.title}</strong> ({getPlatformLabel(targetPlatform)}).
          </p>
          <select
            className={styles.platformSelect}
            value={reportReason}
            onChange={(e) => setReportReason(e.target.value)}
          >
            <option value="Link is dead / 404">Link is dead / 404</option>
            <option value="File deleted / DMCA">File deleted / DMCA</option>
            <option value="Wrong version or corrupted archive">Wrong version or corrupted archive</option>
            <option value="Other issue">Other issue</option>
          </select>
          <input
            type="text"
            placeholder="Host name (optional, e.g. Pixeldrain, FileKnot)"
            value={reportHost}
            onChange={(e) => setReportHost(e.target.value)}
            style={{
              height: 34,
              padding: '0 10px',
              borderRadius: 6,
              border: '1px solid rgba(255,255,255,0.12)',
              background: '#121420',
              color: '#fff',
            }}
          />
          <textarea
            placeholder="Additional details (optional)..."
            rows={3}
            value={reportDetails}
            onChange={(e) => setReportDetails(e.target.value)}
            style={{
              padding: 10,
              borderRadius: 6,
              border: '1px solid rgba(255,255,255,0.12)',
              background: '#121420',
              color: '#fff',
              resize: 'vertical',
            }}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            {game.reportBrokenUrl && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => window.lz.window.openExternal(game.reportBrokenUrl!)}
              >
                Open Web Forum
              </Button>
            )}
            <Button
              variant="primary"
              size="sm"
              disabled={reportBusy}
              onClick={async () => {
                if (!authState.isAuthenticated) {
                  notify('Sign in with your LewdZone username and password to submit a report.', 'info');
                  navigate('profile');
                  return;
                }
                const activeVerId =
                  game.versions?.find((v) =>
                    selectedVer ? v.label.replace(/^v\.?\s*/i, '') === selectedVer : v.latest
                  )?.id || game.postId;
                setReportBusy(true);
                try {
                  const res = await window.lz.auth.reportBrokenLink({
                    versionId: activeVerId,
                    platform: targetPlatform,
                    reason: reportReason,
                    host: reportHost.trim() || undefined,
                    details: reportDetails.trim() || undefined,
                  });
                  notify(res.message, res.ok ? 'success' : 'warning');
                  if (res.ok) {
                    setReportDetails('');
                    setReportOpen(false);
                  }
                } finally {
                  setReportBusy(false);
                }
              }}
            >
              {authState.isAuthenticated ? 'Submit Report' : 'Sign In to Report'}
            </Button>
          </div>
        </div>
      </Modal>

      {lightboxImg && (
        <div className={styles.lightbox} onClick={() => setLightboxImg(null)}>
          <img src={lightboxImg} alt="Full resolution preview" />
        </div>
      )}
    </div>
  );
};
