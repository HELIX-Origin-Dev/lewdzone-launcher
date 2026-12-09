package com.helixorigin.lewdzone.launcher;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.Settings;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Iterator;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(name = "LewdZoneNative")
public class LewdZoneNativePlugin extends Plugin {

    private static volatile LewdZoneNativePlugin activeInstance;

    private final ExecutorService downloadPool = Executors.newFixedThreadPool(3);
    private final Map<String, AtomicBoolean> cancelFlags = new ConcurrentHashMap<>();

    @Override
    public void load() {
        activeInstance = this;
    }

    public static void emitAdBlockedStatic(String domain, String reason) {
        LewdZoneNativePlugin inst = activeInstance;
        if (inst == null) return;
        JSObject data = new JSObject();
        data.put("domain", domain);
        data.put("reason", reason);
        inst.notifyListeners("adBlocked", data);
    }

    private File getDownloadsDir() {
        File base = getContext().getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
        if (base == null) {
            base = new File(getContext().getFilesDir(), "Downloads");
        }
        File dir = new File(base, "LewdZone");
        if (!dir.exists()) {
            dir.mkdirs();
        }
        return dir;
    }

    private File getLibraryDir() {
        File base = getContext().getExternalFilesDir(null);
        if (base == null) {
            base = getContext().getFilesDir();
        }
        File dir = new File(base, "Games");
        if (!dir.exists()) {
            dir.mkdirs();
        }
        return dir;
    }

    private boolean isWithinOwnedDir(File target) {
        try {
            String targetCanon = target.getCanonicalPath();
            String dlCanon = getDownloadsDir().getCanonicalPath();
            String libCanon = getLibraryDir().getCanonicalPath();
            return targetCanon.startsWith(dlCanon + File.separator)
                || targetCanon.startsWith(libCanon + File.separator);
        } catch (Exception e) {
            return false;
        }
    }

