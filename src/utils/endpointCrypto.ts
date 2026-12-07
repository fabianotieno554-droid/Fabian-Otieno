export interface ClientEncryptedEnvelope {
  alg: string;
  channelId: string;
  iv: string;
  ciphertext: string;
  nonce: string;
  timestamp: number;
}

export interface EstablishedE2eeChannel {
  channelId: string;
  aesKey: CryptoKey;
  expiresAt: number;
  hostSshFingerprint: string;
  hostSshPublicKey: string;
  hostSignatureStatus: 'verified' | 'browser-fallback';
  algorithm: string;
}

export interface E2eeVerificationResult {
  channelId: string;
  algorithm: string;
  hostSshFingerprint: string;
  hostSignatureStatus: 'verified' | 'browser-fallback';
  outgoingEnvelope: ClientEncryptedEnvelope;
  incomingEnvelope: ClientEncryptedEnvelope;
  decryptedResponse: {
    verified: boolean;
    cipherSuite: string;
    masterKeyStrengthBits: number;
    channelId: string;
    channelRequestNumber: number;
    totalVerifiedEncryptedRequests: number;
    receivedMessage: string;
    serverTimestamp: string;
    sshHostFingerprint: string;
  };
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.trim();
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function randomHex(byteCount: number): string {
  const arr = new Uint8Array(byteCount);
  window.crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function establishE2eeChannel(): Promise<EstablishedE2eeChannel> {
  if (!window.crypto?.subtle) {
    throw new Error('WebCrypto API is unavailable in this browser context.');
  }

  const clientKeyPair = await window.crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  );

  const clientPubRaw = new Uint8Array(
    await window.crypto.subtle.exportKey('raw', clientKeyPair.publicKey)
  );
  const clientPublicKeyRawBase64 = bytesToBase64(clientPubRaw);

  const res = await fetch('/api/security/handshake', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientPublicKeyRawBase64 }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'E2EE handshake failed.');
  }

  // Verify the server's Ed25519 SSH host key signature over the ECDH handshake transcript
  let hostSignatureStatus: 'verified' | 'browser-fallback' = 'browser-fallback';
  const transcript = `${data.channelId}|${clientPublicKeyRawBase64}|${data.serverPublicKeyRawBase64}|${data.expiresAt}`;
  try {
    const spkiBytes = base64ToBytes(data.hostSigningKeySpkiBase64);
    const sigBytes = base64ToBytes(data.hostSignatureBase64);
    const hostPubKey = await window.crypto.subtle.importKey(
      'spki',
      toArrayBuffer(spkiBytes),
      { name: 'Ed25519' },
      false,
      ['verify']
    );
    const ok = await window.crypto.subtle.verify(
      { name: 'Ed25519' },
      hostPubKey,
      toArrayBuffer(sigBytes),
      toArrayBuffer(new TextEncoder().encode(transcript))
    );
    if (!ok) {
      throw new Error('Server SSH Host Key Ed25519 handshake signature failed verification!');
    }
    hostSignatureStatus = 'verified';
  } catch (err: any) {
    if (err?.message?.includes('failed verification')) {
      throw err;
    }
    // Older browsers without WebCrypto Ed25519 fall back cleanly
    hostSignatureStatus = 'browser-fallback';
  }

  // Import server ephemeral ECDH P-256 public point and derive 256-bit shared secret
  const serverPubBytes = base64ToBytes(data.serverPublicKeyRawBase64);
  const serverPubKey = await window.crypto.subtle.importKey(
    'raw',
    toArrayBuffer(serverPubBytes),
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );

  const sharedBits = await window.crypto.subtle.deriveBits(
    { name: 'ECDH', public: serverPubKey },
    clientKeyPair.privateKey,
    256
  );

  // Import raw shared secret into HKDF-SHA512 to derive the 256-bit AES-GCM session key
  const hkdfBaseKey = await window.crypto.subtle.importKey(
    'raw',
    sharedBits,
    { name: 'HKDF' },
    false,
    ['deriveKey']
  );

  const aesKey = await window.crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-512',
      salt: toArrayBuffer(new TextEncoder().encode(data.channelId)),
      info: toArrayBuffer(new TextEncoder().encode('SafariQuest-E2EE-AES256-GCM-v1')),
    },
    hkdfBaseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );

  return {
    channelId: data.channelId,
    aesKey,
    expiresAt: data.expiresAt,
    hostSshFingerprint: data.hostSshFingerprint,
    hostSshPublicKey: data.hostSshPublicKey,
    hostSignatureStatus,
    algorithm: data.algorithm,
  };
}

