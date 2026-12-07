import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const HOST_KEY_FILE = path.join(DATA_DIR, '.ssh-host-ed25519.json');

const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function writeSshString(buf: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(buf.length, 0);
  return Buffer.concat([len, buf]);
}

function readSshField(blob: Buffer, offset: number): { data: Buffer; nextOffset: number } | null {
  if (offset + 4 > blob.length) return null;
  const len = blob.readUInt32BE(offset);
  const start = offset + 4;
  const end = start + len;
  if (len > 16384 || end > blob.length) return null;
  return {
    data: blob.subarray(start, end),
    nextOffset: end,
  };
}

function toBase64UrlNoPad(buf: Buffer): string {
  // Strip any OpenSSH MPInt leading 0x00 sign byte before encoding JWK n/e
  let start = 0;
  while (start < buf.length - 1 && buf[start] === 0x00) {
    start += 1;
  }
  return buf
    .subarray(start)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

export function computeSshFingerprint(wireBlob: Buffer): string {
  const digest = crypto.createHash('sha256').update(wireBlob).digest('base64').replace(/=+$/, '');
  return `SHA256:${digest}`;
}

export function ed25519SpkiToOpenSshLine(
  publicKeyPem: string,
  comment = 'safariquest@Kenya-Quest-Safari.com'
): { publicKeyLine: string; fingerprint: string; wireBlob: Buffer } {
  const keyObj = crypto.createPublicKey(publicKeyPem);
  const spkiDer = keyObj.export({ type: 'spki', format: 'der' });
  if (spkiDer.length !== 44 || !spkiDer.subarray(0, 12).equals(ED25519_SPKI_PREFIX)) {
    throw new Error('Unexpected Ed25519 SPKI key encoding.');
  }
  const rawPub = spkiDer.subarray(12);
  const wireBlob = Buffer.concat([
    writeSshString(Buffer.from('ssh-ed25519', 'ascii')),
    writeSshString(rawPub),
  ]);
  const fingerprint = computeSshFingerprint(wireBlob);
  const safeComment = comment.replace(/[\r\n]/g, '').trim().slice(0, 96);
  const publicKeyLine = `ssh-ed25519 ${wireBlob.toString('base64')}${safeComment ? ` ${safeComment}` : ''}`;
  return { publicKeyLine, fingerprint, wireBlob };
}

export interface ParsedSshPublicKey {
  algorithm: 'ssh-ed25519' | 'ssh-rsa';
  fingerprint: string;
  publicKeyLine: string;
  spkiPem: string;
  comment: string;
}

export function parseOpenSshPublicKey(rawInput: string): ParsedSshPublicKey {
  const trimmed = rawInput.trim();
  const parts = trimmed.split(/\s+/);
  if (parts.length < 2) {
    throw new Error('Invalid OpenSSH public key format. Expected "<algorithm> <base64> [comment]".');
  }

  const [alg, b64, ...commentParts] = parts;
  if (alg !== 'ssh-ed25519' && alg !== 'ssh-rsa') {
    throw new Error('Unsupported SSH key algorithm. Only ssh-ed25519 and ssh-rsa (>= 2048-bit) are supported.');
  }

  let wireBlob: Buffer;
  try {
    wireBlob = Buffer.from(b64, 'base64');
  } catch {
    throw new Error('Invalid Base64 key body in SSH public key.');
  }

  if (wireBlob.length < 32 || wireBlob.toString('base64').replace(/=+$/, '') !== b64.replace(/=+$/, '')) {
    throw new Error('Malformed SSH public key Base64 payload.');
  }

  const algField = readSshField(wireBlob, 0);
  if (!algField || algField.data.toString('ascii') !== alg) {
    throw new Error('SSH wire algorithm header mismatch.');
  }

  let keyObj: crypto.KeyObject;
  if (alg === 'ssh-ed25519') {
    const pubField = readSshField(wireBlob, algField.nextOffset);
    if (!pubField || pubField.data.length !== 32 || pubField.nextOffset !== wireBlob.length) {
      throw new Error('Invalid ssh-ed25519 key length (must be 32 bytes).');
    }
    const spkiDer = Buffer.concat([ED25519_SPKI_PREFIX, pubField.data]);
    keyObj = crypto.createPublicKey({ key: spkiDer, format: 'der', type: 'spki' });
  } else {
    const eField = readSshField(wireBlob, algField.nextOffset);
    if (!eField) throw new Error('Invalid ssh-rsa exponent.');
    const nField = readSshField(wireBlob, eField.nextOffset);
    if (!nField || nField.nextOffset !== wireBlob.length) {
      throw new Error('Invalid ssh-rsa modulus.');
    }
    // Check RSA modulus size >= 2048 bits (256 bytes ignoring sign byte)
    const cleanModulusBytes =
      nField.data[0] === 0x00 ? nField.data.length - 1 : nField.data.length;
    if (cleanModulusBytes < 256) {
      throw new Error('RSA SSH key strength too weak. Minimum 2048-bit RSA modulus is required.');
    }
    keyObj = crypto.createPublicKey({
      key: {
        kty: 'RSA',
        n: toBase64UrlNoPad(nField.data),
        e: toBase64UrlNoPad(eField.data),
      },
      format: 'jwk',
    });
  }

  const spkiPem = keyObj.export({ type: 'spki', format: 'pem' }).toString();
  const fingerprint = computeSshFingerprint(wireBlob);
  const comment = commentParts.join(' ').replace(/[\r\n]/g, '').slice(0, 96);
  const publicKeyLine = `${alg} ${wireBlob.toString('base64')}${comment ? ` ${comment}` : ''}`;

  return {
    algorithm: alg,
    fingerprint,
    publicKeyLine,
    spkiPem,
    comment,
  };
}

export function generateEd25519SshKeypair(comment: string): {
  algorithm: 'ssh-ed25519';
  publicKeyLine: string;
  privateKeyPem: string;
  spkiPem: string;
  fingerprint: string;
} {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  const { publicKeyLine, fingerprint } = ed25519SpkiToOpenSshLine(publicKey, comment);
  return {
    algorithm: 'ssh-ed25519',
    publicKeyLine,
    privateKeyPem: privateKey,
    spkiPem: publicKey,
    fingerprint,
  };
}

export function verifySshChallengeSignature(params: {
  algorithm: 'ssh-ed25519' | 'ssh-rsa';
  spkiPem: string;
  challenge: string;
  signatureBase64: string;
}): boolean {
  try {
    const sigBuf = Buffer.from(params.signatureBase64.trim(), 'base64');
    if (sigBuf.length < 32 || sigBuf.length > 1024) return false;

    const pubKey = crypto.createPublicKey(params.spkiPem);
    const data = Buffer.from(params.challenge, 'utf8');

    if (params.algorithm === 'ssh-ed25519') {
      return crypto.verify(null, data, pubKey, sigBuf);
    }

    return crypto.verify('sha256', data, pubKey, sigBuf);
  } catch {
    return false;
  }
}

export interface HostSshIdentity {
  algorithm: 'ssh-ed25519';
  publicKeyLine: string;
  spkiPem: string;
  privateKeyPem: string;
  fingerprint: string;
}

let cachedHostIdentity: HostSshIdentity | null = null;

export function getOrCreateServerHostSshIdentity(): HostSshIdentity {
  if (cachedHostIdentity) return cachedHostIdentity;

  ensureDataDir();
  if (fs.existsSync(HOST_KEY_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(HOST_KEY_FILE, 'utf8')) as HostSshIdentity;
      if (parsed.privateKeyPem && parsed.spkiPem && parsed.fingerprint && parsed.publicKeyLine) {
        cachedHostIdentity = parsed;
        return parsed;
      }
    } catch {
      // Regenerate below if file corrupted
    }
  }

  const kp = generateEd25519SshKeypair('host@Kenya-Quest-Safari.com');
  const identity: HostSshIdentity = {
    algorithm: 'ssh-ed25519',
    publicKeyLine: kp.publicKeyLine,
    spkiPem: kp.spkiPem,
    privateKeyPem: kp.privateKeyPem,
    fingerprint: kp.fingerprint,
  };
  fs.writeFileSync(HOST_KEY_FILE, JSON.stringify(identity, null, 2), { mode: 0o600 });
  cachedHostIdentity = identity;
  return identity;
}
