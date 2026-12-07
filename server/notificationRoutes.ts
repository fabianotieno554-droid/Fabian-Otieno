import type { Express, Request, Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type * as WebPushTypes from 'web-push';

const require = createRequire(import.meta.url);
const webpush = require('web-push') as typeof WebPushTypes;
import {
  appendAuditLog,
  AppNotificationRecord,
  findUserById,
  getDb,
  NotificationCategory,
  NotificationTopicPreferences,
  persistDb,
  PushSubscriptionRecord,
  TourPackageOverrideRecord,
} from './backendStore';
import { checkRateLimit, parseCookieValue, verifyAuthToken } from './security';

const SESSION_COOKIE_NAME = 'safariquest_session';
const DATA_DIR = path.resolve(process.cwd(), 'data');
const VAPID_FILE = path.join(DATA_DIR, '.vapid-keys.json');

interface VapidKeyPair {
  publicKey: string;
  privateKey: string;
  subject: string;
}

function getOrCreateVapidKeys(): VapidKeyPair {
  const subject =
    process.env.VAPID_SUBJECT && (process.env.VAPID_SUBJECT.startsWith('mailto:') || process.env.VAPID_SUBJECT.startsWith('https://'))
      ? process.env.VAPID_SUBJECT
      : 'mailto:reservations@Kenya-Quest-Safari.com';

  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    return {
      publicKey: process.env.VAPID_PUBLIC_KEY.trim(),
      privateKey: process.env.VAPID_PRIVATE_KEY.trim(),
      subject,
    };
  }

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  if (fs.existsSync(VAPID_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(VAPID_FILE, 'utf8')) as Partial<VapidKeyPair>;
      if (parsed.publicKey && parsed.privateKey) {
        return {
          publicKey: parsed.publicKey,
          privateKey: parsed.privateKey,
          subject: parsed.subject || subject,
        };
      }
    } catch {
      // Regenerate if corrupt
    }
  }

  const generated = webpush.generateVAPIDKeys();
  const payload: VapidKeyPair = {
    publicKey: generated.publicKey,
    privateKey: generated.privateKey,
    subject,
  };
  fs.writeFileSync(VAPID_FILE, JSON.stringify(payload, null, 2), { mode: 0o600 });
  return payload;
}

const vapidKeys = getOrCreateVapidKeys();
webpush.setVapidDetails(vapidKeys.subject, vapidKeys.publicKey, vapidKeys.privateKey);

// Active Server-Sent Events clients for real-time browser delivery
const sseClients = new Set<Response>();

function broadcastSseEvent(eventName: string, data: unknown): void {
  const payload = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of sseClients) {
    if (!client.writableEnded && !client.closed) {
      try {
        client.write(payload);
      } catch {
        sseClients.delete(client);
      }
    } else {
      sseClients.delete(client);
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

function extractAuthUser(req: Request) {
  const authHeader = req.headers.authorization;
  let rawToken: string | null = null;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    rawToken = authHeader.slice(7).trim();
  } else {
    rawToken = parseCookieValue(req.headers.cookie, SESSION_COOKIE_NAME);
  }
  if (!rawToken) return null;
  const payload = verifyAuthToken(rawToken);
  if (!payload || payload.scope !== 'session') return null;
  const user = findUserById(payload.sub);
  if (!user) return null;
  return { user, token: payload };
}

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.startsWith('127.') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host.startsWith('169.254.')
  ) {
    return true;
  }
  const match172 = /^172\.(\d+)\./.exec(host);
  if (match172) {
    const second = Number(match172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

function validatePushSubscriptionInput(rawSub: any): {
  endpoint: string;
  expirationTime: number | null;
  keys: { p256dh: string; auth: string };
} | null {
  if (!rawSub || typeof rawSub !== 'object') return null;
  if (typeof rawSub.endpoint !== 'string' || rawSub.endpoint.length > 2048) return null;

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawSub.endpoint);
  } catch {
    return null;
  }

  if (parsedUrl.protocol !== 'https:' || isPrivateOrLoopbackHost(parsedUrl.hostname)) {
    return null;
  }

  const keys = rawSub.keys;
  if (
    !keys ||
    typeof keys !== 'object' ||
    typeof keys.p256dh !== 'string' ||
    typeof keys.auth !== 'string' ||
    keys.p256dh.length < 16 ||
    keys.p256dh.length > 512 ||
    keys.auth.length < 8 ||
    keys.auth.length > 256
  ) {
    return null;
  }

  return {
    endpoint: parsedUrl.toString(),
    expirationTime: typeof rawSub.expirationTime === 'number' ? rawSub.expirationTime : null,
    keys: {
      p256dh: keys.p256dh,
      auth: keys.auth,
    },
  };
}

