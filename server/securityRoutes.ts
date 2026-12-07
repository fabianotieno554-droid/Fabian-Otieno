import type { Express, NextFunction, Request, Response } from 'express';
import crypto from 'node:crypto';
import {
  ApiKeyRecord,
  ApiKeyScope,
  appendAuditLog,
  BackendUserRecord,
  findUserByEmail,
  findUserById,
  getDb,
  persistDb,
  queryCustomerRequirements,
  runDbTransaction,
  sanitizeCustomerRequirement,
  ServerBookingRecord,
  SshKeyRecord,
} from './backendStore';
import { buildValidatedRequirementRecord } from './requirementRoutes';
import {
  assertFreshNonceAndTimestamp,
  computeHmacSha512Signature,
  createE2eeHandshake,
  decryptE2eeEnvelope,
  decryptVaultSecret,
  encryptE2eeEnvelope,
  EncryptedEnvelope,
  encryptVaultSecret,
  generateHighEntropyApiKey,
  getActiveE2eeChannelCount,
  verifyApiKeySecret,
} from './cryptoEngine';
import {
  generateEd25519SshKeypair,
  getOrCreateServerHostSshIdentity,
  parseOpenSshPublicKey,
  verifySshChallengeSignature,
} from './sshEngine';
import {
  AuthTokenPayload,
  checkRateLimit,
  maskEmail,
  parseCookieValue,
  signAuthToken,
  verifyAuthToken,
} from './security';
import { SIDE_SCROLL_PACKAGES, TOUR_PACKAGES } from '../src/data/toursData';
import type { ApiKeySummary, EndpointSecurityStatus, SshKeySummary } from '../src/types/tour';

const SESSION_COOKIE_NAME = 'safariquest_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;
const CHALLENGE_TTL_SECONDS = 60 * 5;
const SSH_CHALLENGE_TTL_MS = 3 * 60 * 1000;

const VALID_SCOPES: ApiKeyScope[] = [
  'packages:read',
  'bookings:read',
  'bookings:write',
  'notifications:write',
  'security:e2ee',
];

interface PendingSshChallenge {
  challengeId: string;
  challengeText: string;
  sshKeyId: string;
  userId: string;
  fingerprint: string;
  algorithm: 'ssh-ed25519' | 'ssh-rsa';
  spkiPem: string;
  expiresAt: number;
}

const pendingSshChallenges = new Map<string, PendingSshChallenge>();

function pruneSshChallenges(): void {
  const now = Date.now();
  for (const [id, item] of pendingSshChallenges.entries()) {
    if (item.expiresAt <= now) {
      pendingSshChallenges.delete(id);
    }
  }
}

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

