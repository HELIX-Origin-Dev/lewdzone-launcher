export type PlatformFilter = 'All' | 'PC' | 'Mac' | 'Linux' | 'Android';
export type EngineFilter =
  | 'All'
  | 'RenPy'
  | 'RPG Maker'
  | 'Unity'
  | 'Unreal Engine'
  | 'HTML'
  | 'Flash'
  | 'Wolf RPG'
  | 'Godot'
  | 'Other';
export type StateFilter = 'All' | 'Finished' | 'Ongoing' | 'Abandoned' | 'Onhold' | 'Demo';
export type SortOption =
  | 'Last Update'
  | 'Popularity'
  | 'New to Old'
  | 'Old to New'
  | 'Rating'
  | 'Trending';

export type MirrorPlatform = 'windows' | 'mac' | 'linux' | 'android' | 'cg' | 'web' | 'other';
export type ResolverTier = 'native' | 'interactive' | 'dead';

export interface TagItem {
  slug: string;
  label: string;
}

export interface GameSummary {
  postId?: number;
  slug: string;
  url: string;
  title: string;
  version: string;
  developer: string;
  excerpt: string;
  coverUrl: string;
  previewImages: string[];
  imageCount: number;
  state: string;
  engine: string;
  platforms: string[];
  tags: TagItem[];
  rating?: number;
  ratingVotes?: number;
  updatedAt?: string;
  releasedAt?: string;
  views?: string;
}

export interface CatalogQuery {
  page?: number;
  q?: string;
  platform?: PlatformFilter;
  engine?: EngineFilter;
  state?: StateFilter;
  sort?: SortOption;
  tags?: string[];
  excludeTags?: string[];
}

export interface CatalogResult {
  page: number;
  totalPages: number;
  title: string;
  games: GameSummary[];
}

export interface HomeData {
  featured: GameSummary[];
  popular: GameSummary[];
  recentlyUpdated: GameSummary[];
  newGames: GameSummary[];
  trending?: GameSummary[];
  topRated?: GameSummary[];
  completed?: GameSummary[];
  discordUrl?: string;
}

export interface MirrorLink {
  id: string;
  source: 'official' | 'community' | 'direct';
  host: string;
  hostLabel: string;
  tier: ResolverTier;
  platform: MirrorPlatform;
  label: string;
  variant: string;
  splitGroup?: string;
  splitPart?: number;
  token?: string;
  directUrl?: string;
  release?: string;
  gamePostId?: number;
}

export interface ExtraLink {
  label: string;
  host: string;
  url: string;
  category: 'walkthrough' | 'guide' | 'save' | 'mod' | 'web' | 'other';
}

export interface GameVersionEntry {
  id?: number;
  label: string;
  date: string;
  href: string;
  latest?: boolean;
}

export interface GameDetail {
  postId: number;
  slug: string;
  url: string;
  title: string;
  rawHeading: string;
  coverUrl: string;
  screenshots: string[];
  developer: string;
  developerUrl?: string;
  releaseDate: string;
  gameSize: string;
  expectedSizeBytes?: number;
  censorship: string;
  engine: string;
  version: string;
  state: string;
  views: string;
  rating: {
    average: number;
    votes: number;
  };
  tags: TagItem[];
  synopsis: string;
  installNotes?: string;
  systemRequirements?: string;
  changelogHtml?: string;
  mirrors: MirrorLink[];
  lockedMirrorsCount?: number;
  lockedMirrorsSummary?: string;
  versions?: GameVersionEntry[];
  extras: ExtraLink[];
  webPlayUrls: { label: string; url: string }[];
  relatedGames: GameSummary[];
  reportBrokenUrl?: string;
  requestUpdateUrl?: string;
}