function subscriptionIdFromEndpoint(endpoint: string): string {
  return `sub_${crypto.createHash('sha256').update(endpoint).digest('hex').slice(0, 24)}`;
}

function normalizeTopics(input: any): NotificationTopicPreferences {
  return {
    priceDrops: input?.priceDrops !== false,
    packageStatus: input?.packageStatus !== false,
    specialOffers: input?.specialOffers !== false,
  };
}

function matchesSubscription(
  sub: PushSubscriptionRecord,
  notification: AppNotificationRecord
): boolean {
  if (notification.category === 'price_drop' && !sub.topics.priceDrops) return false;
  if (notification.category === 'package_status' && !sub.topics.packageStatus) return false;
  if (notification.category === 'special_offer' && !sub.topics.specialOffers) return false;
  return true;
}

async function sendWebPushToSubscriptions(
  notification: AppNotificationRecord,
  targetSubscriptionIds?: string[]
): Promise<{ delivered: number; failed: number; pruned: number }> {
  const db = getDb();
  const payload = JSON.stringify({
    id: notification.id,
    category: notification.category,
    title: notification.title,
    body: notification.body,
    packageId: notification.packageId,
    cityId: notification.cityId,
    badge: notification.badge,
    oldPriceLabel: notification.oldPriceLabel,
    newPriceLabel: notification.newPriceLabel,
    url: notification.url,
    createdAt: notification.createdAt,
  });

  const targets = Object.values(db.pushSubscriptions).filter((sub) => {
    if (targetSubscriptionIds && !targetSubscriptionIds.includes(sub.id)) {
      return false;
    }
    return matchesSubscription(sub, notification);
  });

  let delivered = 0;
  let failed = 0;
  let pruned = 0;

  await Promise.all(
    targets.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            expirationTime: sub.expirationTime ?? null,
            keys: sub.keys,
          },
          payload,
          { TTL: 60 * 60 * 12 }
        );
        delivered += 1;
      } catch (err: any) {
        const statusCode = err?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          delete db.pushSubscriptions[sub.id];
          pruned += 1;
        } else {
          failed += 1;
        }
      }
    })
  );

  if (pruned > 0) {
    await persistDb();
  }

  return { delivered, failed, pruned };
}

export async function dispatchNotificationEvent(input: {
  category: NotificationCategory;
  title: string;
  body: string;
  packageId?: string;
  cityId?: string;
  badge?: string;
  oldPriceLabel?: string;
  newPriceLabel?: string;
  url?: string;
  createdBy?: string;
  persist?: boolean;
}): Promise<{
  notification: AppNotificationRecord;
  pushStats: { delivered: number; failed: number; pruned: number };
}> {
  const notification: AppNotificationRecord = {
    id: `NTF-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
    category: input.category,
    title: input.title.trim().slice(0, 140),
    body: input.body.trim().slice(0, 320),
    packageId: input.packageId,
    cityId: input.cityId,
    badge: input.badge,
    oldPriceLabel: input.oldPriceLabel,
    newPriceLabel: input.newPriceLabel,
    url:
      input.url ||
      (input.packageId ? `/?book=${encodeURIComponent(input.packageId)}#packages` : '/#packages'),
    createdAt: new Date().toISOString(),
    createdBy: input.createdBy || 'SafariQuest Live Radar',
  };

  const db = getDb();
  if (input.persist !== false) {
    db.notifications.unshift(notification);
    if (db.notifications.length > 60) {
      db.notifications = db.notifications.slice(0, 60);
    }
    await persistDb();
  }

  // Broadcast immediately to all live connected tabs via Server-Sent Events
  broadcastSseEvent('notification', notification);

  // Deliver Web Push payloads to subscribed browsers (even when backgrounded)
  const pushStats = await sendWebPushToSubscriptions(notification);

  return { notification, pushStats };
}

export function broadcastPackageOverrideUpdate(
  packageId: string,
  overrides: Record<string, TourPackageOverrideRecord>
): void {
  broadcastSseEvent('package_update', {
    packageId,
    overrides,
    updatedAt: new Date().toISOString(),
  });
}

