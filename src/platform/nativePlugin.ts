import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export interface NativeDownloadProgressEvent {
  taskId: string;
  downloadedBytes: number;
  totalBytes: number;
  speedBytesPerSec: number;
  done?: boolean;
  filePath?: string;
  error?: string;
}

export interface NativeAdBlockedEvent {
  domain: string;
  reason: string;
}

export interface SafeDownloadCaptureResult {
  cancelled?: boolean;
  url?: string;
  userAgent?: string;
  cookies?: string;
  suggestedFileName?: string;
}

export interface ApkMetadataResult {
  packageName?: string;
  versionName?: string;
  appLabel?: string;
}

export interface LewdZoneNativePlugin {
  getStorageDirs(): Promise<{ libraryDir: string; downloadsDir: string }>;
  downloadFile(options: {
    taskId: string;
    url: string;
    fileName: string;
    headers?: Record<string, string>;
    resumeFrom?: number;
  }): Promise<{ filePath: string; totalBytes: number }>;
  cancelDownload(options: { taskId: string }): Promise<void>;
  getApkInfo(options: { filePath: string }): Promise<ApkMetadataResult>;
  installApk(options: { filePath: string }): Promise<{ ok: boolean; message: string; needsPermission?: boolean }>;
  isPackageInstalled(options: { packageName: string }): Promise<{ installed: boolean }>;
  launchPackage(options: { packageName: string }): Promise<{ ok: boolean; error?: string }>;
  openSafeDownloadView(options: {
    url: string;
    title: string;
    adBlockEnabled?: boolean;
  }): Promise<SafeDownloadCaptureResult>;
  openExternal(options: { url: string }): Promise<void>;
  deleteFile(options: { filePath: string }): Promise<void>;
  addListener(
    eventName: 'downloadProgress',
    listenerFunc: (event: NativeDownloadProgressEvent) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'adBlocked',
    listenerFunc: (event: NativeAdBlockedEvent) => void
  ): Promise<PluginListenerHandle>;
}

export const LewdZoneNative = registerPlugin<LewdZoneNativePlugin>('LewdZoneNative');