export type DownloadStage =
  | 'queued'
  | 'resolving_transfer'
  | 'waiting_transfer'
  | 'resolving_host'
  | 'awaiting_user_verification'
  | 'downloading'
  | 'paused'
  | 'verifying'
  | 'extracting'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface DownloadTask {
  id: string;
  gameSlug: string;
  gameTitle: string;
  gameVersion: string;
  gameCover: string;
  gameEngine: string;
  gameDeveloper: string;
  platform: MirrorPlatform;
  variant: string;
  host: string;
  stage: DownloadStage;
  stageMessage: string;
  progress: number; // 0..100
  downloadedBytes: number;
  totalBytes: number;
  speedBytesPerSec: number;
  etaSeconds?: number;
  fileName?: string;
  archivePath?: string;
  installDir?: string;
  checksumVerified?: 'sha256' | 'md5' | 'none';
  canResume?: boolean;
  error?: string;
  attemptsLog: string[];
  startedAt: number;
  finishedAt?: number;
  partIndex?: number;
  partTotal?: number;
}

export interface SaveBackupSnapshot {
  id: string;
  slug: string;
  label: string;
  gameVersion: string;
  createdAt: number;
  sourcePath: string;
  backupDir: string;
  fileCount: number;
  totalBytes: number;
}

export interface LibraryCollection {
  id: string;
  name: string;
  color: string;
  createdAt: number;
}

export interface LibraryGame {
  slug: string;
  postId?: number;
  title: string;
  developer: string;
  engine: string;
  coverUrl: string;
  installedVersion: string;
  latestKnownVersion?: string;
  hasUpdate?: boolean;
  installDir: string;
  executablePath: string;
  executableType: 'native' | 'html' | 'web' | 'apk' | 'dmg' | 'cg';
  platform?: MirrorPlatform;
  androidPackageName?: string;
  webUrl?: string;
  customSaveDir?: string;
  diskSizeBytes?: number;
  installedAt: number;
  lastPlayedAt?: number;
  playtimeSeconds: number;
  favorite: boolean;
  collections?: string[];
  tags: string[];
  notes?: string;
}

export type AccentPreset = 'crimson' | 'cyan' | 'violet' | 'emerald' | 'amber';
export type ViewMode = 'grid' | 'list';

export interface DeveloperItem {
  slug: string;
  name: string;
  url: string;
  gameCount?: number;
  plays?: string;
  covers: string[];
}

export interface BlogPostItem {
  slug: string;
  title: string;
  url: string;
  date?: string;
  excerpt?: string;
}

export interface AzGameEntry {
  slug: string;
  title: string;
  url: string;
}

export interface LeaderboardUser {
  username: string;
  url: string;
  tier?: string;
  note?: string;
}

export interface PointsRule {
  action: string;
  description?: string;
  points: string;
  dailyCap?: string;
}

export interface LeaderboardData {
  topUsers: LeaderboardUser[];
  rules: PointsRule[];
}

export type CommunityTab = 'developers' | 'lists' | 'blog' | 'az' | 'leaderboard';

export interface ScheduledUpdate {
  slug: string;
  title: string;
  scheduledAt: number; // epoch ms; installs always require explicit user confirmation
}

export interface AppSettings {
  libraryDir: string;
  downloadsDir: string;
  defaultPlatform: PlatformFilter;
  autoDeleteArchives: boolean;
  adBlockEnabled: boolean;
  sfwBlurCovers: boolean;
  minimizeToTray: boolean;
  desktopNotifications: boolean;
  autoCheckUpdatesOnLaunch: boolean;
  scheduledUpdates: ScheduledUpdate[];
  accentPreset: AccentPreset;
  viewMode: ViewMode;
  privacyPinEnabled: boolean;
  globalExcludedTags: string[];
  mirrorPriority: string[];
  maxConcurrentDownloads: number;
  speedLimitKBps: number; // 0 = unlimited
}

export type MirrorHealthStatus = 'ok' | 'quota' | 'dead' | 'failed';

export interface MirrorHealthRecord {
  key: string;
  host: string;
  status: MirrorHealthStatus;
  detail?: string;
  updatedAt: number;
}

export interface HostVaultSummary {
  encryptionAvailable: boolean;
  configuredHosts: {
    pixeldrainApiKey: boolean;
    gofileToken: boolean;
    fileknotCookie: boolean;
    transfazeCookie: boolean;
  };
}