function setSessionCookie(res: Response, token: string): void {
  const isHttps = process.env.NODE_ENV === 'production';
  const cookieParts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${SESSION_TTL_SECONDS}`,
  ];
  if (isHttps) {
    cookieParts.push('Secure');
  }
  res.setHeader('Set-Cookie', cookieParts.join('; '));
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

function issueFullSession(res: Response, user: BackendUserRecord, mfaVerified = true): string {
  const token = signAuthToken(
    {
      sub: user.id,
      email: user.email,
      role: user.role,
      scope: 'session',
      mfaVerified,
    },
    SESSION_TTL_SECONDS
  );
  setSessionCookie(res, token);
  return token;
}

function sanitizeApiKey(record: ApiKeyRecord): ApiKeySummary {
  return {
    id: record.id,
    label: record.label,
    keyPrefix: record.keyPrefix,
    bitStrength: record.bitStrength,
    hashAlgorithm: 'HMAC-SHA512 + HKDF-512bp',
    scopes: record.scopes,
    requireHmacSignature: record.requireHmacSignature,
    allowedOrigin: record.allowedOrigin,
    createdAt: record.createdAt,
    expiresAt: record.expiresAt,
    lastUsedAt: record.lastUsedAt,
    usageCount: record.usageCount,
    revoked: record.revoked,
    revokedAt: record.revokedAt,
  };
}

function sanitizeSshKey(record: SshKeyRecord): SshKeySummary {
  const tokens = record.publicKeyLine.split(/\s+/);
  const body = tokens[1] || '';
  const preview =
    body.length > 26
      ? `${tokens[0]} ${body.slice(0, 14)}...${body.slice(-10)}`
      : record.publicKeyLine;

  return {
    id: record.id,
    label: record.label,
    algorithm: record.algorithm,
    fingerprint: record.fingerprint,
    publicKeyPreview: preview,
    createdAt: record.createdAt,
    lastVerifiedAt: record.lastVerifiedAt,
    verificationCount: record.verificationCount,
  };
}

function validateAllowedOrigin(rawOrigin: unknown): string | undefined {
  if (typeof rawOrigin !== 'string' || !rawOrigin.trim()) return undefined;
  const trimmed = rawOrigin.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Allowed origin must be a valid https:// or http:// origin URL.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Allowed origin must use https:// or http://.');
  }
  return parsed.origin;
}

function sanitizeRequestedScopes(rawScopes: unknown): ApiKeyScope[] {
  if (!Array.isArray(rawScopes) || rawScopes.length === 0) {
    return ['packages:read', 'bookings:read', 'security:e2ee'];
  }
  const filtered = rawScopes.filter(
    (s): s is ApiKeyScope => typeof s === 'string' && VALID_SCOPES.includes(s as ApiKeyScope)
  );
  if (filtered.length === 0) {
    throw new Error('At least one valid API key scope is required.');
  }
  return Array.from(new Set(filtered));
}

function buildSecurityStatusPayload(): EndpointSecurityStatus {
  const hostId = getOrCreateServerHostSshIdentity();
  const db = getDb();
  return {
    cipherSuite: 'ECDH-P256 + HKDF-SHA512 + AES-256-GCM',
    keyDerivation: 'HKDF-SHA512 + scrypt (N=16384)',
    masterKeyBits: 512,
    apiKeyEntropyBits: 512,
    sshHostAlgorithm: hostId.algorithm,
    sshHostFingerprint: hostId.fingerprint,
    sshHostPublicKey: hostId.publicKeyLine,
    replayWindowSeconds: 300,
    activeE2eeChannels: getActiveE2eeChannelCount(),
    encryptedRequestsVerified: db.encryptedRequestsVerified || 0,
  };
}

interface AuthenticatedApiKeyRequest extends Request {
  apiKeyRecord?: ApiKeyRecord;
}

function extractApiKeyHeader(req: Request): string | null {
  const xKey = req.headers['x-api-key'];
  if (typeof xKey === 'string' && xKey.trim().length > 0) {
    return xKey.trim();
  }
  const auth = req.headers.authorization;
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
    const token = auth.slice(7).trim();
    if (token.startsWith('sqk_live_')) {
      return token;
    }
  }
  return null;
}

function requireApiKeyScope(requiredScope: ApiKeyScope) {
  return async (req: AuthenticatedApiKeyRequest, res: Response, next: NextFunction) => {
    try {
      const ip = getClientIp(req);
      if (!checkRateLimit(`apiv1:${ip}`, 90, 60 * 1000)) {
        return res.status(429).json({ error: 'API gateway rate limit exceeded.' });
      }

      const rawKey = extractApiKeyHeader(req);
      if (!rawKey || !rawKey.startsWith('sqk_live_')) {
        return res.status(401).json({
          error: 'Missing or malformed 512-bit API key. Supply X-API-Key or Authorization: Bearer sqk_live_...',
        });
      }

      // Extract the embedded key id segment: sqk_live_<8hex>_<token>
      const segs = rawKey.split('_');
      if (segs.length < 4 || segs[0] !== 'sqk' || segs[1] !== 'live') {
        return res.status(401).json({ error: 'Invalid SafariQuest API key structure.' });
      }
      const keyPrefixShort = `sqk_live_${segs[2]}`;

      const db = getDb();
      const candidates = Object.values(db.apiKeys).filter(
        (k) => !k.revoked && k.keyPrefix.startsWith(keyPrefixShort)
      );

      let matchedRecord: ApiKeyRecord | null = null;
      for (const candidate of candidates) {
        if (verifyApiKeySecret(rawKey, candidate.keySalt, candidate.keyHash)) {
          matchedRecord = candidate;
          break;
        }
      }

      if (!matchedRecord) {
        return res.status(401).json({ error: 'Invalid or revoked API key.' });
      }

      if (matchedRecord.expiresAt && new Date(matchedRecord.expiresAt).getTime() <= Date.now()) {
        return res.status(401).json({ error: 'API key has expired. Rotate or issue a new key.' });
      }

      if (matchedRecord.allowedOrigin) {
        const reqOrigin = req.headers.origin;
        if (typeof reqOrigin === 'string' && reqOrigin !== matchedRecord.allowedOrigin) {
          return res.status(403).json({ error: 'Request Origin rejected by API key origin allowlist.' });
        }
      }

      if (!matchedRecord.scopes.includes(requiredScope)) {
        return res.status(403).json({
          error: `API key lacks required scope "${requiredScope}".`,
        });
      }

      // Enforce canonical HMAC-SHA512 request signature + anti-replay nonce when configured
      if (matchedRecord.requireHmacSignature) {
        const tsHeader = req.headers['x-sq-timestamp'];
        const nonceHeader = req.headers['x-sq-nonce'];
        const sigHeader = req.headers['x-sq-signature'];
        if (
          typeof tsHeader !== 'string' ||
          typeof nonceHeader !== 'string' ||
          typeof sigHeader !== 'string'
        ) {
          return res.status(401).json({
            error:
              'This API key requires canonical HMAC-SHA512 request signing (X-SQ-Timestamp, X-SQ-Nonce, X-SQ-Signature).',
          });
        }

        if (!assertFreshNonceAndTimestamp(nonceHeader, tsHeader)) {
          return res.status(401).json({
            error: 'Request timestamp outside 5-minute window or duplicate replay nonce detected.',
          });
        }

        if (!matchedRecord.hmacSecretEncrypted) {
          return res.status(500).json({ error: 'API key signing material unavailable.' });
        }

        const hmacSecret = decryptVaultSecret(matchedRecord.hmacSecretEncrypted, matchedRecord.id);
        const bodyText =
          req.body && Object.keys(req.body).length > 0 ? JSON.stringify(req.body) : '';
        const expectedSig = computeHmacSha512Signature({
          secret: hmacSecret,
          method: req.method,
          path: req.originalUrl,
          timestamp: tsHeader,
          nonce: nonceHeader,
          bodyText,
        });

        const a = Buffer.from(sigHeader.trim().toLowerCase(), 'hex');
        const b = Buffer.from(expectedSig, 'hex');
        if (a.length !== b.length || a.length === 0 || !crypto.timingSafeEqual(a, b)) {
          return res.status(401).json({ error: 'Invalid HMAC-SHA512 request signature.' });
        }
      }

      matchedRecord.lastUsedAt = new Date().toISOString();
      matchedRecord.lastUsedIp = ip;
      matchedRecord.usageCount += 1;
      await persistDb();

      req.apiKeyRecord = matchedRecord;
      return next();
    } catch (err) {
      console.error('API key authentication error:', err);
      return res.status(500).json({ error: 'Failed to authenticate API key request.' });
    }
  };
}

export function registerSecurityRoutes(app: Express): void {
  // Ensure server SSH host Ed25519 identity & 64-byte vault key are initialized at startup
  getOrCreateServerHostSshIdentity();

  // =========================================================================
  // 1. ENDPOINT CRYPTOGRAPHY & E2EE ECDH + AES-256-GCM HANDSHAKE
  // =========================================================================

  app.get('/api/security/status', (_req, res) => {
    return res.json(buildSecurityStatusPayload());
  });

  app.post('/api/security/handshake', (req, res) => {
    try {
      const ip = getClientIp(req);
      if (!checkRateLimit(`handshake:${ip}`, 40, 60 * 1000)) {
        return res.status(429).json({ error: 'Too many handshake requests. Please slow down.' });
      }

      const { clientPublicKeyRawBase64 } = req.body || {};
      if (typeof clientPublicKeyRawBase64 !== 'string' || !clientPublicKeyRawBase64.trim()) {
        return res.status(400).json({ error: 'clientPublicKeyRawBase64 (65-byte P-256 point) is required.' });
      }

      const handshake = createE2eeHandshake(clientPublicKeyRawBase64);
      return res.json(handshake);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'E2EE handshake failed.' });
    }
  });

  app.post('/api/security/encrypted-echo', async (req, res) => {
    try {
      const ip = getClientIp(req);
      if (!checkRateLimit(`e2ee_echo:${ip}`, 50, 60 * 1000)) {
        return res.status(429).json({ error: 'Rate limit exceeded.' });
      }

      const envelope = req.body as EncryptedEnvelope;
      const { payload, channel } = decryptE2eeEnvelope(envelope);

      const db = getDb();
      db.encryptedRequestsVerified = (db.encryptedRequestsVerified || 0) + 1;
      await persistDb();

      const responseData = {
        verified: true,
        cipherSuite: 'ECDH-P256 + HKDF-SHA512 + AES-256-GCM',
        masterKeyStrengthBits: 512,
        channelId: channel.channelId,
        channelRequestNumber: channel.requestCount,
        totalVerifiedEncryptedRequests: db.encryptedRequestsVerified,
        receivedMessage:
          typeof payload.message === 'string'
            ? payload.message.slice(0, 200)
            : 'Encrypted SafariQuest payload verified',
        serverTimestamp: new Date().toISOString(),
        sshHostFingerprint: getOrCreateServerHostSshIdentity().fingerprint,
      };

      const encryptedResponse = encryptE2eeEnvelope(channel.channelId, responseData);
      return res.json({
        encryptedEnvelope: encryptedResponse,
      });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Encrypted envelope verification failed.' });
    }
  });

  // =========================================================================
  // 2. 64-BYTE (512-BIT) API KEY MANAGEMENT (AUTHENTICATED)
  // =========================================================================

  app.get('/api/security/api-keys', (req, res) => {
    const session = getAuthenticatedSession(req);
    if (!session) {
      return res.status(401).json({ error: 'Authentication required to view API keys.' });
    }
    const db = getDb();
    const isAdmin = session.user.role === 'admin';
    const keys = Object.values(db.apiKeys)
      .filter((k) => isAdmin || k.ownerId === session.user.id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map(sanitizeApiKey);
    return res.json({ apiKeys: keys });
  });

  app.post('/api/security/api-keys', async (req, res) => {
    try {
      const ip = getClientIp(req);
      const session = getAuthenticatedSession(req);
      if (!session) {
        return res.status(401).json({ error: 'Authentication required to create API keys.' });
      }
      if (session.user.mfaEnabled && !session.token.mfaVerified) {
        return res.status(403).json({ error: 'Complete MFA verification before generating API keys.' });
      }
      if (!checkRateLimit(`create_apikey:${session.user.id}`, 15, 10 * 60 * 1000)) {
        return res.status(429).json({ error: 'Too many API key creations. Wait a few minutes.' });
      }

      const body = req.body || {};
      const label = typeof body.label === 'string' ? body.label.trim().slice(0, 80) : '';
      if (label.length < 2) {
        return res.status(400).json({ error: 'API key label must be at least 2 characters.' });
      }

      let scopes = sanitizeRequestedScopes(body.scopes);
      // Only staff/admins may assign notifications:write
      if (session.user.role !== 'admin' && session.user.role !== 'agent') {
        scopes = scopes.filter((s) => s !== 'notifications:write');
      }
      if (scopes.length === 0) {
        scopes = ['packages:read', 'bookings:read', 'security:e2ee'];
      }

      const requireHmacSignature = Boolean(body.requireHmacSignature);
      const allowedOrigin = validateAllowedOrigin(body.allowedOrigin);
      const expiresDaysNum = body.expiresInDays === null ? null : Number(body.expiresInDays || 90);
      const expiresAt =
        expiresDaysNum && Number.isFinite(expiresDaysNum) && expiresDaysNum > 0
          ? new Date(Date.now() + Math.min(expiresDaysNum, 3650) * 86400 * 1000).toISOString()
          : null;

      const generated = generateHighEntropyApiKey();
      const now = new Date().toISOString();

      const record: ApiKeyRecord = {
        id: generated.id,
        ownerId: session.user.id,
        ownerEmail: session.user.email,
        ownerRole: session.user.role,
        label,
        keyPrefix: generated.keyPrefix,
        keyHash: generated.keyHash,
        keySalt: generated.keySalt,
        hmacSecretEncrypted: encryptVaultSecret(generated.plaintextKey, generated.id),
        bitStrength: generated.bitStrength,
        scopes,
        requireHmacSignature,
        allowedOrigin,
        createdAt: now,
        expiresAt,
        usageCount: 0,
        revoked: false,
      };

      const db = getDb();
      db.apiKeys[record.id] = record;

      appendAuditLog({
        userId: session.user.id,
        email: session.user.email,
        action: 'API_KEY_CREATED',
        detail: `Issued 512-bit (64-byte) API key "${label}" (${record.keyPrefix})`,
        ip,
      });
      await persistDb();

      return res.status(201).json({
        apiKey: sanitizeApiKey(record),
        plaintextKey: generated.plaintextKey,
      });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Failed to create API key.' });
    }
  });

  app.post('/api/security/api-keys/:id/rotate', async (req, res) => {
    try {
      const ip = getClientIp(req);
      const session = getAuthenticatedSession(req);
      if (!session) {
        return res.status(401).json({ error: 'Authentication required.' });
      }
      if (session.user.mfaEnabled && !session.token.mfaVerified) {
        return res.status(403).json({ error: 'MFA verification required.' });
      }

      const db = getDb();
      const record = db.apiKeys[req.params.id];
      if (!record) {
        return res.status(404).json({ error: 'API key not found.' });
      }
      if (record.ownerId !== session.user.id && session.user.role !== 'admin') {
        return res.status(403).json({ error: 'You do not have permission to rotate this API key.' });
      }

      const fresh = generateHighEntropyApiKey();
      record.keyPrefix = fresh.keyPrefix;
      record.keySalt = fresh.keySalt;
      record.keyHash = fresh.keyHash;
      record.hmacSecretEncrypted = encryptVaultSecret(fresh.plaintextKey, record.id);
      record.revoked = false;
      delete record.revokedAt;

      appendAuditLog({
        userId: session.user.id,
        email: session.user.email,
        action: 'API_KEY_ROTATED',
        detail: `Rotated 512-bit secret for API key "${record.label}"`,
        ip,
      });
      await persistDb();

      return res.json({
        apiKey: sanitizeApiKey(record),
        plaintextKey: fresh.plaintextKey,
      });
    } catch (err) {
      console.error('Rotate API key error:', err);
      return res.status(500).json({ error: 'Failed to rotate API key.' });
    }
  });

  app.delete('/api/security/api-keys/:id', async (req, res) => {
    try {
      const ip = getClientIp(req);
      const session = getAuthenticatedSession(req);
      if (!session) {
        return res.status(401).json({ error: 'Authentication required.' });
      }

      const db = getDb();
      const record = db.apiKeys[req.params.id];
      if (!record) {
        return res.status(404).json({ error: 'API key not found.' });
      }
      if (record.ownerId !== session.user.id && session.user.role !== 'admin') {
        return res.status(403).json({ error: 'You do not have permission to revoke this API key.' });
      }

      record.revoked = true;
      record.revokedAt = new Date().toISOString();

      appendAuditLog({
        userId: session.user.id,
        email: session.user.email,
        action: 'API_KEY_REVOKED',
        detail: `Revoked API key "${record.label}" (${record.keyPrefix})`,
        ip,
      });
      await persistDb();

      return res.json({ apiKey: sanitizeApiKey(record) });
    } catch (err) {
      console.error('Revoke API key error:', err);
      return res.status(500).json({ error: 'Failed to revoke API key.' });
    }
  });

  // =========================================================================
  // 3. SSH PUBLIC-KEY INFRASTRUCTURE & CRYPTOGRAPHIC CHALLENGE AUTH
  // =========================================================================

  app.get('/api/security/ssh/keys', (req, res) => {
    const session = getAuthenticatedSession(req);
    if (!session) {
      return res.status(401).json({ error: 'Authentication required to inspect SSH keys.' });
    }
    const db = getDb();
    const isAdmin = session.user.role === 'admin';
    const keys = Object.values(db.sshKeys)
      .filter((k) => isAdmin || k.ownerId === session.user.id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map(sanitizeSshKey);
    return res.json({ sshKeys: keys });
  });

  app.post('/api/security/ssh/keys/generate', async (req, res) => {
    try {
      const ip = getClientIp(req);
      const session = getAuthenticatedSession(req);
      if (!session) {
        return res.status(401).json({ error: 'Authentication required to generate SSH keys.' });
      }
      if (session.user.mfaEnabled && !session.token.mfaVerified) {
        return res.status(403).json({ error: 'MFA verification required.' });
      }

      const labelInput = typeof req.body?.label === 'string' ? req.body.label.trim().slice(0, 80) : '';
      const label = labelInput || `SafariQuest-Ed25519-${new Date().toISOString().slice(0, 10)}`;
      const kp = generateEd25519SshKeypair(`${session.user.email}`);

      const db = getDb();
      const record: SshKeyRecord = {
        id: `ssh_${crypto.randomBytes(6).toString('hex')}`,
        ownerId: session.user.id,
        ownerEmail: session.user.email,
        label,
        algorithm: kp.algorithm,
        fingerprint: kp.fingerprint,
        publicKeyLine: kp.publicKeyLine,
        spkiPem: kp.spkiPem,
        createdAt: new Date().toISOString(),
        verificationCount: 0,
      };
      db.sshKeys[record.id] = record;

      appendAuditLog({
        userId: session.user.id,
        email: session.user.email,
        action: 'SSH_KEY_GENERATED',
        detail: `Generated Ed25519 SSH key "${label}" (${record.fingerprint})`,
        ip,
      });
      await persistDb();

      const channelId =
        typeof req.body?.channelId === 'string' && req.body.channelId.trim()
          ? req.body.channelId.trim()
          : null;

      if (channelId) {
        const encryptedEnvelope = encryptE2eeEnvelope(channelId, {
          privateKeyPem: kp.privateKeyPem,
          publicKeyLine: kp.publicKeyLine,
          fingerprint: kp.fingerprint,
        });
        return res.status(201).json({
          sshKey: sanitizeSshKey(record),
          publicKeyLine: kp.publicKeyLine,
          fingerprint: kp.fingerprint,
          encryptedEnvelope,
        });
      }

      return res.status(201).json({
        sshKey: sanitizeSshKey(record),
        privateKeyPem: kp.privateKeyPem,
        publicKeyLine: kp.publicKeyLine,
        fingerprint: kp.fingerprint,
      });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Failed to generate Ed25519 SSH keypair.' });
    }
  });

  app.post('/api/security/ssh/keys', async (req, res) => {
    try {
      const ip = getClientIp(req);
      const session = getAuthenticatedSession(req);
      if (!session) {
        return res.status(401).json({ error: 'Authentication required to add SSH keys.' });
      }
      if (session.user.mfaEnabled && !session.token.mfaVerified) {
        return res.status(403).json({ error: 'MFA verification required.' });
      }

      const { label, publicKey } = req.body || {};
      if (typeof publicKey !== 'string' || !publicKey.trim()) {
        return res.status(400).json({ error: 'OpenSSH public key string is required.' });
      }

      const parsed = parseOpenSshPublicKey(publicKey);
      const db = getDb();
      const duplicate = Object.values(db.sshKeys).find(
        (k) => k.ownerId === session.user.id && k.fingerprint === parsed.fingerprint
      );
      if (duplicate) {
        return res.status(409).json({
          error: `SSH key (${parsed.fingerprint}) is already registered on your account.`,
        });
      }

      const cleanLabel =
        (typeof label === 'string' ? label.trim().slice(0, 80) : '') ||
        parsed.comment ||
        `${parsed.algorithm} Key`;

      const record: SshKeyRecord = {
        id: `ssh_${crypto.randomBytes(6).toString('hex')}`,
        ownerId: session.user.id,
        ownerEmail: session.user.email,
        label: cleanLabel,
        algorithm: parsed.algorithm,
        fingerprint: parsed.fingerprint,
        publicKeyLine: parsed.publicKeyLine,
        spkiPem: parsed.spkiPem,
        createdAt: new Date().toISOString(),
        verificationCount: 0,
      };
      db.sshKeys[record.id] = record;

      appendAuditLog({
        userId: session.user.id,
        email: session.user.email,
        action: 'SSH_KEY_ADDED',
        detail: `Registered ${parsed.algorithm} SSH key "${cleanLabel}" (${parsed.fingerprint})`,
        ip,
      });
      await persistDb();

      return res.status(201).json({ sshKey: sanitizeSshKey(record) });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Invalid SSH public key.' });
    }
  });

  app.delete('/api/security/ssh/keys/:id', async (req, res) => {
    try {
      const ip = getClientIp(req);
      const session = getAuthenticatedSession(req);
      if (!session) {
        return res.status(401).json({ error: 'Authentication required.' });
      }

      const db = getDb();
      const record = db.sshKeys[req.params.id];
      if (!record) {
        return res.status(404).json({ error: 'SSH key not found.' });
      }
      if (record.ownerId !== session.user.id && session.user.role !== 'admin') {
        return res.status(403).json({ error: 'You do not have permission to delete this SSH key.' });
      }

      delete db.sshKeys[record.id];
      appendAuditLog({
        userId: session.user.id,
        email: session.user.email,
        action: 'SSH_KEY_REMOVED',
        detail: `Removed SSH key "${record.label}" (${record.fingerprint})`,
        ip,
      });
      await persistDb();

      return res.json({ deleted: true, id: record.id });
    } catch (err) {
      console.error('Delete SSH key error:', err);
      return res.status(500).json({ error: 'Failed to delete SSH key.' });
    }
  });

  // SSH Cryptographic Challenge Issuance (supports login flow OR authenticated key test)
  app.post('/api/security/ssh/challenge', (req, res) => {
    try {
      pruneSshChallenges();
      const ip = getClientIp(req);
      if (!checkRateLimit(`ssh_chal:${ip}`, 20, 5 * 60 * 1000)) {
        return res.status(429).json({ error: 'Too many SSH authentication challenges. Wait a moment.' });
      }

      const { emailOrFingerprint, keyId } = req.body || {};
      const db = getDb();
      let matchedKey: SshKeyRecord | undefined;

      if (typeof keyId === 'string' && keyId.trim()) {
        matchedKey = db.sshKeys[keyId.trim()];
      } else if (typeof emailOrFingerprint === 'string' && emailOrFingerprint.trim()) {
        const lookup = emailOrFingerprint.trim();
        if (lookup.startsWith('SHA256:')) {
          matchedKey = Object.values(db.sshKeys).find((k) => k.fingerprint === lookup);
        } else {
          const user = findUserByEmail(lookup);
          if (user) {
            matchedKey = Object.values(db.sshKeys).find((k) => k.ownerId === user.id);
          }
        }
      }

      if (!matchedKey) {
        return res.status(404).json({
          error: 'No registered SSH key found matching that email address or fingerprint.',
        });
      }

      const challengeId = `sshch_${crypto.randomBytes(12).toString('hex')}`;
      const nonceHex = crypto.randomBytes(32).toString('hex');
      const issuedAt = new Date().toISOString();
      const challengeText = `SafariQuest-SSH-Auth-v1|${challengeId}|${matchedKey.fingerprint}|${nonceHex}|${issuedAt}`;

      pendingSshChallenges.set(challengeId, {
        challengeId,
        challengeText,
        sshKeyId: matchedKey.id,
        userId: matchedKey.ownerId,
        fingerprint: matchedKey.fingerprint,
        algorithm: matchedKey.algorithm,
        spkiPem: matchedKey.spkiPem,
        expiresAt: Date.now() + SSH_CHALLENGE_TTL_MS,
      });

      return res.json({
        challengeId,
        challengeText,
        fingerprint: matchedKey.fingerprint,
        algorithm: matchedKey.algorithm,
        expiresAt: new Date(Date.now() + SSH_CHALLENGE_TTL_MS).toISOString(),
      });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to create SSH challenge.' });
    }
  });

  app.post('/api/security/ssh/verify', async (req, res) => {
    try {
      pruneSshChallenges();
      const ip = getClientIp(req);
      if (!checkRateLimit(`ssh_ver:${ip}`, 20, 5 * 60 * 1000)) {
        return res.status(429).json({ error: 'Too many SSH verification attempts.' });
      }

      const { challengeId, signatureBase64, testOnly } = req.body || {};
      if (typeof challengeId !== 'string' || typeof signatureBase64 !== 'string') {
        return res.status(400).json({ error: 'challengeId and signatureBase64 are required.' });
      }

      const challenge = pendingSshChallenges.get(challengeId);
      if (!challenge || challenge.expiresAt <= Date.now()) {
        pendingSshChallenges.delete(challengeId);
        return res.status(401).json({ error: 'SSH challenge expired or invalid.' });
      }

      // Consume challenge immediately to enforce single-use replay protection
      pendingSshChallenges.delete(challengeId);

      const isValid = verifySshChallengeSignature({
        algorithm: challenge.algorithm,
        spkiPem: challenge.spkiPem,
        challenge: challenge.challengeText,
        signatureBase64,
      });

      if (!isValid) {
        return res.status(401).json({ error: 'SSH cryptographic signature verification failed.' });
      }

      const db = getDb();
      const sshRecord = db.sshKeys[challenge.sshKeyId];
      const user = findUserById(challenge.userId);
      if (!sshRecord || !user) {
        return res.status(404).json({ error: 'Associated SSH key or account not found.' });
      }

      const now = new Date().toISOString();
      sshRecord.lastVerifiedAt = now;
      sshRecord.verificationCount += 1;

      if (testOnly) {
        appendAuditLog({
          userId: user.id,
          email: user.email,
          action: 'SSH_AUTH_VERIFIED',
          detail: `Verified SSH signature challenge for key "${sshRecord.label}" (${sshRecord.fingerprint})`,
          ip,
        });
        await persistDb();
        return res.json({
          verified: true,
          sshKey: sanitizeSshKey(sshRecord),
        });
      }

      user.lastLoginAt = now;
      if (user.mfaEnabled) {
        const mfaChallengeToken = signAuthToken(
          {
            sub: user.id,
            email: user.email,
            role: user.role,
            scope: 'mfa_challenge',
            mfaVerified: false,
          },
          CHALLENGE_TTL_SECONDS
        );
        appendAuditLog({
          userId: user.id,
          email: user.email,
          action: 'SSH_AUTH_CHALLENGE_STEP1',
          detail: `SSH key ${sshRecord.fingerprint} verified; awaiting account 2FA factor`,
          ip,
        });
        await persistDb();
        return res.json({
          verified: true,
          mfaRequired: true,
          challengeToken: mfaChallengeToken,
          mfaMethod: user.mfaMethod,
          maskedEmail: maskEmail(user.email),
        });
      }

      const sessionToken = issueFullSession(res, user, true);
      appendAuditLog({
        userId: user.id,
        email: user.email,
        action: 'SSH_LOGIN_SUCCESS',
        detail: `Authenticated via ${sshRecord.algorithm} SSH challenge (${sshRecord.fingerprint})`,
        ip,
      });
      await persistDb();

      const { sanitizeUser } = await import('./backendStore');
      return res.json({
        verified: true,
        mfaRequired: false,
        user: sanitizeUser(user),
        sessionToken,
        sshKey: sanitizeSshKey(sshRecord),
      });
    } catch (err: any) {
      console.error('SSH verify error:', err);
      return res.status(500).json({ error: 'SSH signature verification error.' });
    }
  });

  // =========================================================================
  // 4. HARDENED APP & PARTNER API GATEWAY (/api/v1/*) WITH 512-BIT API KEYS
  // =========================================================================

  app.get('/api/v1/security/status', requireApiKeyScope('packages:read'), (_req, res) => {
    return res.json(buildSecurityStatusPayload());
  });

  app.get('/api/v1/packages', requireApiKeyScope('packages:read'), (_req, res) => {
    const db = getDb();
    const map = new Map<string, any>();
    for (const pkg of [...TOUR_PACKAGES, ...SIDE_SCROLL_PACKAGES]) {
      const ov = db.packageUpdates[pkg.id];
      map.set(pkg.id, {
        ...pkg,
        title: ov?.title ?? pkg.title,
        pricePerPersonKES: ov?.pricePerPersonKES ?? pkg.pricePerPersonKES,
        fixedUsdPrice:
          ov?.fixedUsdPrice !== undefined ? ov.fixedUsdPrice : pkg.fixedUsdPrice,
        fixedEurPrice:
          ov?.fixedEurPrice !== undefined ? ov.fixedEurPrice : pkg.fixedEurPrice,
        durationDays: ov?.durationDays ?? pkg.durationDays,
        nightsCount: ov?.nightsCount ?? pkg.nightsCount,
        mealPlan: ov?.mealPlan !== undefined ? ov.mealPlan : pkg.mealPlan,
        badge: ov?.badge !== undefined ? ov.badge : pkg.badge,
        description: ov?.description ?? pkg.description,
      });
    }
    return res.json({
      count: map.size,
      packages: Array.from(map.values()),
    });
  });

  app.get('/api/v1/bookings', requireApiKeyScope('bookings:read'), (req: AuthenticatedApiKeyRequest, res) => {
    const apiKey = req.apiKeyRecord!;
    const db = getDb();
    const isStaff = apiKey.ownerRole === 'admin' || apiKey.ownerRole === 'agent';
    const items = Object.values(db.bookings)
      .filter((b) => isStaff || b.ownerId === apiKey.ownerId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    return res.json({
      count: items.length,
      bookings: items,
    });
  });

  app.post(
    '/api/v1/bookings',
    requireApiKeyScope('bookings:write'),
    async (req: AuthenticatedApiKeyRequest, res) => {
      try {
        const ip = getClientIp(req);
        const apiKey = req.apiKeyRecord!;
        const db = getDb();

        let payload: Record<string, unknown> = (req.body || {}) as Record<string, unknown>;
        let responseChannelId: string | null = null;

        // Supports end-to-end encrypted AES-256-GCM envelopes directly on /api/v1/bookings
        if (payload.channelId && payload.ciphertext && payload.iv) {
          const decrypted = decryptE2eeEnvelope(payload as unknown as EncryptedEnvelope);
          payload = decrypted.payload;
          responseChannelId = decrypted.channel.channelId;
          db.encryptedRequestsVerified = (db.encryptedRequestsVerified || 0) + 1;
        }

        const packageName =
          typeof payload.packageName === 'string' ? payload.packageName.trim() : '';
        const fullName = typeof payload.fullName === 'string' ? payload.fullName.trim() : '';
        const email =
          typeof payload.email === 'string' && payload.email.trim()
            ? payload.email.trim().toLowerCase()
            : apiKey.ownerEmail;
        const phone =
          typeof payload.phone === 'string' ? payload.phone.trim() : '0752632206';
        const travelDate =
          typeof payload.travelDate === 'string' && payload.travelDate.trim()
            ? payload.travelDate.trim()
            : new Date(Date.now() + 7 * 86400 * 1000).toISOString().slice(0, 10);
        const guestsCount = Math.max(1, Math.min(50, Math.round(Number(payload.guestsCount) || 1)));
        const totalAmountKES = Math.max(1000, Math.round(Number(payload.totalAmountKES) || 30000));
        const paymentType = payload.paymentType === 'full' ? 'full' : 'deposit';

        if (!packageName || !fullName) {
          return res.status(400).json({ error: 'packageName and fullName are required.' });
        }

        const now = new Date().toISOString();
        const bookingId = `SQ-${crypto.randomInt(100000, 999999)}`;
        const record: ServerBookingRecord = {
          id: bookingId,
          ownerId: apiKey.ownerId,
          fullName,
          email,
          phone,
          cityId: typeof payload.cityId === 'string' ? payload.cityId : 'nairobi',
          packageId: typeof payload.packageId === 'string' ? payload.packageId : 'custom-api',
          packageName,
          travelDate,
          guestsCount,
          totalAmountKES,
          depositAmountKES: Math.round(totalAmountKES * 0.3),
          paymentType,
          mpesaCode:
            typeof payload.mpesaCode === 'string' ? payload.mpesaCode.trim().toUpperCase() : undefined,
          status: payload.mpesaCode ? 'confirmed' : 'pending_verification',
          notes: typeof payload.notes === 'string' ? payload.notes.slice(0, 400) : undefined,
          revisionCount: 1,
          changeHistory: [
            {
              revision: 1,
              updatedAt: now,
              updatedBy: `API:${apiKey.keyPrefix}`,
              summary: responseChannelId
                ? 'Booking created over E2EE AES-256-GCM + 512-bit API key'
                : 'Booking created via authenticated 512-bit API key',
              fields: ['created'],
            },
          ],
          createdAt: now,
          updatedAt: now,
        };

        db.bookings[bookingId] = record;
        appendAuditLog({
          userId: apiKey.ownerId,
          email: apiKey.ownerEmail,
          action: 'API_V1_BOOKING_CREATED',
          detail: `Created ${bookingId} via API key "${apiKey.label}"${
            responseChannelId ? ' [AES-256-GCM E2EE]' : ''
          }`,
          ip,
        });
        await persistDb();

        if (responseChannelId) {
          return res.status(201).json({
            encryptedEnvelope: encryptE2eeEnvelope(responseChannelId, { booking: record }),
          });
        }

        return res.status(201).json({ booking: record });
      } catch (err: any) {
        return res.status(400).json({ error: err?.message || 'Encrypted or API booking failed.' });
      }
    }
  );

  app.get(
    '/api/v1/requirements',
    requireApiKeyScope('bookings:read'),
    (req: AuthenticatedApiKeyRequest, res) => {
      const apiKey = req.apiKeyRecord!;
      const isStaff = apiKey.ownerRole === 'admin' || apiKey.ownerRole === 'agent';
      const result = queryCustomerRequirements({
        ownerId: apiKey.ownerId,
        includeAllOwners: isStaff,
        destination: typeof req.query.destination === 'string' ? req.query.destination : undefined,
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
        limit: Math.min(100, Math.max(1, Number(req.query.limit) || 50)),
        offset: Math.max(0, Number(req.query.offset) || 0),
        includeInternalNotes: isStaff,
      });
      return res.json(result);
    }
  );

  app.post(
    '/api/v1/requirements',
    requireApiKeyScope('bookings:write'),
    async (req: AuthenticatedApiKeyRequest, res) => {
      try {
        const ip = getClientIp(req);
        const apiKey = req.apiKeyRecord!;

        let payload: Record<string, unknown> = (req.body || {}) as Record<string, unknown>;
        let responseChannelId: string | null = null;

        if (payload.channelId && payload.ciphertext && payload.iv) {
          const decrypted = decryptE2eeEnvelope(payload as unknown as EncryptedEnvelope);
          payload = decrypted.payload;
          responseChannelId = decrypted.channel.channelId;
          getDb().encryptedRequestsVerified = (getDb().encryptedRequestsVerified || 0) + 1;
        }

        const created = await runDbTransaction('requirements', (db) => {
          const record = buildValidatedRequirementRecord({
            body: payload,
            ownerId: apiKey.ownerId,
            fallbackEmail: apiKey.ownerEmail,
            actorLabel: `API:${apiKey.keyPrefix}`,
          });
          db.customerRequirements[record.id] = record;
          appendAuditLog({
            userId: apiKey.ownerId,
            email: apiKey.ownerEmail,
            action: 'API_V1_REQUIREMENT_CREATED',
            detail: `Created ${record.id} via API key "${apiKey.label}"${
              responseChannelId ? ' [AES-256-GCM E2EE]' : ''
            }`,
            ip,
          });
          return record;
        });

        const safeItem = sanitizeCustomerRequirement(
          created,
          apiKey.ownerRole === 'admin' || apiKey.ownerRole === 'agent'
        );

        if (responseChannelId) {
          return res.status(201).json({
            encryptedEnvelope: encryptE2eeEnvelope(responseChannelId, { requirement: safeItem }),
          });
        }
        return res.status(201).json({ requirement: safeItem });
      } catch (err: any) {
        return res.status(400).json({ error: err?.message || 'API requirement creation failed.' });
      }
    }
  );
}
