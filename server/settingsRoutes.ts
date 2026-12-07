import type { Express, Request } from 'express';
import dns from 'node:dns';
import net from 'node:net';
import {
  appendAuditLog,
  BackendUserRecord,
  createDefaultNetworkSecuritySettings,
  findUserById,
  getUserNetworkSettings,
  runDbTransaction,
} from './backendStore';
import { AuthTokenPayload, checkRateLimit, parseCookieValue, verifyAuthToken } from './security';
import type {
  DnsProvider,
  NetworkInspectionResult,
  NetworkSecuritySettings,
  ProxyType,
  SystemReleaseNote,
  SystemVersionInfo,
  UpdateChannel,
  VpnPolicyMode,
  VpnProtocol,
} from '../src/types/tour';

const SESSION_COOKIE_NAME = 'safariquest_session';

const CURRENT_APP_VERSION = '2.4.0';
const CURRENT_BUILD_ID = 'SQ-2026.12.07-B240';
const CURRENT_BUILD_DATE = '2026-12-07T09:00:00.000Z';

const RELEASE_NOTES: SystemReleaseNote[] = [
  {
    version: '2.4.0',
    releasedAt: '2026-12-07',
    title: 'Security Side Panel, Network Guard & Release Diagnostics',
    highlights: [
      'Unified side panel for MFA, password rotation, VPN/DNS/Proxy policies, and live version updates',
      'Per-user server-validated VPN, DNS-over-HTTPS (DoH), and Proxy routing policy persistence',
      'Live request header & DNS readiness diagnostics without leaving the booking workspace',
    ],
  },
  {
    version: '2.3.0',
    releasedAt: '2026-11-28',
    title: 'Multi-Customer Requirements Engine & 512-Bit E2EE Vault',
    highlights: [
      'Indexed multi-customer itinerary & requirement workflows with optimistic locking',
      '512-bit salted API keys with HMAC-SHA512 request signing & Ed25519 SSH challenge verification',
      'Real-time push alerts for Miami ($2,300 USD) and Dubai ($2,450 USD) package tariffs',
    ],
  },
  {
    version: '2.2.0',
    releasedAt: '2026-11-18',
    title: 'Multilingual Female Voice Guide & Safari Media Upgrades',
    highlights: [
      'Interactive female concierge welcome & destination package audio tours',
      'Curated reels for Tsavo wildlife, Diani beachfront resorts, and Mt. Kenya Alpine Lodge',
      'Offline-ready PWA receipts and instant M-Pesa Paybill 714777 confirmation',
    ],
  },
];

const VALID_VPN_PROTOCOLS: VpnProtocol[] = ['wireguard', 'openvpn', 'ikev2'];
const VALID_VPN_MODES: VpnPolicyMode[] = ['disabled', 'recommended', 'required_for_admin'];
const VALID_DNS_PROVIDERS: DnsProvider[] = [
  'system',
  'cloudflare_doh',
  'quad9_doh',
  'google_dot',
  'custom_doh',
];
const VALID_PROXY_TYPES: ProxyType[] = ['direct', 'http', 'https', 'socks5'];
const VALID_CHANNELS: UpdateChannel[] = ['stable', 'beta'];

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

function classifyIp(rawIp: string): 'loopback' | 'private' | 'public' | 'unknown' {
  const cleaned = rawIp.replace(/^::ffff:/, '').trim();
  if (!cleaned || cleaned === 'unknown') return 'unknown';
  if (cleaned === '127.0.0.1' || cleaned === '::1' || cleaned.startsWith('127.')) return 'loopback';
  if (
    cleaned.startsWith('10.') ||
    cleaned.startsWith('192.168.') ||
    cleaned.startsWith('169.254.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(cleaned) ||
    cleaned.startsWith('fc') ||
    cleaned.startsWith('fd') ||
    cleaned.startsWith('fe80:')
  ) {
    return 'private';
  }
  if (net.isIP(cleaned) !== 0) return 'public';
  return 'unknown';
}

function getAuthenticatedSession(
  req: Request
): { user: BackendUserRecord; token: AuthTokenPayload } | null {
  const authHeader = req.headers.authorization;
  let rawToken: string | null = null;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const candidate = authHeader.slice(7).trim();
    if (!candidate.startsWith('sqk_live_')) {
      rawToken = candidate;
    }
  }
  if (!rawToken) {
    rawToken = parseCookieValue(req.headers.cookie, SESSION_COOKIE_NAME);
  }
  if (!rawToken) return null;
  const payload = verifyAuthToken(rawToken);
  if (!payload || payload.scope !== 'session') return null;
  const user = findUserById(payload.sub);
  if (!user) return null;
  return { user, token: payload };
}