export interface RpgMakerRtpStatus {
  isRpgMaker: boolean;
  requiredRtp?: string;
  bundledLocally?: boolean;
  note?: string;
}

export interface AdBlockStats {
  enabled: boolean;
  engineReady: boolean;
  blockedRequests: number;
  blockedPopups: number;
  blockedNavigations: number;
  recentBlocked: { domain: string; reason: string; timestamp: number }[];
}

export interface RunningGameState {
  slug: string;
  pid?: number;
  startedAt: number;
}

export interface LewdZoneUserProfile {
  id: string;
  name: string;
  email?: string;
  image?: string;
  profileUrl: string;
}

export interface LewdZoneAuthState {
  isAuthenticated: boolean;
  user: LewdZoneUserProfile | null;
}

export interface LewdZoneGameUserState {
  favorites: Record<number, boolean>;
  shelves: Record<number, string>;
}

export interface QuickSearchItem {
  id: number;
  title: string;
  slug: string;
  coverUrl: string;
  engine: string;
  developer: string;
}

export interface LewdZoneNotification {
  id: number;
  title?: string;
  message?: string;
  url?: string;
  isRead: boolean;
  createdAt: string;
}

export interface ProfileListItem {
  id: string;
  title: string;
  description?: string;
  url: string;
  coverUrl?: string;
  gameCount?: number;
  viewCount?: number;
  isAutomatic: boolean;
  visibility?: string;
  /** Profile page grouping: lists the user created vs saved from others. */
  section?: 'mine' | 'saved';
  author?: string;
  saveCount?: number;
}

export type GameRequestStatus = 'open' | 'accepted' | 'done' | 'closed';

export interface GameRequestItem {
  id: number;
  title: string;
  requestType: string;
  currentVersion?: string;
  requester?: string;
  requestedAt?: string;
  votes: number;
  coverUrl?: string;
  url: string;
  status: GameRequestStatus;
  voted: boolean;
  ownRequest: boolean;
}

export interface GameRequestUserState {
  signedIn: boolean;
  voted: number[];
  mine: number[];
}

export interface GameRequestVoteResult {
  voted: boolean;
  votes: number;
}

export interface GameCommentItem {
  id: number;
  body: string;
  score: number;
  username: string;
  createdAt: string;
  pinned?: boolean;
  repliesCount: number;
}

export interface GameCommentSubmission {
  held: boolean;
  message?: string;
  commentId?: number;
}

export interface GameReviewSummary {
  average: number;
  totalCount: number;
  reviewCount: number;
  userRating: number | null;
}

export interface GameReviewSubmission {
  userRating: number;
  message?: string;
}

export interface GameStatsSummary {
  ratingAvg: number;
  ratingCount: number;
  viewCount: number;
  versionsCount: number;
  downloadsTotal: number;
  downloadsLast30: number;
}

