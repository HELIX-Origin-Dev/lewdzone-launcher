import { execFile } from 'child_process';
import fsp from 'fs/promises';

export interface AdbDevice {
  serial: string;
  state: string;
  model?: string;
}

function runAdb(args: string[], timeoutMs = 15000): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile('adb', args, { timeout: timeoutMs, windowsHide: true }, (err, stdout, stderr) => {
      if (err) {
        const msg = stderr?.trim() || err.message || 'ADB command failed';
        reject(new Error(msg));
        return;
      }
      resolve(stdout || '');
    });
  });
}

export async function listAdbDevices(): Promise<{ available: boolean; devices: AdbDevice[] }> {
  try {
    const out = await runAdb(['devices', '-l'], 6000);
    const devices: AdbDevice[] = [];
    for (const line of out.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('List of devices') || trimmed.startsWith('*')) continue;
      const parts = trimmed.split(/\s+/);
      if (parts.length >= 2) {
        const modelMatch = trimmed.match(/model:([^\s]+)/);
        devices.push({
          serial: parts[0],
          state: parts[1],
          model: modelMatch ? modelMatch[1].replace(/_/g, ' ') : undefined,
        });
      }
    }
    return { available: true, devices };
  } catch {
    return { available: false, devices: [] };
  }
}

export async function installApkViaAdb(
  apkPath: string,
  serial?: string
): Promise<{ ok: boolean; message: string }> {
  if (!apkPath) {
    return { ok: false, message: 'APK file not found on disk.' };
  }
  try {
    await fsp.access(apkPath);
  } catch {
    return { ok: false, message: 'APK file not found on disk.' };
  }
  const { available, devices } = await listAdbDevices();
  if (!available) {
    return {
      ok: false,
      message:
        'ADB (Android Debug Bridge) was not found in PATH. Install Android Platform Tools to sideload directly, or click Folder to copy the APK manually.',
    };
  }
  const online = devices.filter((d) => d.state === 'device');
  if (online.length === 0) {
    return {
      ok: false,
      message:
        'No authorized Android device or emulator detected. Enable USB Debugging and connect a device (or start Waydroid/BlueStacks/WSA).',
    };
  }

  const targetSerial = serial || online[0].serial;
  try {
    const out = await runAdb(['-s', targetSerial, 'install', '-r', apkPath], 180000);
    if (/Success/i.test(out)) {
      return { ok: true, message: `Installed APK onto ${online[0].model || targetSerial}` };
    }
    return { ok: false, message: out.trim() || 'ADB install returned an unexpected response.' };
  } catch (err: any) {
    return { ok: false, message: err?.message || 'ADB install failed.' };
  }
}