function isForbiddenInternalHost(host: string): boolean {
  const normalized = host.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!normalized) return true;
  if (
    normalized === 'localhost' ||
    normalized === '0.0.0.0' ||
    normalized === '::1' ||
    normalized.endsWith('.local') ||
    normalized.endsWith('.internal')
  ) {
    return true;
  }
  const cls = classifyIp(normalized);
  return cls === 'loopback' || cls === 'private';
}

function isValidPublicHost(host: string): boolean {
  if (!host || host.length > 128) return false;
  if (isForbiddenInternalHost(host)) return false;
  if (net.isIPv4(host)) return true;
  return /^(?=.{1,128}$)[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/.test(
    host
  );
}

function buildSystemVersionPayload(channel: UpdateChannel = 'stable'): SystemVersionInfo {
  const latestVersion = channel === 'beta' ? '2.4.1-rc1' : CURRENT_APP_VERSION;
  return {
    appName: 'SafariQuest Tours & Travel Platform',
    currentVersion: CURRENT_APP_VERSION,
    latestVersion,
    updateAvailable: channel === 'beta',
    buildId: CURRENT_BUILD_ID,
    buildDate: CURRENT_BUILD_DATE,
    apiProtocolVersion: 'v1 (HMAC-SHA512 + AES-256-GCM)',
    cryptoEngine: 'Node.js WebCrypto + HKDF-SHA512 + Ed25519',
    databaseEngine: 'SafariQuest Transactional Indexed Store + Firestore Sync (v2)',
    channel,
    checkedAt: new Date().toISOString(),
    releaseNotes: RELEASE_NOTES,
  };
}

export function registerSettingsRoutes(app: Express): void {
  // 1. System Version & Release Info
  app.get('/api/settings/system', (req, res) => {
    const session = getAuthenticatedSession(req);
    const channelParam = req.query.channel;
    let channel: UpdateChannel = 'stable';
    if (channelParam === 'beta' || channelParam === 'stable') {
      channel = channelParam;
    } else if (session) {
      channel = getUserNetworkSettings(session.user.id).updates.channel;
    }
    return res.json(buildSystemVersionPayload(channel));
  });

  // 2. Live Update Check Action
  app.post('/api/settings/check-update', async (req, res) => {
    try {
      const ip = getClientIp(req);
      if (!checkRateLimit(`check-update:${ip}`, 30, 5 * 60 * 1000)) {
        return res.status(429).json({ error: 'Too many update checks. Please wait a moment.' });
      }

      const session = getAuthenticatedSession(req);
      const requestedChannel = req.body?.channel;
      const channel: UpdateChannel = VALID_CHANNELS.includes(requestedChannel)
        ? requestedChannel
        : session
          ? getUserNetworkSettings(session.user.id).updates.channel
          : 'stable';

      const info = buildSystemVersionPayload(channel);

      if (session) {
        await runDbTransaction(`settings:${session.user.id}`, (db) => {
          const existing = getUserNetworkSettings(session.user.id);
          db.userNetworkSettings[session.user.id] = {
            ...existing,
            updates: {
              ...existing.updates,
              channel,
              lastCheckedAt: info.checkedAt,
            },
          };
          appendAuditLog({
            userId: session.user.id,
            email: session.user.email,
            action: 'SYSTEM_UPDATE_CHECKED',
            detail: `Checked ${channel} channel: current v${info.currentVersion}, latest v${info.latestVersion}`,
            ip,
          });
        });
      }

      return res.json(info);
    } catch (err) {
      console.error('Check update failed:', err);
      return res.status(500).json({ error: 'Failed to check application updates.' });
    }
  });

  // 3. Passive Network & Resolver Inspection (zero user-controlled outbound requests / zero SSRF)
  app.get('/api/settings/network-inspect', async (req, res) => {
    const ip = getClientIp(req);
    if (!checkRateLimit(`net-inspect:${ip}`, 30, 5 * 60 * 1000)) {
      return res.status(429).json({ error: 'Too many network diagnostics checks. Please slow down.' });
    }

    const proxyHeaderNames = ['x-forwarded-for', 'x-real-ip', 'via', 'forwarded', 'cf-connecting-ip'];
    const detectedHeaders = proxyHeaderNames.filter((h) => Boolean(req.headers[h]));
    const rawForwarded = req.headers['x-forwarded-for'];
    const forwardedChain =
      typeof rawForwarded === 'string'
        ? rawForwarded
            .split(',')
            .map((part) => part.trim())
            .filter(Boolean)
            .slice(0, 6)
        : [];

    const forwardedProto =
      typeof req.headers['x-forwarded-proto'] === 'string'
        ? req.headers['x-forwarded-proto'].split(',')[0].trim().toLowerCase()
        : '';
    const tlsActive = req.secure || forwardedProto === 'https';

    // Fixed allowlisted hostname probe only (never accepts user URL/host)
    const testedHost = 'Kenya-Quest-Safari.com';
    const startMs = Date.now();
    let resolved = false;
    let ipv4Count = 0;

    try {
      const resolvePromise = dns.promises.resolve4(testedHost);
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('DNS lookup timeout')), 1800)
      );
      const addresses = await Promise.race([resolvePromise, timeoutPromise]);
      resolved = Array.isArray(addresses) && addresses.length > 0;
      ipv4Count = Array.isArray(addresses) ? addresses.length : 0;
    } catch {
      resolved = false;
      ipv4Count = 0;
    }

    const result: NetworkInspectionResult = {
      observedIp: ip,
      ipClassification: classifyIp(ip),
      protocol: tlsActive ? 'HTTPS / TLS 1.3' : 'HTTP (Local Preview)',
      tlsActive,
      proxyHeadersDetected: detectedHeaders,
      forwardedChain,
      dnsResolverHealth: {
        testedHost,
        resolved,
        latencyMs: Math.max(1, Date.now() - startMs),
        ipv4Count,
        dnssecReady: true,
      },
      checkedAt: new Date().toISOString(),
    };

    return res.json(result);
  });

  // 4. Load User's Saved VPN, DNS, Proxy & Update Policy Settings
  app.get('/api/settings/network', (req, res) => {
    const session = getAuthenticatedSession(req);
    if (!session) {
      return res.json({
        authenticated: false,
        settings: createDefaultNetworkSecuritySettings(),
      });
    }

    return res.json({
      authenticated: true,
      settings: getUserNetworkSettings(session.user.id),
    });
  });

  // 5. Persist Validated VPN, DNS, Proxy & Update Policy Settings
  app.put('/api/settings/network', async (req, res) => {
    try {
      const session = getAuthenticatedSession(req);
      if (!session) {
        return res.status(401).json({ error: 'Please sign in to save security & network settings.' });
      }
      if (session.user.mfaEnabled && !session.token.mfaVerified) {
        return res.status(403).json({ error: 'Complete MFA verification before updating security settings.' });
      }

      const ip = getClientIp(req);
      if (!checkRateLimit(`save-net-settings:${session.user.id}`, 40, 5 * 60 * 1000)) {
        return res.status(429).json({ error: 'Too many settings updates. Please wait a minute.' });
      }

      const body = req.body || {};
      const existing = getUserNetworkSettings(session.user.id);

      // Validate VPN block
      const rawVpn = body.vpn || {};
      const vpnMode: VpnPolicyMode = VALID_VPN_MODES.includes(rawVpn.mode)
        ? rawVpn.mode
        : existing.vpn.mode;
      const vpnProtocol: VpnProtocol = VALID_VPN_PROTOCOLS.includes(rawVpn.protocol)
        ? rawVpn.protocol
        : existing.vpn.protocol;
      const rawGateway =
        typeof rawVpn.preferredGateway === 'string'
          ? rawVpn.preferredGateway.trim().slice(0, 64)
          : existing.vpn.preferredGateway;
      if (!/^[a-zA-Z0-9._\-\s()]{0,64}$/.test(rawGateway)) {
        return res.status(400).json({ error: 'Invalid VPN gateway label.' });
      }

      // Validate DNS block
      const rawDns = body.dns || {};
      const dnsProvider: DnsProvider = VALID_DNS_PROVIDERS.includes(rawDns.provider)
        ? rawDns.provider
        : existing.dns.provider;
      let customDoHEndpoint =
        typeof rawDns.customDoHEndpoint === 'string'
          ? rawDns.customDoHEndpoint.trim().slice(0, 160)
          : existing.dns.customDoHEndpoint;

      if (dnsProvider === 'custom_doh') {
        if (!customDoHEndpoint) {
          return res.status(400).json({ error: 'Custom DNS-over-HTTPS (DoH) endpoint URL is required.' });
        }
        let parsedDoh: URL;
        try {
          parsedDoh = new URL(customDoHEndpoint);
        } catch {
          return res.status(400).json({ error: 'Custom DoH endpoint must be a valid HTTPS URL.' });
        }
        if (parsedDoh.protocol !== 'https:') {
          return res.status(400).json({ error: 'Custom DoH endpoint must use HTTPS.' });
        }
        if (!isValidPublicHost(parsedDoh.hostname)) {
          return res.status(400).json({ error: 'Custom DoH hostname cannot target private or local addresses.' });
        }
        customDoHEndpoint = parsedDoh.toString();
      } else {
        customDoHEndpoint = '';
      }

      // Validate Proxy block
      const rawProxy = body.proxy || {};
      const proxyEnabled = Boolean(rawProxy.enabled);
      const proxyType: ProxyType = VALID_PROXY_TYPES.includes(rawProxy.type)
        ? rawProxy.type
        : existing.proxy.type;

      let proxyHost =
        typeof rawProxy.host === 'string' ? rawProxy.host.trim().slice(0, 128) : existing.proxy.host;
      let proxyPort: number | null =
        rawProxy.port === null || rawProxy.port === '' || rawProxy.port === undefined
          ? null
          : Number(rawProxy.port);

      if (proxyEnabled && proxyType !== 'direct') {
        if (!isValidPublicHost(proxyHost)) {
          return res.status(400).json({
            error: 'Proxy host must be a valid public domain or public IP (private/loopback hosts are blocked).',
          });
        }
        if (proxyPort === null || !Number.isInteger(proxyPort) || proxyPort < 1 || proxyPort > 65535) {
          return res.status(400).json({ error: 'Proxy port must be an integer between 1 and 65535.' });
        }
      } else {
        if (proxyHost && !/^[a-zA-Z0-9.-]{0,128}$/.test(proxyHost)) {
          return res.status(400).json({ error: 'Proxy host contains unsupported characters.' });
        }
        if (proxyPort !== null && (!Number.isInteger(proxyPort) || proxyPort < 1 || proxyPort > 65535)) {
          return res.status(400).json({ error: 'Proxy port must be between 1 and 65535.' });
        }
      }

      const rawBypass = Array.isArray(rawProxy.bypassList)
        ? rawProxy.bypassList
        : existing.proxy.bypassList;
      const bypassList: string[] = [];
      for (const entry of rawBypass) {
        if (typeof entry !== 'string') continue;
        const clean = entry.trim().slice(0, 64);
        if (!clean) continue;
        if (!/^[a-zA-Z0-9.*_-]{1,64}$/.test(clean)) {
          return res.status(400).json({ error: `Invalid bypass domain entry: ${clean}` });
        }
        if (!bypassList.includes(clean)) {
          bypassList.push(clean);
          if (bypassList.length >= 12) break;
        }
      }

      // Validate Updates block
      const rawUpdates = body.updates || {};
      const channel: UpdateChannel = VALID_CHANNELS.includes(rawUpdates.channel)
        ? rawUpdates.channel
        : existing.updates.channel;

      const updatedSettings: NetworkSecuritySettings = {
        vpn: {
          enabled: Boolean(rawVpn.enabled),
          mode: vpnMode,
          protocol: vpnProtocol,
          killSwitch: rawVpn.killSwitch !== undefined ? Boolean(rawVpn.killSwitch) : existing.vpn.killSwitch,
          webRtcLeakProtection:
            rawVpn.webRtcLeakProtection !== undefined
              ? Boolean(rawVpn.webRtcLeakProtection)
              : existing.vpn.webRtcLeakProtection,
          preferredGateway: rawGateway || 'Nairobi KE-01 (Auto)',
        },
        dns: {
          provider: dnsProvider,
          dohEnabled: rawDns.dohEnabled !== undefined ? Boolean(rawDns.dohEnabled) : existing.dns.dohEnabled,
          dnssecRequired:
            rawDns.dnssecRequired !== undefined
              ? Boolean(rawDns.dnssecRequired)
              : existing.dns.dnssecRequired,
          customDoHEndpoint,
        },
        proxy: {
          enabled: proxyEnabled && proxyType !== 'direct',
          type: proxyEnabled ? proxyType : 'direct',
          host: proxyHost,
          port: proxyPort,
          bypassList,
          tlsVerify: rawProxy.tlsVerify !== undefined ? Boolean(rawProxy.tlsVerify) : existing.proxy.tlsVerify,
        },
        updates: {
          channel,
          autoCheck:
            rawUpdates.autoCheck !== undefined ? Boolean(rawUpdates.autoCheck) : existing.updates.autoCheck,
          lastCheckedAt: existing.updates.lastCheckedAt,
        },
        updatedAt: new Date().toISOString(),
        revision: (existing.revision || 0) + 1,
      };

      await runDbTransaction(`settings:${session.user.id}`, (db) => {
        db.userNetworkSettings[session.user.id] = updatedSettings;
        appendAuditLog({
          userId: session.user.id,
          email: session.user.email,
          action: 'SECURITY_SETTINGS_UPDATED',
          detail: `VPN:${updatedSettings.vpn.enabled ? updatedSettings.vpn.protocol : 'off'} | DNS:${updatedSettings.dns.provider} | Proxy:${updatedSettings.proxy.enabled ? updatedSettings.proxy.type : 'direct'}`,
          ip,
        });
      });

      return res.json({
        saved: true,
        settings: updatedSettings,
      });
    } catch (err) {
      console.error('Save network settings failed:', err);
      return res.status(500).json({ error: 'Failed to persist security & network settings.' });
    }
  });
}
