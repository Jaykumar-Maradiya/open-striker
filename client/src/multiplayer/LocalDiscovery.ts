import QRCode from 'qrcode';
import type { LocalHostInfo } from '@operation-strike/shared';

const RECENT_LAN_HOSTS_KEY = 'opstrike_recent_lan_hosts_v1';

export interface DiscoveredLocalHost {
  url: string;
  info: LocalHostInfo;
  pingMs: number;
}

export interface ProbeResult {
  ok: boolean;
  url: string;
  info?: LocalHostInfo;
  pingMs?: number;
  error?: string;
}

export function normalizeHostUrl(rawInput: string, defaultPort = 3002): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return `http://localhost:${defaultPort}`;
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed.replace(/\/+$/, '');
  }
  if (trimmed.includes(':')) {
    return `http://${trimmed.replace(/\/+$/, '')}`;
  }
  return `http://${trimmed}:${defaultPort}`;
}

export function saveRecentLanHost(url: string): void {
  try {
    const existing = getRecentLanHosts().filter((u) => u !== url);
    existing.unshift(url);
    localStorage.setItem(RECENT_LAN_HOSTS_KEY, JSON.stringify(existing.slice(0, 6)));
  } catch {
    // ignore storage errors
  }
}

export function getRecentLanHosts(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_LAN_HOSTS_KEY);
    if (raw) return JSON.parse(raw) as string[];
  } catch {
    // ignore
  }
  return [];
}

export async function probeLocalHost(rawUrl: string, timeoutMs = 2200): Promise<ProbeResult> {
  const url = normalizeHostUrl(rawUrl);
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  const start = performance.now();

  try {
    const res = await fetch(`${url}/api/local/info`, {
      method: 'GET',
      signal: controller.signal
    });
    const pingMs = Math.max(1, Math.round(performance.now() - start));
    if (!res.ok) {
      return { ok: false, url, error: `Host responded with HTTP ${res.status}.` };
    }
    const info = (await res.json()) as LocalHostInfo;
    if (info.scope !== 'local') {
      return {
        ok: false,
        url,
        error: 'Target server is not running in Local LAN Host mode.'
      };
    }
    return { ok: true, url, info, pingMs };
  } catch (err) {
    const msg =
      (err as Error).name === 'AbortError'
        ? 'Connection timed out. Ensure host server is running and both devices are on the same Wi-Fi/Hotspot.'
        : 'Host unreachable. Check IP address, port, and Windows/OS firewall.';
    return { ok: false, url, error: msg };
  } finally {
    clearTimeout(timer);
  }
}

export async function discoverLocalHosts(extraCandidates: string[] = []): Promise<DiscoveredLocalHost[]> {
  const host = window.location.hostname || 'localhost';
  const candidateSet = new Set<string>([
    window.location.origin,
    `http://${host}:3002`,
    'http://localhost:3002',
    'http://127.0.0.1:3002',
    ...getRecentLanHosts(),
    ...extraCandidates.map((c) => normalizeHostUrl(c))
  ]);

  const probes = await Promise.all(
    Array.from(candidateSet).map((url) => probeLocalHost(url, 1500))
  );

  const seenHostPorts = new Set<string>();
  const discovered: DiscoveredLocalHost[] = [];
  for (const p of probes) {
    if (!p.ok || !p.info) continue;
    const dedupKey = `${p.info.hostname}:${p.info.port}:${p.info.addresses.join(',')}`;
    if (seenHostPorts.has(dedupKey)) continue;
    seenHostPorts.add(dedupKey);
    discovered.push({
      url: p.url,
      info: p.info,
      pingMs: p.pingMs ?? 1
    });
  }
  return discovered;
}

export async function generateQrDataUrl(text: string): Promise<string> {
  return QRCode.toDataURL(text, {
    width: 196,
    margin: 2,
    color: {
      dark: '#101412',
      light: '#f4f6f0'
    }
  });
}
