package com.helixorigin.lewdzone.launcher;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.os.Build;
import android.util.Log;

/**
 * Receives Android PackageInstaller session callbacks via an explicit, non-exported receiver
 * (compliant with Android 12–16 PendingIntent mutability and implicit-intent restrictions).
 */
public class ApkInstallReceiver extends BroadcastReceiver {

    private static final String TAG = "LewdZoneApkInstaller";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        String message = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE);

        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent confirmIntent = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                ? intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent.class)
                : intent.getParcelableExtra(Intent.EXTRA_INTENT);

            if (confirmIntent != null) {
                confirmIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                try {
                    context.startActivity(confirmIntent);
                } catch (Exception e) {
                    Log.e(TAG, "Failed to launch system package install confirmation", e);
                }
            }
        } else if (status == PackageInstaller.STATUS_SUCCESS) {
            Log.i(TAG, "APK installation succeeded.");
        } else {
            Log.w(TAG, "APK installation ended with status=" + status + " message=" + message);
        }
    }
}
