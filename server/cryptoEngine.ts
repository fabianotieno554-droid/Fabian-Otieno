import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getOrCreateServerHostSshIdentity } from './sshEngine';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const MASTER_KEY_FILE = path.join(DATA_DIR, '.master-vault-key');

const E2EE_CHANNEL_TTL_MS = 15 * 60 * 1000; // 15 minutes ephemeral forward secrecy
const MAX_E2EE_CHANNELS = 500;
const REPLAY_WINDOW_MS = 5 * 60 * 1000; // 5-minute replay window

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

/**
 * Loads or generates a cryptographically random 64-byte (512-bit) Master Vault Key.
 * Never exposed to the client; used with HKDF-SHA512 for domain-separated subkeys.
 */
function getOrCreateMasterKey64(): Buffer {
  const envRaw = process.env.SAFARIQUEST_MASTER_KEY_64?.trim();
  if (envRaw && /^[0-9a-fA-F]{128}$/.test(envRaw)) {
    return Buffer.from(envRaw, 'hex');
  }
  if (envRaw && envRaw.length >= 64) {
    return crypto.createHash('sha512').update(envRaw).digest(); // 64 bytes = 512 bits
  }

  ensureDataDir();
  if (fs.existsSync(MASTER_KEY_FILE)) {
    try {
      const hex = fs.readFileSync(MASTER_KEY_FILE, 'utf8').trim();
      if (/^[0-9a-fA-F]{128}$/.test(hex)) {
        return Buffer.from(hex, 'hex');
      }
    } catch {
      // Regenerate below if unreadable
    }
  }

  const generated = crypto.randomBytes(64); // 64 bytes = 512 bits
  fs.writeFileSync(MASTER_KEY_FILE, generated.toString('hex'), { mode: 0o600 });
  return generated;
}

const MASTER_KEY_64 = getOrCreateMasterKey64();

function deriveSubKey(info: string, byteLength: number): Buffer {
  return Buffer.from(
    crypto.hkdfSync(
      'sha512',
      MASTER_KEY_64,
      Buffer.from('SafariQuest-Salt-v1', 'utf8'),
      Buffer.from(info, 'utf8'),
      byteLength
    )
  );
}

const VAULT_STORAGE_AES256_KEY = deriveSubKey('aes256-vault-storage-v1', 32);
const API_KEY_PEPPER_512 = deriveSubKey('hmac512-apikey-pepper-v1', 64);

/**
 * Encrypts sensitive data at rest using AES-256-GCM backed by the 64-byte master vault key.
 */
