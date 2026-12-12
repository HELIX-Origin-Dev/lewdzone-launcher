import { contextBridge, ipcRenderer } from 'electron';
import type {
  AdBlockStats,
  AppSettings,
  CatalogQuery,
  DownloadTask,
  GameDetail,
  LewdZoneAuthState,
  LibraryCollection,
  LibraryGame,
  LZLauncherAPI,
  MirrorLink,
  MirrorPlatform,
  RunningGameState,
} from '../shared/types';

function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const handler = (_event: Electron.IpcRendererEvent, payload: T) => cb(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

const api: LZLauncherAPI = {
  window: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    maximizeToggle: () => ipcRenderer.invoke('window:maximizeToggle'),
    close: () => ipcRenderer.invoke('window:close'),
    isMaximized: () => ipcRenderer.invoke('window:isMaximized'),
    openExternal: (url: string) => ipcRenderer.invoke('window:openExternal', url),
    openWebGame: (title: string, url: string) => ipcRenderer.invoke('window:openWebGame', title, url),
    pickDirectory: () => ipcRenderer.invoke('window:pickDirectory'),
    pickExecutable: (defaultDir?: string) => ipcRenderer.invoke('window:pickExecutable', defaultDir),
    openFolder: (folderPath: string) => ipcRenderer.invoke('window:openFolder', folderPath),
  },
  store: {
    getHome: (forceRefresh?: boolean) => ipcRenderer.invoke('store:getHome', forceRefresh),
    getCatalog: (query: CatalogQuery) => ipcRenderer.invoke('store:getCatalog', query),
    getGameDetail: (slug: string, forceRefresh?: boolean, version?: string) =>
      ipcRenderer.invoke('store:getGameDetail', slug, forceRefresh, version),
    getTags: (forceRefresh?: boolean) => ipcRenderer.invoke('store:getTags', forceRefresh),
    searchQuick: (q: string) => ipcRenderer.invoke('store:searchQuick', q),
    getVersionNotes: (slug: string, versionId: number) =>
      ipcRenderer.invoke('store:getVersionNotes', slug, versionId),
    getGameStats: (slug: string) => ipcRenderer.invoke('store:getGameStats', slug),
    getGameComments: (gameId: number) => ipcRenderer.invoke('store:getGameComments', gameId),
    getDevelopers: (forceRefresh?: boolean) => ipcRenderer.invoke('store:getDevelopers', forceRefresh),
    getBlogPosts: (forceRefresh?: boolean) => ipcRenderer.invoke('store:getBlogPosts', forceRefresh),
    getAzGames: (forceRefresh?: boolean) => ipcRenderer.invoke('store:getAzGames', forceRefresh),
    getLeaderboard: (forceRefresh?: boolean) => ipcRenderer.invoke('store:getLeaderboard', forceRefresh),
    getCommunityLists: (forceRefresh?: boolean) =>
      ipcRenderer.invoke('store:getCommunityLists', forceRefresh),
    getListGames: (listRef: string) => ipcRenderer.invoke('store:getListGames', listRef),
    clearCache: () => ipcRenderer.invoke('store:clearCache'),
    getCacheStats: () => ipcRenderer.invoke('store:getCacheStats'),
  },
  tools: {
    getSevenZipStatus: () => ipcRenderer.invoke('sevenzip:getStatus'),
    downloadSevenZip: () => ipcRenderer.invoke('sevenzip:download'),
    onSevenZipProgress: (cb: (p: import('../shared/types').ToolDownloadProgress) => void) =>
      subscribe('sevenzip:progress', cb),
  },
  auth: {
    getState: () => ipcRenderer.invoke('auth:getState'),
    refresh: () => ipcRenderer.invoke('auth:refresh'),
    loginWithCredentials: (usernameOrEmail: string, password: string) =>
      ipcRenderer.invoke('auth:loginWithCredentials', usernameOrEmail, password),
    importSessionToken: (sessionToken: string) =>
      ipcRenderer.invoke('auth:importSessionToken', sessionToken),
    logout: () => ipcRenderer.invoke('auth:logout'),
    getGameStates: (gameIds: number[]) => ipcRenderer.invoke('auth:getGameStates', gameIds),
    toggleFavorite: (gameId: number) => ipcRenderer.invoke('auth:toggleFavorite', gameId),
    getProfileCollection: (kind: 'favorites' | 'library' | 'history') =>
      ipcRenderer.invoke('auth:getProfileCollection', kind),
    getProfileLists: () => ipcRenderer.invoke('auth:getProfileLists'),
    submitGameComment: (gameId: number, body: string) =>
      ipcRenderer.invoke('auth:submitGameComment', gameId, body),
    getGameReviews: (gameId: number) => ipcRenderer.invoke('auth:getGameReviews', gameId),
    submitGameReview: (gameId: number, score: number, review?: string) =>
      ipcRenderer.invoke('auth:submitGameReview', gameId, score, review),
    getRequests: (status: 'open' | 'accepted' | 'done' | 'closed', sort?: 'votes' | 'new') =>
      ipcRenderer.invoke('auth:getRequests', status, sort),
    getRequestUserState: (requestIds: number[]) =>
      ipcRenderer.invoke('auth:getRequestUserState', requestIds),
    voteForRequest: (requestId: number) => ipcRenderer.invoke('auth:voteForRequest', requestId),
    getNotifications: (limit?: number) => ipcRenderer.invoke('auth:getNotifications', limit),
    markNotificationsRead: () => ipcRenderer.invoke('auth:markNotificationsRead'),
    reportBrokenLink: (payload) => ipcRenderer.invoke('auth:reportBrokenLink', payload),
    onStateChange: (cb: (state: LewdZoneAuthState) => void) => subscribe('auth:updated', cb),
  },
  downloads: {
    list: () => ipcRenderer.invoke('downloads:list'),
    smartInstall: (game: GameDetail, platform?: MirrorPlatform, variant?: string) =>
      ipcRenderer.invoke('downloads:smartInstall', game, platform, variant),
    installMirror: (game: GameDetail, mirror: MirrorLink) =>
      ipcRenderer.invoke('downloads:installMirror', game, mirror),
    installSplitGroup: (game: GameDetail, mirrors: MirrorLink[]) =>
      ipcRenderer.invoke('downloads:installSplitGroup', game, mirrors),
    installExtra: (slug: string, extra) => ipcRenderer.invoke('downloads:installExtra', slug, extra),
    pause: (taskId: string) => ipcRenderer.invoke('downloads:pause', taskId),
    resume: (taskId: string) => ipcRenderer.invoke('downloads:resume', taskId),
    reorder: (taskId: string, direction: 'up' | 'down') =>
      ipcRenderer.invoke('downloads:reorder', taskId, direction),
    cancel: (taskId: string) => ipcRenderer.invoke('downloads:cancel', taskId),
    remove: (taskId: string) => ipcRenderer.invoke('downloads:remove', taskId),
    clearCompleted: () => ipcRenderer.invoke('downloads:clearCompleted'),
    getMirrorHealth: () => ipcRenderer.invoke('downloads:getMirrorHealth'),
    onUpdate: (cb: (tasks: DownloadTask[]) => void) => subscribe('downloads:updated', cb),
  },
  library: {
    list: () => ipcRenderer.invoke('library:list'),
    getRunning: () => ipcRenderer.invoke('library:getRunning'),
    launch: (slug: string) => ipcRenderer.invoke('library:launch', slug),
    stop: (slug: string) => ipcRenderer.invoke('library:stop', slug),
    toggleFavorite: (slug: string) => ipcRenderer.invoke('library:toggleFavorite', slug),
    setExecutable: (slug: string, exePath: string) =>
      ipcRenderer.invoke('library:setExecutable', slug, exePath),
    setCustomSaveDir: (slug: string, saveDir: string) =>
      ipcRenderer.invoke('library:setCustomSaveDir', slug, saveDir),
    setGameCollections: (slug: string, collectionIds: string[]) =>
      ipcRenderer.invoke('library:setGameCollections', slug, collectionIds),
    listCollections: () => ipcRenderer.invoke('library:listCollections'),
    createCollection: (name: string, color?: string) =>
      ipcRenderer.invoke('library:createCollection', name, color),
    deleteCollection: (id: string) => ipcRenderer.invoke('library:deleteCollection', id),
    detectSavePaths: (slug: string) => ipcRenderer.invoke('library:detectSavePaths', slug),
    listSaveBackups: (slug: string) => ipcRenderer.invoke('library:listSaveBackups', slug),
    backupSaves: (slug: string, label?: string) =>
      ipcRenderer.invoke('library:backupSaves', slug, label),
    restoreSaveBackup: (slug: string, backupId: string) =>
      ipcRenderer.invoke('library:restoreSaveBackup', slug, backupId),
    deleteSaveBackup: (slug: string, backupId: string) =>
      ipcRenderer.invoke('library:deleteSaveBackup', slug, backupId),
    checkRpgMakerRtp: (slug: string) => ipcRenderer.invoke('library:checkRpgMakerRtp', slug),
    uninstall: (slug: string, deleteFiles: boolean) =>
      ipcRenderer.invoke('library:uninstall', slug, deleteFiles),
    importLocal: (payload) => ipcRenderer.invoke('library:importLocal', payload),
    checkUpdates: () => ipcRenderer.invoke('library:checkUpdates'),
    onUpdate: (cb: (games: LibraryGame[]) => void) => subscribe('library:updated', cb),
    onRunningChange: (cb: (running: RunningGameState[]) => void) => subscribe('library:running', cb),
    onCollectionsUpdate: (cb: (collections: LibraryCollection[]) => void) =>
      subscribe('library:collections', cb),
  },
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    update: (patch: Partial<AppSettings>) => ipcRenderer.invoke('settings:update', patch),
  },
  privacy: {
    hasPin: () => ipcRenderer.invoke('privacy:hasPin'),
    setPin: (pin: string) => ipcRenderer.invoke('privacy:setPin', pin),
    verifyPin: (pin: string) => ipcRenderer.invoke('privacy:verifyPin', pin),
    clearPin: () => ipcRenderer.invoke('privacy:clearPin'),
    triggerBossKey: () => ipcRenderer.invoke('privacy:triggerBossKey'),
    onBossKey: (cb: () => void) => subscribe('privacy:bossKey', cb),
    onLockRequested: (cb: () => void) => subscribe('privacy:lockRequested', cb),
  },
  vault: {
    getSummary: () => ipcRenderer.invoke('vault:getSummary'),
    setCredential: (key, value) => ipcRenderer.invoke('vault:setCredential', key, value),
    clearCredential: (key) => ipcRenderer.invoke('vault:clearCredential', key),
  },
  system: {
    getHostOS: () => ipcRenderer.invoke('system:getHostOS'),
  },
  android: {
    listDevices: () => ipcRenderer.invoke('android:listDevices'),
    installApk: (slug: string, serial?: string) => ipcRenderer.invoke('android:installApk', slug, serial),
  },
  adblock: {
    getStats: () => ipcRenderer.invoke('adblock:getStats'),
    resetStats: () => ipcRenderer.invoke('adblock:resetStats'),
    onUpdate: (cb: (stats: AdBlockStats) => void) => subscribe('adblock:updated', cb),
  },
};

contextBridge.exposeInMainWorld('lz', api);