    @SuppressWarnings("deprecation")
    private PackageInfo getArchiveInfoCompat(PackageManager pm, String filePath) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return pm.getPackageArchiveInfo(filePath, PackageManager.PackageInfoFlags.of(0L));
        }
        return pm.getPackageArchiveInfo(filePath, 0);
    }

    @SuppressWarnings("deprecation")
    private PackageInfo getPackageInfoCompat(PackageManager pm, String pkg) throws PackageManager.NameNotFoundException {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return pm.getPackageInfo(pkg, PackageManager.PackageInfoFlags.of(0L));
        }
        return pm.getPackageInfo(pkg, 0);
    }

    @PluginMethod
    public void getStorageDirs(PluginCall call) {
        JSObject res = new JSObject();
        res.put("libraryDir", getLibraryDir().getAbsolutePath());
        res.put("downloadsDir", getDownloadsDir().getAbsolutePath());
        call.resolve(res);
    }

    @PluginMethod
    public void downloadFile(PluginCall call) {
        String taskId = call.getString("taskId");
        String urlStr = call.getString("url");
        String fileName = call.getString("fileName", "download.apk");
        JSObject headersObj = call.getObject("headers", new JSObject());
        long resumeFrom = call.getLong("resumeFrom", 0L);

        if (taskId == null || urlStr == null || !urlStr.startsWith("https://")) {
            call.reject("Missing taskId or non-HTTPS download URL");
            return;
        }

        AtomicBoolean cancelled = new AtomicBoolean(false);
        cancelFlags.put(taskId, cancelled);

        downloadPool.execute(() -> {
            HttpURLConnection conn = null;
            try {
                File dir = getDownloadsDir();
                String safeName = new File(fileName).getName()
                    .replaceAll("[<>:\"/\\\\|?*\\x00-\\x1F]+", "_")
                    .trim();
                if (safeName.isEmpty() || safeName.equals(".") || safeName.equals("..")) {
                    safeName = "download.apk";
                }
                File finalFile = new File(dir, safeName);
                File partFile = new File(dir, safeName + ".part");
                if (!isWithinOwnedDir(finalFile) || !isWithinOwnedDir(partFile)) {
                    throw new SecurityException("Invalid target filename");
                }

                long startOffset = 0L;
                if (resumeFrom > 0 && partFile.exists() && partFile.length() >= resumeFrom) {
                    startOffset = partFile.length();
                }

                String currentUrl = urlStr;
                for (int redirects = 0; redirects < 8; redirects++) {
                    if (cancelled.get()) {
                        call.reject("Download cancelled");
                        return;
                    }
                    if (!currentUrl.startsWith("https://")) {
                        throw new SecurityException("Blocked downgrade to non-HTTPS redirect");
                    }
                    conn = (HttpURLConnection) new URL(currentUrl).openConnection();
                    conn.setInstanceFollowRedirects(false);
                    conn.setConnectTimeout(25000);
                    conn.setReadTimeout(30000);
                    conn.setRequestProperty(
                        "User-Agent",
                        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"
                    );
                    if (headersObj != null) {
                        Iterator<String> keys = headersObj.keys();
                        while (keys.hasNext()) {
                            String k = keys.next();
                            String v = headersObj.getString(k);
                            if (v != null) conn.setRequestProperty(k, v);
                        }
                    }
                    if (startOffset > 0) {
                        conn.setRequestProperty("Range", "bytes=" + startOffset + "-");
                    }

                    int code = conn.getResponseCode();
                    if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                        String loc = conn.getHeaderField("Location");
                        conn.disconnect();
                        if (loc == null || loc.isEmpty()) {
                            throw new Exception("Redirect without Location header");
                        }
                        currentUrl = new URL(new URL(currentUrl), loc).toString();
                        continue;
                    }
                    break;
                }

                if (conn == null) throw new Exception("Failed to open connection");
                int status = conn.getResponseCode();
                if (status >= 400) {
                    throw new Exception("Server returned HTTP " + status);
                }

                boolean append = (status == 206 && startOffset > 0);
                if (!append) startOffset = 0L;

                long contentLength = conn.getContentLengthLong();
                long totalBytes = contentLength > 0 ? (append ? startOffset + contentLength : contentLength) : 0L;

                try (InputStream in = conn.getInputStream();
                     FileOutputStream out = new FileOutputStream(partFile, append)) {
                    byte[] buf = new byte[65536];
                    long downloaded = startOffset;
                    long lastEmitTime = System.currentTimeMillis();
                    long lastEmitBytes = downloaded;

                    int read;
                    while ((read = in.read(buf)) != -1) {
                        if (cancelled.get()) {
                            call.reject("Download cancelled");
                            return;
                        }
                        out.write(buf, 0, read);
                        downloaded += read;

                        long now = System.currentTimeMillis();
                        long deltaMs = now - lastEmitTime;
                        if (deltaMs >= 250) {
                            long speed = Math.round(((downloaded - lastEmitBytes) * 1000.0) / deltaMs);
                            JSObject ev = new JSObject();
                            ev.put("taskId", taskId);
                            ev.put("downloadedBytes", downloaded);
                            ev.put("totalBytes", totalBytes);
                            ev.put("speedBytesPerSec", Math.max(0, speed));
                            notifyListeners("downloadProgress", ev);
                            lastEmitTime = now;
                            lastEmitBytes = downloaded;
                        }
                    }
                    out.flush();

                    if (finalFile.exists()) finalFile.delete();
                    if (!partFile.renameTo(finalFile)) {
                        throw new Exception("Failed to finalize downloaded file");
                    }

                    JSObject done = new JSObject();
                    done.put("filePath", finalFile.getAbsolutePath());
                    done.put("totalBytes", finalFile.length());
                    call.resolve(done);
                }
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "Download failed");
            } finally {
                cancelFlags.remove(taskId);
                if (conn != null) conn.disconnect();
            }
        });
    }

    @PluginMethod
    public void cancelDownload(PluginCall call) {
        String taskId = call.getString("taskId");
        if (taskId != null) {
            AtomicBoolean flag = cancelFlags.get(taskId);
            if (flag != null) flag.set(true);
        }
        call.resolve();
    }

    @PluginMethod
    public void getApkInfo(PluginCall call) {
        String filePath = call.getString("filePath");
        if (filePath == null || filePath.isEmpty()) {
            call.reject("Missing filePath");
            return;
        }
        try {
            PackageManager pm = getContext().getPackageManager();
            PackageInfo info = getArchiveInfoCompat(pm, filePath);
            JSObject res = new JSObject();
            if (info != null) {
                res.put("packageName", info.packageName);
                res.put("versionName", info.versionName != null ? info.versionName : "");
                if (info.applicationInfo != null) {
                    info.applicationInfo.sourceDir = filePath;
                    info.applicationInfo.publicSourceDir = filePath;
                    CharSequence label = pm.getApplicationLabel(info.applicationInfo);
                    res.put("appLabel", label != null ? label.toString() : "");
                }
            }
            call.resolve(res);
        } catch (Exception e) {
            call.reject(e.getMessage());
        }
    }

    /**
     * Installs an APK using Android's modern PackageInstaller.Session API (Android 10–16+ compliant
     * with Scoped Storage and Android 14+ explicit mutable PendingIntent rules), falling back to
     * FileProvider ACTION_VIEW if needed.
     */
    @PluginMethod
    public void installApk(PluginCall call) {
        String filePath = call.getString("filePath");
        if (filePath == null || filePath.isEmpty()) {
            call.reject("Missing filePath");
            return;
        }
        File apkFile = new File(filePath);
        if (!apkFile.exists() || !isWithinOwnedDir(apkFile)) {
            JSObject res = new JSObject();
            res.put("ok", false);
            res.put("message", "APK file is unavailable in app storage.");
            call.resolve(res);
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
            !getContext().getPackageManager().canRequestPackageInstalls()) {
            Intent permIntent = new Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + getContext().getPackageName())
            );
            permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(permIntent);
            JSObject res = new JSObject();
            res.put("ok", false);
            res.put("needsPermission", true);
            res.put("message", "Enable 'Install unknown apps' for LewdZone Launcher, then tap Install again.");
            call.resolve(res);
            return;
        }

        downloadPool.execute(() -> {
            PackageInstaller.Session session = null;
            try {
                PackageManager pm = getContext().getPackageManager();
                PackageInstaller installer = pm.getPackageInstaller();
                PackageInstaller.SessionParams params =
                    new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
                params.setSize(apkFile.length());

                PackageInfo archiveInfo = getArchiveInfoCompat(pm, apkFile.getAbsolutePath());
                if (archiveInfo != null && archiveInfo.packageName != null) {
                    params.setAppPackageName(archiveInfo.packageName);
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_REQUIRED);
                }

                int sessionId = installer.createSession(params);
                session = installer.openSession(sessionId);

                try (InputStream in = new FileInputStream(apkFile);
                     OutputStream out = session.openWrite("base.apk", 0, apkFile.length())) {
                    byte[] buffer = new byte[65536];
                    int n;
                    while ((n = in.read(buffer)) != -1) {
                        out.write(buffer, 0, n);
                    }
                    session.fsync(out);
                }

                // Explicit receiver intent satisfies Android 14+ (API 34+) mutable PendingIntent rule
                Intent callbackIntent = new Intent(getContext(), ApkInstallReceiver.class);
                int flags = PendingIntent.FLAG_UPDATE_CURRENT;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    flags |= PendingIntent.FLAG_MUTABLE;
                }
                PendingIntent statusIntent = PendingIntent.getBroadcast(
                    getContext(),
                    sessionId,
                    callbackIntent,
                    flags
                );
                session.commit(statusIntent.getIntentSender());
                session.close();
                session = null;

                JSObject res = new JSObject();
                res.put("ok", true);
                res.put("message", "Launched Android PackageInstaller confirmation.");
                call.resolve(res);
            } catch (Exception primaryErr) {
                if (session != null) {
                    try { session.abandon(); } catch (Exception ignored) {}
                }
                // Fallback to FileProvider ACTION_VIEW
                try {
                    Uri contentUri = FileProvider.getUriForFile(
                        getContext(),
                        getContext().getPackageName() + ".fileprovider",
                        apkFile
                    );
                    Intent intent = new Intent(Intent.ACTION_VIEW);
                    intent.setDataAndType(contentUri, "application/vnd.android.package-archive");
                    intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                    getContext().startActivity(intent);

                    JSObject res = new JSObject();
                    res.put("ok", true);
                    res.put("message", "Opened Android package installer.");
                    call.resolve(res);
                } catch (Exception fallbackErr) {
                    JSObject res = new JSObject();
                    res.put("ok", false);
                    res.put("message", fallbackErr.getMessage() != null
                        ? fallbackErr.getMessage()
                        : primaryErr.getMessage());
                    call.resolve(res);
                }
            }
        });
    }

    @PluginMethod
    public void isPackageInstalled(PluginCall call) {
        String pkg = call.getString("packageName");
        boolean installed = false;
        if (pkg != null && !pkg.isEmpty()) {
            try {
                getPackageInfoCompat(getContext().getPackageManager(), pkg);
                installed = true;
            } catch (PackageManager.NameNotFoundException ignored) {
                installed = false;
            }
        }
        JSObject res = new JSObject();
        res.put("installed", installed);
        call.resolve(res);
    }

    @PluginMethod
    public void launchPackage(PluginCall call) {
        String pkg = call.getString("packageName");
        if (pkg == null || pkg.isEmpty()) {
            JSObject res = new JSObject();
            res.put("ok", false);
            res.put("error", "Missing package name.");
            call.resolve(res);
            return;
        }
        Intent launch = getContext().getPackageManager().getLaunchIntentForPackage(pkg);
        JSObject res = new JSObject();
        if (launch == null) {
            res.put("ok", false);
            res.put("error", "Package is not installed yet.");
            call.resolve(res);
            return;
        }
        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(launch);
        res.put("ok", true);
        call.resolve(res);
    }

    @PluginMethod
    public void openSafeDownloadView(PluginCall call) {
        String url = call.getString("url");
        String title = call.getString("title", "Safe Download View");
        boolean adBlockEnabled = call.getBoolean("adBlockEnabled", true);

        if (url == null || !url.startsWith("https://")) {
            call.reject("Missing or non-HTTPS url");
            return;
        }
        Intent intent = new Intent(getContext(), SafeDownloadActivity.class);
        intent.putExtra(SafeDownloadActivity.EXTRA_URL, url);
        intent.putExtra(SafeDownloadActivity.EXTRA_TITLE, title);
        intent.putExtra(SafeDownloadActivity.EXTRA_ADBLOCK, adBlockEnabled);
        startActivityForResult(call, intent, "onSafeDownloadResult");
    }

    @ActivityCallback
    private void onSafeDownloadResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject res = new JSObject();
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            res.put("cancelled", true);
            call.resolve(res);
            return;
        }
        Intent data = result.getData();
        res.put("cancelled", false);
        res.put("url", data.getStringExtra(SafeDownloadActivity.RESULT_URL));
        res.put("userAgent", data.getStringExtra(SafeDownloadActivity.RESULT_USER_AGENT));
        res.put("cookies", data.getStringExtra(SafeDownloadActivity.RESULT_COOKIES));
        res.put("suggestedFileName", data.getStringExtra(SafeDownloadActivity.RESULT_FILENAME));
        call.resolve(res);
    }

    @PluginMethod
    public void openExternal(PluginCall call) {
        String url = call.getString("url");
        if (url != null && url.startsWith("https://")) {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
        }
        call.resolve();
    }

    @PluginMethod
    public void deleteFile(PluginCall call) {
        String filePath = call.getString("filePath");
        if (filePath != null && !filePath.isEmpty()) {
            File f = new File(filePath);
            if (f.exists() && isWithinOwnedDir(f)) {
                f.delete();
            }
        }
        call.resolve();
    }
}
