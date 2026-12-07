import type { Express, Request, Response } from 'express';
import type { GoogleGenAI } from '@google/genai';
import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TTS_MODEL = 'gemini-3.8-flash-lite-tts';
const CACHE_DIR = path.resolve(__dirname, 'tts-cache');
const MAX_SCRIPT_CHARS = 3200;

export type AllowedFemaleVoice = 'Kore' | 'Zephyr';

const ALLOWED_FEMALE_VOICES: ReadonlySet<AllowedFemaleVoice> = new Set(['Kore', 'Zephyr']);

// In-memory LRU-style cache (capped at 48 WAV clips to bound memory)
const MAX_MEMORY_CACHE_ITEMS = 48;
const memoryCache = new Map<string, Buffer>();

function setMemoryCache(key: string, buf: Buffer) {
  if (memoryCache.has(key)) {
    memoryCache.delete(key);
  } else if (memoryCache.size >= MAX_MEMORY_CACHE_ITEMS) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey) {
      memoryCache.delete(oldestKey);
    }
  }
  memoryCache.set(key, buf);
}

/**
 * Wraps headerless 24kHz 16-bit mono L16 PCM in a 44-byte RIFF/WAVE header.
 * Only used if the model unexpectedly omits the RIFF header.
 */
function ensureWavBuffer(rawBuffer: Buffer, mimeType?: string): Buffer {
  const hasRiffHeader =
    rawBuffer.length >= 12 &&
    rawBuffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    rawBuffer.subarray(8, 12).toString('ascii') === 'WAVE';

  if (hasRiffHeader || mimeType?.toLowerCase().includes('wav')) {
    return rawBuffer;
  }

  const sampleRate = 24000;
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = rawBuffer.length;

  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + dataSize, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16); // PCM subchunk size
  header.writeUInt16LE(1, 20); // AudioFormat = PCM
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(dataSize, 40);

  return Buffer.concat([header, rawBuffer]);
}

function buildCacheKey(trackId: string, voiceName: AllowedFemaleVoice, style: string, text: string): string {
  const safeId = (trackId || 'track').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'track';
  const hash = crypto
    .createHash('sha256')
    .update(`${TTS_MODEL}::${voiceName}::${style}::${text}`)
    .digest('hex')
    .slice(0, 24);
  return `${safeId}-${voiceName.toLowerCase()}-${hash}`;
}

async function readDiskCache(cacheKey: string): Promise<Buffer | null> {
  try {
    const filePath = path.join(CACHE_DIR, `${cacheKey}.wav`);
    return await fs.readFile(filePath);
  } catch {
    return null;
  }
}

async function writeDiskCache(cacheKey: string, wavBuffer: Buffer): Promise<void> {
  try {
    await fs.mkdir(CACHE_DIR, { recursive: true });
    const filePath = path.join(CACHE_DIR, `${cacheKey}.wav`);
    await fs.writeFile(filePath, wavBuffer);
  } catch (err: any) {
    console.warn('TTS disk cache write warning:', err?.message || err);
  }
}

export function registerTtsRoutes(app: Express, getAiClient: () => GoogleGenAI | null) {
  app.get('/api/tts/status', (_req: Request, res: Response) => {
    const client = getAiClient();
    return res.json({
      available: Boolean(client),
      model: TTS_MODEL,
      defaultVoice: 'Kore',
      voices: [
        { id: 'Kore', label: 'Amani (Warm Safari Hostess)' },
        { id: 'Zephyr', label: 'Zuri (Bright Travel Concierge)' },
      ],
    });
  });

  app.post('/api/tts/narrate', async (req: Request, res: Response) => {
    try {
      const { trackId, text, voiceName, style } = (req.body || {}) as {
        trackId?: string;
        text?: string;
        voiceName?: string;
        style?: string;
      };

      if (typeof text !== 'string' || !text.trim()) {
        return res.status(400).json({ error: 'Narration text is required.' });
      }

      const cleanText = text.trim().slice(0, MAX_SCRIPT_CHARS);
      const selectedVoice: AllowedFemaleVoice =
        typeof voiceName === 'string' && ALLOWED_FEMALE_VOICES.has(voiceName as AllowedFemaleVoice)
          ? (voiceName as AllowedFemaleVoice)
          : 'Kore';

      const cleanStyle =
        typeof style === 'string' && style.trim().length > 0
          ? style.trim().slice(0, 240)
          : 'Warm, gracious, articulate Kenyan luxury travel hostess speaking in an inviting, clear, melodious female voice with welcoming hospitality cadence.';

      const cacheKey = buildCacheKey(trackId || 'narration', selectedVoice, cleanStyle, cleanText);

      // 1. Check in-memory cache
      const memHit = memoryCache.get(cacheKey);
      if (memHit) {
        res.setHeader('Content-Type', 'audio/wav');
        res.setHeader('X-TTS-Cache', 'memory');
        res.setHeader('X-TTS-Voice', selectedVoice);
        res.setHeader('Cache-Control', 'public, max-age=86400');
        return res.send(memHit);
      }

      // 2. Check disk cache
      const diskHit = await readDiskCache(cacheKey);
      if (diskHit) {
        setMemoryCache(cacheKey, diskHit);
        res.setHeader('Content-Type', 'audio/wav');
        res.setHeader('X-TTS-Cache', 'disk');
        res.setHeader('X-TTS-Voice', selectedVoice);
        res.setHeader('Cache-Control', 'public, max-age=86400');
        return res.send(diskHit);
      }

      // 3. Require real Gemini API client (no synthetic audio masking per integration policy)
      const client = getAiClient();
      if (!client) {
        return res.status(503).json({
          error:
            'Voice narration service requires a configured GEMINI_API_KEY on the server.',
          code: 'TTS_API_KEY_MISSING',
        });
      }

      const response = await client.models.generateContent({
        model: TTS_MODEL,
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: cleanText,
                speechMetadata: {
                  style: cleanStyle,
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: selectedVoice,
              },
            },
          },
        },
      });

      const parts = response.candidates?.[0]?.content?.parts || [];
      const audioPart = parts.find((p: any) => Boolean(p?.inlineData?.data));
      const base64Audio = audioPart?.inlineData?.data;
      const mimeType = audioPart?.inlineData?.mimeType;

      if (!base64Audio) {
        return res.status(502).json({
          error: 'Gemini voice synthesis did not return audio data. Please try again.',
          code: 'TTS_EMPTY_AUDIO',
        });
      }

      const rawBuffer = Buffer.from(base64Audio, 'base64');
      const wavBuffer = ensureWavBuffer(rawBuffer, mimeType);

      setMemoryCache(cacheKey, wavBuffer);
      void writeDiskCache(cacheKey, wavBuffer);

      if (req.query.format === 'json') {
        return res.json({
          mimeType: 'audio/wav',
          voiceName: selectedVoice,
          model: TTS_MODEL,
          audioBase64: wavBuffer.toString('base64'),
        });
      }

      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('X-TTS-Cache', 'miss');
      res.setHeader('X-TTS-Voice', selectedVoice);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.send(wavBuffer);
    } catch (err: any) {
      console.error('Gemini TTS generation error:', err?.message || err);
      const status = typeof err?.status === 'number' && err.status >= 400 ? err.status : 502;
      return res.status(status).json({
        error: err?.message || 'Failed to generate female voice narration.',
        code: 'TTS_GENERATION_FAILED',
      });
    }
  });
}
