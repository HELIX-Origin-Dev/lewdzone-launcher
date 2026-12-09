import { CapacitorHttp } from '@capacitor/core';
import {
  GO_API_URL,
  sanitizeRevealedUrl,
  type TransferResolveResult,
  type TransferRevealResponse,
  type TransferStartResponse,
} from '@shared/transfer';
import { getHostMeta } from '@shared/hosts';

const MOBILE_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

export interface MobileResolvedDownload {
  directUrl?: string;
  fileName?: string;
  fileSize?: number;
  headers?: Record<string, string>;
  requiresInteractive?: boolean;
  interactiveUrl?: string;
}

export interface MobileVaultCreds {
  pixeldrainApiKey?: string;
  gofileToken?: string;
  fileknotCookie?: string;
  transfazeCookie?: string;
}

export async function nativeFetchText(
  url: string,
  extraHeaders?: Record<string, string>
): Promise<{ status: number; text: string; headers: Record<string, string> }> {
  const res = await CapacitorHttp.get({
    url,
    headers: {
      'User-Agent': MOBILE_UA,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
      ...extraHeaders,
    },
    responseType: 'text',
  });
  const text = typeof res.data === 'string' ? res.data : JSON.stringify(res.data ?? '');
  return { status: res.status, text, headers: res.headers || {} };
}

export async function nativePostJson<T>(
  url: string,
  body: Record<string, unknown>,
  extraHeaders?: Record<string, string>
): Promise<T> {
  const res = await CapacitorHttp.post({
    url,
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': MOBILE_UA,
      ...extraHeaders,
    },
    data: body,
  });
  if (typeof res.data === 'string') {
    return JSON.parse(res.data) as T;
  }
  return res.data as T;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function resolveMobileTransferToken(
  token: string,
  onCountdown?: (remainingSec: number, totalSec: number, host: string) => void
): Promise<TransferResolveResult> {
  const goHeaders = {
    Origin: 'https://lewdzone.com',
    Referer: 'https://lewdzone.com/go/',
  };

  const start = await nativePostJson<TransferStartResponse>(GO_API_URL, { action: 'start', token }, goHeaders);
  if (!start.ok) {
    throw new Error(start.error || 'LewdZone transfer API rejected this link.');
  }

  const host = (start.host || '').toLowerCase();
  const platform = (start.platform || '').toLowerCase();
  const version = start.version || '';
  const own = Boolean(start.own);

  if (start.captcha) {
    return {
      url: '',
      host,
      platform,
      version,
      own,
      requiresInteractiveTransfer: true,
      transferPageUrl: `https://lewdzone.com/go/#t=${encodeURIComponent(token)}`,
    };
  }

  if (!start.ticket) {
    throw new Error('LewdZone transfer API did not return a reveal ticket.');
  }

  const waitSec = Math.max(1, Number(start.wait ?? 9));
  const totalSec = waitSec + 1;
  for (let remaining = totalSec; remaining > 0; remaining--) {
    onCountdown?.(remaining, totalSec, host);
    await sleep(1000);
  }
  onCountdown?.(0, totalSec, host);

  for (let attempt = 0; attempt <= 4; attempt++) {
    const rev = await nativePostJson<TransferRevealResponse>(
      GO_API_URL,
      { action: 'reveal', token, ticket: start.ticket },
      goHeaders
    );
    if (rev.ok && rev.url) {
      return {
        url: sanitizeRevealedUrl(rev.url),
        host,
        platform,
        version,
        own,
      };
    }
    if (rev.retry_in && attempt < 4) {
      await sleep((rev.retry_in + 0.5) * 1000);
      continue;
    }
    throw new Error(rev.error || 'LewdZone transfer reveal failed.');
  }

  throw new Error('LewdZone transfer reveal timed out.');
}

async function resolvePixeldrain(url: string, apiKey?: string): Promise<MobileResolvedDownload> {
  const m = url.match(/pixeldrain\.com\/(?:u|file|api\/file)\/([A-Za-z0-9_-]+)/i);
  if (!m) return { requiresInteractive: true, interactiveUrl: url };
  const id = m[1];
  const headers: Record<string, string> = {};
  if (apiKey) {
    headers.Authorization = `Basic ${btoa(`:${apiKey}`)}`;
  }

  const infoRes = await CapacitorHttp.get({
    url: `https://pixeldrain.com/api/file/${id}/info`,
    headers: { 'User-Agent': MOBILE_UA, ...headers },
  });
  const info = typeof infoRes.data === 'string' ? JSON.parse(infoRes.data) : infoRes.data;
  if (!info || info.success === false) {
    throw new Error(info?.message || 'Pixeldrain file not found.');
  }
  return {
    directUrl: `https://pixeldrain.com/api/file/${id}?download`,
    fileName: info.name || `${id}.apk`,
    fileSize: typeof info.size === 'number' ? info.size : undefined,
    headers,
  };
}

async function resolveGofile(url: string, savedToken?: string): Promise<MobileResolvedDownload> {
  const m = url.match(/gofile\.io\/d\/([A-Za-z0-9]+)/i);
  if (!m) return { requiresInteractive: true, interactiveUrl: url };
  const contentId = m[1];

  let token = savedToken || '';
  if (!token) {
    const accRes = await CapacitorHttp.post({
      url: 'https://api.gofile.io/accounts',
      headers: { 'User-Agent': MOBILE_UA },
      data: {},
    });
    const acc = typeof accRes.data === 'string' ? JSON.parse(accRes.data) : accRes.data;
    token = acc?.data?.token || '';
  }
  if (!token) throw new Error('Gofile guest session failed.');

  const contentRes = await CapacitorHttp.get({
    url: `https://api.gofile.io/contents/${contentId}?wt=4fd6sg89d7s6`,
    headers: {
      'User-Agent': MOBILE_UA,
      Authorization: `Bearer ${token}`,
    },
  });
  const payload = typeof contentRes.data === 'string' ? JSON.parse(contentRes.data) : contentRes.data;
  const children = payload?.data?.children || {};
  const files = Object.values(children).filter((c: any) => c && c.type === 'file' && c.link) as any[];
  if (files.length === 0) throw new Error('Gofile folder is empty or deleted.');
  const picked = files.find((f) => /\.apk$/i.test(f.name || '')) || files[0];

  return {
    directUrl: picked.link,
    fileName: picked.name || `${contentId}.apk`,
    fileSize: typeof picked.size === 'number' ? picked.size : undefined,
    headers: { Cookie: `accountToken=${token}` },
  };
}

export async function resolveMobileHostDownload(
  hostSlug: string,
  revealedUrl: string,
  creds: MobileVaultCreds
): Promise<MobileResolvedDownload> {
  const h = hostSlug.toLowerCase();
  const meta = getHostMeta(h);

  if (h === 'pixeldrain') return resolvePixeldrain(revealedUrl, creds.pixeldrainApiKey);
  if (h === 'gofile') return resolveGofile(revealedUrl, creds.gofileToken);
  if (h === 'catbox') {
    const fileName = decodeURIComponent(revealedUrl.split('/').pop() || 'download.apk').split('?')[0];
    return { directUrl: revealedUrl, fileName };
  }

  // Tier 2 hosts (and MEGA/FileKnot/Transfaze web flows on Android) use the native AdShield Safe Download WebView
  if (meta.tier === 'interactive' || h === 'mega' || h === 'fileknot' || h === 'transfaze' || h === 'anonzip') {
    return { requiresInteractive: true, interactiveUrl: revealedUrl };
  }

  return { requiresInteractive: true, interactiveUrl: revealedUrl };
}