export async function encryptEnvelope(
  channel: EstablishedE2eeChannel,
  payload: unknown
): Promise<ClientEncryptedEnvelope> {
  const iv = new Uint8Array(12);
  window.crypto.getRandomValues(iv);
  const nonce = randomHex(16);
  const timestamp = Date.now();
  const aad = new TextEncoder().encode(`${channel.channelId}:${nonce}:${timestamp}`);
  const plaintext = new TextEncoder().encode(JSON.stringify(payload));

  const ciphertextBuf = await window.crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(iv),
      additionalData: toArrayBuffer(aad),
      tagLength: 128,
    },
    channel.aesKey,
    toArrayBuffer(plaintext)
  );

  return {
    alg: 'ECDH-P256+HKDF-SHA512+AES-256-GCM',
    channelId: channel.channelId,
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(ciphertextBuf)),
    nonce,
    timestamp,
  };
}

export async function decryptEnvelope<T = Record<string, unknown>>(
  channel: EstablishedE2eeChannel,
  envelope: ClientEncryptedEnvelope
): Promise<T> {
  const iv = base64ToBytes(envelope.iv);
  const combined = base64ToBytes(envelope.ciphertext);
  const aad = new TextEncoder().encode(
    `${envelope.channelId}:${envelope.nonce}:${envelope.timestamp}`
  );

  const plainBuf = await window.crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(iv),
      additionalData: toArrayBuffer(aad),
      tagLength: 128,
    },
    channel.aesKey,
    toArrayBuffer(combined)
  );

  const jsonText = new TextDecoder().decode(plainBuf);
  return JSON.parse(jsonText) as T;
}

export async function runEncryptedHandshakeAndVerify(
  message = 'SafariQuest E2EE Browser & Mobile Tunnel Verification'
): Promise<E2eeVerificationResult> {
  const channel = await establishE2eeChannel();
  const outgoingEnvelope = await encryptEnvelope(channel, {
    message,
    clientTimestamp: new Date().toISOString(),
  });

  const res = await fetch('/api/security/encrypted-echo', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(outgoingEnvelope),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Encrypted verification endpoint rejected envelope.');
  }

  const incomingEnvelope = data.encryptedEnvelope as ClientEncryptedEnvelope;
  const decryptedResponse = await decryptEnvelope<E2eeVerificationResult['decryptedResponse']>(
    channel,
    incomingEnvelope
  );

  return {
    channelId: channel.channelId,
    algorithm: channel.algorithm,
    hostSshFingerprint: channel.hostSshFingerprint,
    hostSignatureStatus: channel.hostSignatureStatus,
    outgoingEnvelope,
    incomingEnvelope,
    decryptedResponse,
  };
}

export async function signSshChallengeWithPrivateKeyPem(
  privateKeyPem: string,
  challengeText: string
): Promise<string> {
  if (!window.crypto?.subtle) {
    throw new Error('WebCrypto API is unavailable.');
  }

  const stripped = privateKeyPem
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '');

  if (!stripped) {
    throw new Error('Paste a valid PKCS#8 Ed25519 private key PEM block.');
  }

  const pkcs8Bytes = base64ToBytes(stripped);
  let privateKey: CryptoKey;
  try {
    privateKey = await window.crypto.subtle.importKey(
      'pkcs8',
      toArrayBuffer(pkcs8Bytes),
      { name: 'Ed25519' },
      false,
      ['sign']
    );
  } catch {
    throw new Error(
      'Unable to import Ed25519 PKCS#8 key in this browser. Ensure your key starts with -----BEGIN PRIVATE KEY-----.'
    );
  }

  const sigBuf = await window.crypto.subtle.sign(
    { name: 'Ed25519' },
    privateKey,
    toArrayBuffer(new TextEncoder().encode(challengeText))
  );

  return bytesToBase64(new Uint8Array(sigBuf));
}