export interface LZLauncherAPI {
  // Window controls
  window: {
    minimize: () => Promise<void>;
    maximizeToggle: () => Promise<void>;
    close: () => Promise<void>;
    isMaximized: () => Promise<boolean>;
    openExternal: (url: string) => Promise<void>;
    openWebGame: (title: string, url: string) => Promise<void>;
    pickDirectory: () => Promise<string | null>;
    pickExecutable: (defaultDir?: string) => Promise<string | null>;
    openFolder: (folderPath: string) => Promise<void>;
  };
  // Storefront data
  store: {
    getHome: (forceRefresh?: boolean) => Promise<HomeData>;
    getCatalog: (query: CatalogQuery) => Promise<CatalogResult>;
    getGameDetail: (slug: string, forceRefresh?: boolean, version?: string) => Promise<GameDetail>;
    getTags: (forceRefresh?: boolean) => Promise<TagItem[]>;
    searchQuick: (q: string) => Promise<QuickSearchItem[]>;
    getVersionNotes: (slug: string, versionId: number) => Promise<string>;
    getGameStats: (slug: string) => Promise<GameStatsSummary | null>;
    getGameComments: (gameId: number) => Promise<{ comments: GameCommentItem[]; totalCount: number }>;
    getDevelopers: (forceRefresh?: boolean) => Promise<DeveloperItem[]>;
    getBlogPosts: (forceRefresh?: boolean) => Promise<BlogPostItem[]>;
    getAzGames: (forceRefresh?: boolean) => Promise<AzGameEntry[]>;
    getLeaderboard: (forceRefresh?: boolean) => Promise<LeaderboardData>;
    getCommunityLists: (forceRefresh?: boolean) => Promise<ProfileListItem[]>;
    getListGames: (listRef: string) => Promise<GameSummary[]>;
    clearCache: () => Promise<void>;
    getCacheStats: () => Promise<CacheStats>;
  };
  // LewdZone Per-User Profile & Auth
  auth: {
    getState: () => Promise<LewdZoneAuthState>;
    refresh: () => Promise<LewdZoneAuthState>;
    loginWithCredentials: (usernameOrEmail: string, password: string) => Promise<LewdZoneAuthState>;
    importSessionToken: (sessionToken: string) => Promise<LewdZoneAuthState>;
    logout: () => Promise<LewdZoneAuthState>;
    getGameStates: (gameIds: number[]) => Promise<LewdZoneGameUserState>;
    toggleFavorite: (gameId: number) => Promise<{ ok: boolean; isFavorited: boolean }>;
    getProfileCollection: (kind: 'favorites' | 'library' | 'history') => Promise<GameSummary[]>;
    getProfileLists: () => Promise<ProfileListItem[]>;
    submitGameComment: (gameId: number, body: string) => Promise<GameCommentSubmission>;
    getGameReviews: (gameId: number) => Promise<GameReviewSummary>;
    submitGameReview: (
      gameId: number,
      score: number,
      review?: string
    ) => Promise<GameReviewSubmission>;
    getRequests: (status: GameRequestStatus, sort?: 'votes' | 'new') => Promise<GameRequestItem[]>;
    getRequestUserState: (requestIds: number[]) => Promise<GameRequestUserState>;
    voteForRequest: (requestId: number) => Promise<GameRequestVoteResult>;
    getNotifications: (limit?: number) => Promise<{ notifications: LewdZoneNotification[]; unreadCount: number }>;
    markNotificationsRead: () => Promise<void>;
    reportBrokenLink: (payload: {
      versionId: number;
      platform: string;
      reason: string;
      host?: string;
      details?: string;
    }) => Promise<{ ok: boolean; message: string }>;
    onStateChange: (cb: (state: LewdZoneAuthState) => void) => () => void;
  };
  // Downloads
  downloads: {
    list: () => Promise<DownloadTask[]>;
    smartInstall: (game: GameDetail, platform?: MirrorPlatform, variant?: string) => Promise<DownloadTask>;
    installMirror: (game: GameDetail, mirror: MirrorLink) => Promise<DownloadTask>;
    installSplitGroup: (game: GameDetail, mirrors: MirrorLink[]) => Promise<DownloadTask>;
    installExtra: (slug: string, extra: ExtraLink) => Promise<{ ok: boolean; installedPath?: string; message: string }>;
    pause: (taskId: string) => Promise<void>;
    resume: (taskId: string) => Promise<void>;
    reorder: (taskId: string, direction: 'up' | 'down') => Promise<void>;
    cancel: (taskId: string) => Promise<void>;
    remove: (taskId: string) => Promise<void>;
    clearCompleted: () => Promise<void>;
    getMirrorHealth: () => Promise<Record<string, MirrorHealthRecord>>;
    onUpdate: (cb: (tasks: DownloadTask[]) => void) => () => void;
  };
  // Library & Launching
  library: {
    list: () => Promise<LibraryGame[]>;
    getRunning: () => Promise<RunningGameState[]>;
    launch: (slug: string) => Promise<{ ok: boolean; error?: string }>;
    stop: (slug: string) => Promise<void>;
    toggleFavorite: (slug: string) => Promise<LibraryGame | null>;
    setExecutable: (slug: string, exePath: string) => Promise<LibraryGame | null>;
    setCustomSaveDir: (slug: string, saveDir: string) => Promise<LibraryGame | null>;
    setGameCollections: (slug: string, collectionIds: string[]) => Promise<LibraryGame | null>;
    listCollections: () => Promise<LibraryCollection[]>;
    createCollection: (name: string, color?: string) => Promise<LibraryCollection>;
    deleteCollection: (id: string) => Promise<void>;
    detectSavePaths: (slug: string) => Promise<string[]>;
    listSaveBackups: (slug: string) => Promise<SaveBackupSnapshot[]>;
    backupSaves: (slug: string, label?: string) => Promise<{ ok: boolean; snapshot?: SaveBackupSnapshot; error?: string }>;
    restoreSaveBackup: (slug: string, backupId: string) => Promise<{ ok: boolean; error?: string }>;
    deleteSaveBackup: (slug: string, backupId: string) => Promise<void>;
    checkRpgMakerRtp: (slug: string) => Promise<RpgMakerRtpStatus>;
    uninstall: (slug: string, deleteFiles: boolean) => Promise<void>;
    importLocal: (payload: {
      title: string;
      installDir: string;
      executablePath: string;
      engine?: string;
      developer?: string;
      version?: string;
    }) => Promise<LibraryGame>;
    checkUpdates: () => Promise<{ checked: number; updatesFound: number }>;
    onUpdate: (cb: (games: LibraryGame[]) => void) => () => void;
    onRunningChange: (cb: (running: RunningGameState[]) => void) => () => void;
    onCollectionsUpdate: (cb: (collections: LibraryCollection[]) => void) => () => void;
  };
  // Settings & Adblock
  settings: {
    get: () => Promise<AppSettings>;
    update: (patch: Partial<AppSettings>) => Promise<AppSettings>;
  };
  privacy: {
    hasPin: () => Promise<boolean>;
    setPin: (pin: string) => Promise<boolean>;
    verifyPin: (pin: string) => Promise<boolean>;
    clearPin: () => Promise<void>;
    triggerBossKey: () => Promise<void>;
    onBossKey: (cb: () => void) => () => void;
    onLockRequested: (cb: () => void) => () => void;
  };
  vault: {
    getSummary: () => Promise<HostVaultSummary>;
    setCredential: (
      key: 'pixeldrainApiKey' | 'gofileToken' | 'fileknotCookie' | 'transfazeCookie',
      value: string
    ) => Promise<HostVaultSummary>;
    clearCredential: (
      key: 'pixeldrainApiKey' | 'gofileToken' | 'fileknotCookie' | 'transfazeCookie'
    ) => Promise<HostVaultSummary>;
  };
  system: {
    getHostOS: () => Promise<'win32' | 'darwin' | 'linux' | 'android' | 'other'>;
  };
  tools: {
    getSevenZipStatus: () => Promise<SevenZipStatus>;
    downloadSevenZip: () => Promise<SevenZipStatus>;
    onSevenZipProgress: (cb: (p: ToolDownloadProgress) => void) => () => void;
  };
  android: {
    listDevices: () => Promise<{ available: boolean; devices: { serial: string; state: string; model?: string }[] }>;
    installApk: (slug: string, serial?: string) => Promise<{ ok: boolean; message: string }>;
  };
  adblock: {
    getStats: () => Promise<AdBlockStats>;
    resetStats: () => Promise<AdBlockStats>;
    onUpdate: (cb: (stats: AdBlockStats) => void) => () => void;
  };
}

export interface CacheStats {
  entries: number;
  bytes: number;
}

export interface ManagedToolStatus {
  available: boolean;
  version: string | null;
  source: 'managed' | 'system' | 'bundled' | null;
  binaryPath: string | null;
}

export type SevenZipStatus = ManagedToolStatus;

export interface ToolDownloadProgress {
  phase: 'download' | 'extract' | 'done' | 'error';
  receivedBytes: number;
  totalBytes: number | null;
  message?: string;
}

export type LewdZoneAPI = LZLauncherAPI;

declare global {
  interface Window {
    lz: LZLauncherAPI;
  }
}