export function encryptVaultSecret(plaintext: string, aadContext = 'vault'): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', VAULT_STORAGE_AES256_KEY, iv);
  cipher.setAAD(Buffer.from(aadContext, 'utf8'));
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${encrypted.toString('base64url')}.${tag.toString('base64url')}`;
}

export function decryptVaultSecret(packed: string, aadContext = 'vault'): string {
  const parts = packed.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed encrypted vault payload.');
  }
  const [ivB64, ctB64, tagB64] = parts;
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    VAULT_STORAGE_AES256_KEY,
    Buffer.from(ivB64, 'base64url')
  );
  decipher.setAAD(Buffer.from(aadContext, 'utf8'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
  const plain = Buffer.concat([
    decipher.update(Buffer.from(ctB64, 'base64url')),
    decipher.final(),
  ]);
  return plain.toString('utf8');
}

/**
 * Generates a high-entropy 64-byte (512-bit, >=64 chars) API Key + salted HMAC-SHA512 hash.
 */
export function generateHighEntropyApiKey(): {
  id: string;
  plaintextKey: string;
  keyPrefix: string;
  keySalt: string;
  keyHash: string;
  bitStrength: number;
} {
  const id = `key_${crypto.randomBytes(6).toString('hex')}`;
  const random64Bytes = crypto.randomBytes(64); // 512 bits
  const secretToken = random64Bytes.toString('base64url'); // 86 chars of cryptographic entropy
  const keyPrefix = `sqk_live_${id.slice(4, 12)}`;
  const plaintextKey = `${keyPrefix}_${secretToken}`;
  const keySalt = crypto.randomBytes(32).toString('hex');
  const keyHash = hashApiKeySecret(plaintextKey, keySalt);

  return {
    id,
    plaintextKey,
    keyPrefix: `${keyPrefix}_${secretToken.slice(0, 6)}...${secretToken.slice(-4)}`,
    keySalt,
    keyHash,
    bitStrength: 512,
  };
}

export function hashApiKeySecret(plaintextKey: string, keySalt: string): string {
  return crypto
    .createHmac('sha512', API_KEY_PEPPER_512)
    .update(`${keySalt}:${plaintextKey.trim()}`)
    .digest('hex');
}

export function verifyApiKeySecret(plaintextKey: string, keySalt: string, expectedHash: string): boolean {
  const candidate = Buffer.from(hashApiKeySecret(plaintextKey, keySalt), 'hex');
  const expected = Buffer.from(expectedHash, 'hex');
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

export function computeHmacSha512Signature(params: {
  secret: string;
  method: string;
  path: string;
  timestamp: string;
  nonce: string;
  bodyText: string;
}): string {
  const bodyDigest = crypto.createHash('sha256').update(params.bodyText || '').digest('hex');
  const canonical = [
    params.method.toUpperCase(),
    params.path,
    params.timestamp,
    params.nonce,
    bodyDigest,
  ].join('\n');
  return crypto.createHmac('sha512', params.secret).update(canonical).digest('hex');
}

/**
 * Anti-replay nonce store (prevents captured encrypted envelopes or signed requests from being replayed).
 */
const seenNonces = new Map<string, number>();

export function assertFreshNonceAndTimestamp(nonce: string, timestamp: number | string): boolean {
  const tsMs = typeof timestamp === 'number' ? timestamp : Number(timestamp);
  if (!Number.isFinite(tsMs)) return false;
  const now = Date.now();
  if (Math.abs(now - tsMs) > REPLAY_WINDOW_MS) {
    return false;
  }
  if (!nonce || typeof nonce !== 'string' || nonce.length < 16 || nonce.length > 128) {
    return false;
  }

  // Cleanup expired nonces opportunistically
  if (seenNonces.size > 2000) {
    for (const [k, exp] of seenNonces.entries()) {
      if (exp < now) seenNonces.delete(k);
    }
  }

  if (seenNonces.has(nonce)) {
    return false;
  }
  seenNonces.set(nonce, now + REPLAY_WINDOW_MS);
  return true;
}

/**
 * Ephemeral ECDH P-256 + HKDF-SHA512 + AES-256-GCM Endpoint Encryption Channels
 * Handshake parameters are cryptographically signed with the server's Ed25519 SSH host key.
 */
interface E2eeChannelRecord {
  channelId: string;
  aes256Key: Buffer;
  hmac512Key: Buffer;
  expiresAt: number;
  createdAt: string;
  requestCount: number;
}

const e2eeChannels = new Map<string, E2eeChannelRecord>();

function pruneExpiredE2eeChannels(): void {
  const now = Date.now();
  for (const [id, ch] of e2eeChannels.entries()) {
    if (ch.expiresAt <= now) {
      e2eeChannels.delete(id);
    }
  }
  while (e2eeChannels.size >= MAX_E2EE_CHANNELS) {
    const oldestKey = e2eeChannels.keys().next().value;
    if (!oldestKey) break;
    e2eeChannels.delete(oldestKey);
  }
}

export function createE2eeHandshake(clientPublicKeyRawBase64: string): {
  channelId: string;
  serverPublicKeyRawBase64: string;
  algorithm: string;
  expiresAt: number;
  expiresAtIso: string;
  hostSignatureBase64: string;
  hostSigningKeySpkiBase64: string;
  hostSshFingerprint: string;
  hostSshPublicKey: string;
} {
  pruneExpiredE2eeChannels();

  const clientPubBuf = Buffer.from(clientPublicKeyRawBase64.trim(), 'base64');
  // Uncompressed P-256 point is 65 bytes (0x04 + 32-byte X + 32-byte Y)
  if (clientPubBuf.length !== 65 || clientPubBuf[0] !== 0x04) {
    throw new Error('Client ephemeral ECDH public key must be a 65-byte uncompressed P-256 point.');
  }

  const serverEcdh = crypto.createECDH('prime256v1');
  serverEcdh.generateKeys();
  const serverPubBuf = serverEcdh.getPublicKey();
  const sharedSecret = serverEcdh.computeSecret(clientPubBuf);

  const channelId = `ch_${crypto.randomBytes(16).toString('hex')}`;
  const expiresAt = Date.now() + E2EE_CHANNEL_TTL_MS;
  const expiresAtIso = new Date(expiresAt).toISOString();

  // HKDF-SHA512 derives 64 bytes: first 32 bytes AES-256-GCM key, next 32 bytes channel integrity key
  const derived64 = Buffer.from(
    crypto.hkdfSync(
      'sha512',
      sharedSecret,
      Buffer.from(channelId, 'utf8'),
      Buffer.from('SafariQuest-E2EE-AES256-GCM-v1', 'utf8'),
      64
    )
  );

  e2eeChannels.set(channelId, {
    channelId,
    aes256Key: derived64.subarray(0, 32),
    hmac512Key: derived64.subarray(32, 64),
    expiresAt,
    createdAt: new Date().toISOString(),
    requestCount: 0,
  });

  // Zero-out raw shared secret buffer
  sharedSecret.fill(0);

  const serverPubB64 = serverPubBuf.toString('base64');
  const hostId = getOrCreateServerHostSshIdentity();
  const transcript = `${channelId}|${clientPublicKeyRawBase64.trim()}|${serverPubB64}|${expiresAt}`;
  const hostPriv = crypto.createPrivateKey(hostId.privateKeyPem);
  const hostSig = crypto.sign(null, Buffer.from(transcript, 'utf8'), hostPriv);

  const spkiDer = crypto
    .createPublicKey(hostId.spkiPem)
    .export({ type: 'spki', format: 'der' });

  return {
    channelId,
    serverPublicKeyRawBase64: serverPubB64,
    algorithm: 'ECDH-P256+HKDF-SHA512+AES-256-GCM',
    expiresAt,
    expiresAtIso,
    hostSignatureBase64: hostSig.toString('base64'),
    hostSigningKeySpkiBase64: spkiDer.toString('base64'),
    hostSshFingerprint: hostId.fingerprint,
    hostSshPublicKey: hostId.publicKeyLine,
  };
}

export interface EncryptedEnvelope {
  alg: string;
  channelId: string;
  iv: string; // Base64 12-byte GCM nonce
  ciphertext: string; // Base64 ciphertext + 16-byte GCM auth tag (WebCrypto layout)
  nonce: string;
  timestamp: number;
}

export function decryptE2eeEnvelope(envelope: EncryptedEnvelope): {
  payload: Record<string, unknown>;
  channel: E2eeChannelRecord;
} {
  pruneExpiredE2eeChannels();

  if (!envelope || typeof envelope !== 'object') {
    throw new Error('Encrypted envelope is missing.');
  }
  const channel = e2eeChannels.get(envelope.channelId);
  if (!channel || channel.expiresAt <= Date.now()) {
    throw new Error('Encrypted channel expired or unknown. Establish a fresh E2EE handshake.');
  }
  if (!assertFreshNonceAndTimestamp(envelope.nonce, envelope.timestamp)) {
    throw new Error('Envelope timestamp expired or replay nonce detected.');
  }

  const iv = Buffer.from(envelope.iv, 'base64');
  const combined = Buffer.from(envelope.ciphertext, 'base64');
  if (iv.length !== 12 || combined.length < 17) {
    throw new Error('Malformed AES-256-GCM ciphertext or IV.');
  }

  // WebCrypto AES-GCM appends the 16-byte auth tag at the end of ciphertext
  const ciphertext = combined.subarray(0, combined.length - 16);
  const tag = combined.subarray(combined.length - 16);

  const decipher = crypto.createDecipheriv('aes-256-gcm', channel.aes256Key, iv);
  decipher.setAAD(Buffer.from(`${envelope.channelId}:${envelope.nonce}:${envelope.timestamp}`, 'utf8'));
  decipher.setAuthTag(tag);

  const plainUtf8 = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  const payload = JSON.parse(plainUtf8) as Record<string, unknown>;
  channel.requestCount += 1;

  return { payload, channel };
}

export function encryptE2eeEnvelope(
  channelId: string,
  data: unknown
): EncryptedEnvelope {
  const channel = e2eeChannels.get(channelId);
  if (!channel || channel.expiresAt <= Date.now()) {
    throw new Error('Encrypted channel expired.');
  }

  const iv = crypto.randomBytes(12);
  const nonce = crypto.randomBytes(16).toString('hex');
  const timestamp = Date.now();
  const cipher = crypto.createCipheriv('aes-256-gcm', channel.aes256Key, iv);
  cipher.setAAD(Buffer.from(`${channelId}:${nonce}:${timestamp}`, 'utf8'));

  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(data), 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  const combined = Buffer.concat([encrypted, tag]);

  return {
    alg: 'ECDH-P256+HKDF-SHA512+AES-256-GCM',
    channelId,
    iv: iv.toString('base64'),
    ciphertext: combined.toString('base64'),
    nonce,
    timestamp,
  };
}

export function getActiveE2eeChannelCount(): number {
  pruneExpiredE2eeChannels();
  return e2eeChannels.size;
}