export function registerNotificationRoutes(app: Express): void {
  // 1. Return public VAPID key so browsers can register real PushManager subscriptions
  app.get('/api/notifications/vapid-public-key', (_req, res) => {
    return res.json({
      publicKey: vapidKeys.publicKey,
      subject: vapidKeys.subject,
    });
  });

  // 2. Real-time Server-Sent Events stream for instant price drops, package status, & offers
  app.get('/api/notifications/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    sseClients.add(res);
    res.write(
      `event: connected\ndata: ${JSON.stringify({
        connected: true,
        serverTime: new Date().toISOString(),
        activeListeners: sseClients.size,
      })}\n\n`
    );

    const heartbeat = setInterval(() => {
      if (!res.writableEnded && !res.closed) {
        res.write(`: heartbeat ${Date.now()}\n\n`);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeat);
      sseClients.delete(res);
    });
  });

  // 3. Notification feed history
  app.get('/api/notifications/history', (_req, res) => {
    const db = getDb();
    return res.json({
      notifications: db.notifications.slice(0, 40),
      subscriberCount: Object.keys(db.pushSubscriptions).length,
    });
  });

  // 4. Register or update a browser Web Push subscription
  app.post('/api/notifications/subscribe', async (req, res) => {
    try {
      const ip = getClientIp(req);
      if (!checkRateLimit(`push-sub:${ip}`, 30, 5 * 60 * 1000)) {
        return res.status(429).json({ error: 'Too many subscription requests. Please wait.' });
      }

      const { subscription, topics, watchedPackageIds } = req.body || {};
      const validSub = validatePushSubscriptionInput(subscription);
      if (!validSub) {
        return res.status(400).json({ error: 'Invalid Web Push subscription payload or insecure endpoint.' });
      }

      const session = extractAuthUser(req);
      const id = subscriptionIdFromEndpoint(validSub.endpoint);
      const db = getDb();
      const now = new Date().toISOString();
      const existing = db.pushSubscriptions[id];

      const cleanWatched = Array.isArray(watchedPackageIds)
        ? watchedPackageIds
            .filter((x: unknown): x is string => typeof x === 'string' && /^[a-zA-Z0-9_-]{2,64}$/.test(x))
            .slice(0, 40)
        : existing?.watchedPackageIds || [];

      db.pushSubscriptions[id] = {
        id,
        endpoint: validSub.endpoint,
        expirationTime: validSub.expirationTime,
        keys: validSub.keys,
        userId: session?.user.id || existing?.userId,
        topics: normalizeTopics(topics || existing?.topics),
        watchedPackageIds: cleanWatched,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };

      await persistDb();
      return res.json({
        subscribed: true,
        subscriptionId: id,
        topics: db.pushSubscriptions[id].topics,
        watchedPackageIds: db.pushSubscriptions[id].watchedPackageIds,
      });
    } catch (err) {
      console.error('Push subscribe error:', err);
      return res.status(500).json({ error: 'Failed to save push notification subscription.' });
    }
  });

  // 5. Update topic preferences or watched packages for an existing subscription
  app.patch('/api/notifications/preferences', async (req, res) => {
    try {
      const { endpoint, topics, watchedPackageIds } = req.body || {};
      if (typeof endpoint !== 'string' || !endpoint) {
        return res.status(400).json({ error: 'Subscription endpoint is required.' });
      }
      const id = subscriptionIdFromEndpoint(endpoint);
      const db = getDb();
      const sub = db.pushSubscriptions[id];
      if (!sub) {
        return res.status(404).json({ error: 'Push subscription not found.' });
      }

      if (topics) {
        sub.topics = normalizeTopics(topics);
      }
      if (Array.isArray(watchedPackageIds)) {
        sub.watchedPackageIds = watchedPackageIds
          .filter((x: unknown): x is string => typeof x === 'string' && /^[a-zA-Z0-9_-]{2,64}$/.test(x))
          .slice(0, 40);
      }
      sub.updatedAt = new Date().toISOString();
      await persistDb();

      return res.json({
        updated: true,
        topics: sub.topics,
        watchedPackageIds: sub.watchedPackageIds,
      });
    } catch (err) {
      console.error('Push preferences error:', err);
      return res.status(500).json({ error: 'Failed to update notification preferences.' });
    }
  });

  // 6. Unsubscribe a browser push endpoint
  app.delete('/api/notifications/subscribe', async (req, res) => {
    try {
      const { endpoint } = req.body || {};
      if (typeof endpoint !== 'string' || !endpoint) {
        return res.status(400).json({ error: 'Subscription endpoint is required.' });
      }
      const id = subscriptionIdFromEndpoint(endpoint);
      const db = getDb();
      if (db.pushSubscriptions[id]) {
        delete db.pushSubscriptions[id];
        await persistDb();
      }
      return res.json({ unsubscribed: true });
    } catch (err) {
      console.error('Push unsubscribe error:', err);
      return res.status(500).json({ error: 'Failed to remove push subscription.' });
    }
  });

  // 7. Send a real test push notification to verify delivery on this browser
  app.post('/api/notifications/test', async (req, res) => {
    try {
      const ip = getClientIp(req);
      if (!checkRateLimit(`push-test:${ip}`, 10, 5 * 60 * 1000)) {
        return res.status(429).json({ error: 'Please wait a moment before sending another test alert.' });
      }

      const { endpoint } = req.body || {};
      const testNotification: AppNotificationRecord = {
        id: `NTF-TEST-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
        category: 'special_offer',
        title: 'SafariQuest Push Alerts Verified',
        body: 'Live notifications active: receive real-time tour price drops, package status changes, and special offers.',
        packageId: 'pkg-mara-safari',
        cityId: 'mara',
        badge: 'Verified',
        url: '/#packages',
        createdAt: new Date().toISOString(),
        createdBy: 'SafariQuest Push System',
      };

      let pushResult = { delivered: 0, failed: 0, pruned: 0 };
      if (typeof endpoint === 'string' && endpoint.length > 0) {
        const subId = subscriptionIdFromEndpoint(endpoint);
        const db = getDb();
        if (db.pushSubscriptions[subId]) {
          pushResult = await sendWebPushToSubscriptions(testNotification, [subId]);
        }
      }

      return res.json({
        sent: true,
        notification: testNotification,
        pushStats: pushResult,
      });
    } catch (err) {
      console.error('Push test error:', err);
      return res.status(500).json({ error: 'Failed to dispatch test push notification.' });
    }
  });

  // 8. Admin / Agent broadcast of Price Drops, Special Offers & Tour Package Status Updates
  app.post('/api/notifications/broadcast', async (req, res) => {
    try {
      const ip = getClientIp(req);
      const session = extractAuthUser(req);
      if (!session) {
        return res.status(401).json({ error: 'Sign in required to broadcast tour alerts.' });
      }
      if (session.user.role !== 'admin' && session.user.role !== 'agent') {
        return res.status(403).json({ error: 'Admin or Agent authorization required to send push broadcasts.' });
      }
      if (session.user.mfaEnabled && !session.token.mfaVerified) {
        return res.status(403).json({ error: 'Complete MFA verification before broadcasting notifications.' });
      }

      const { category, title, body, packageId, cityId, badge, oldPriceLabel, newPriceLabel } =
        req.body || {};

      const validCategory: NotificationCategory =
        category === 'price_drop' || category === 'package_status' || category === 'special_offer'
          ? category
          : 'special_offer';

      if (typeof title !== 'string' || title.trim().length < 3) {
        return res.status(400).json({ error: 'Notification title must be at least 3 characters.' });
      }
      if (typeof body !== 'string' || body.trim().length < 6) {
        return res.status(400).json({ error: 'Notification message must be at least 6 characters.' });
      }

      const cleanPackageId =
        typeof packageId === 'string' && /^[a-zA-Z0-9_-]{2,64}$/.test(packageId)
          ? packageId
          : undefined;
      const cleanCityId =
        typeof cityId === 'string' && /^[a-zA-Z0-9_-]{2,64}$/.test(cityId) ? cityId : undefined;

      const result = await dispatchNotificationEvent({
        category: validCategory,
        title: title.trim(),
        body: body.trim(),
        packageId: cleanPackageId,
        cityId: cleanCityId,
        badge: typeof badge === 'string' && badge.trim() ? badge.trim().slice(0, 40) : undefined,
        oldPriceLabel:
          typeof oldPriceLabel === 'string' && oldPriceLabel.trim()
            ? oldPriceLabel.trim().slice(0, 32)
            : undefined,
        newPriceLabel:
          typeof newPriceLabel === 'string' && newPriceLabel.trim()
            ? newPriceLabel.trim().slice(0, 32)
            : undefined,
        createdBy: session.user.fullName,
      });

      appendAuditLog({
        userId: session.user.id,
        email: session.user.email,
        action: 'PUSH_BROADCAST_SENT',
        detail: `[${validCategory}] ${result.notification.title} (push: ${result.pushStats.delivered} sent)`,
        ip,
      });
      await persistDb();

      return res.status(201).json(result);
    } catch (err) {
      console.error('Broadcast notification error:', err);
      return res.status(500).json({ error: 'Failed to broadcast push notification.' });
    }
  });
}
