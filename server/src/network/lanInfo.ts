import dgram from 'node:dgram';
import os from 'node:os';

export function getLanIpv4Addresses(): string[] {
  const nets = os.networkInterfaces();
  const addresses: string[] = [];

  for (const name of Object.keys(nets)) {
    const entries = nets[name];
    if (!entries) continue;
    for (const net of entries) {
      const family = String(net.family);
      if ((family === 'IPv4' || family === '4') && !net.internal) {
        addresses.push(net.address);
      }
    }
  }

  // Prefer private RFC1918 LAN addresses (192.168.x.x, 10.x.x.x, 172.16-31.x.x) first
  return addresses.sort((a, b) => {
    const score = (ip: string) =>
      ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : ip.startsWith('172.') ? 2 : 3;
    return score(a) - score(b);
  });
}

/**
 * Optional lightweight UDP LAN beacon broadcaster for local host servers.
 * Fails gracefully if OS/firewall restricts UDP broadcast.
 */
export class LanBeaconBroadcaster {
  private socket: dgram.Socket | null = null;
  private timer: NodeJS.Timeout | null = null;
  private port: number;
  private getRoomCount: () => number;

  constructor(httpPort: number, getRoomCount: () => number) {
    this.port = httpPort;
    this.getRoomCount = getRoomCount;
  }

  start(): void {
    try {
      this.socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      this.socket.on('error', () => {
        // Ignore restricted socket errors on locked-down hosts
      });
      this.socket.bind(() => {
        try {
          this.socket?.setBroadcast(true);
        } catch {
          // ignore
        }
        this.timer = setInterval(() => this.broadcast(), 3000);
        this.broadcast();
      });
    } catch {
      this.socket = null;
    }
  }

  private broadcast(): void {
    if (!this.socket) return;
    const payload = Buffer.from(
      JSON.stringify({
        game: 'OPERATION_STRIKE',
        scope: 'local',
        port: this.port,
        hostname: os.hostname(),
        addresses: getLanIpv4Addresses(),
        rooms: this.getRoomCount(),
        timestamp: Date.now()
      })
    );
    try {
      this.socket.send(payload, 0, payload.length, 41234, '255.255.255.255');
    } catch {
      // ignore
    }
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.socket) {
      try {
        this.socket.close();
      } catch {
        // ignore
      }
      this.socket = null;
    }
  }
}
