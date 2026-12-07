import type { Express, Request } from 'express';
import crypto from 'node:crypto';
import {
  appendAuditLog,
  BackendUserRecord,
  createVerifiedDbSnapshot,
  CustomerRequirementRecord,
  findUserById,
  getDatabaseHealthReport,
  getIdempotencyMatch,
  persistDb,
  queryCustomerRequirements,
  runDbTransaction,
  sanitizeCustomerRequirement,
  saveIdempotencyMatch,
} from './backendStore';
import { AuthTokenPayload, checkRateLimit, parseCookieValue, verifyAuthToken } from './security';
import type {
  AccommodationTier,
  RequirementCategory,
  RequirementPriority,
  RequirementStatus,
} from '../src/types/tour';

const SESSION_COOKIE_NAME = 'safariquest_session';

const VALID_CATEGORIES: RequirementCategory[] = [
  'custom_safari',
  'group_event',
  'airport_vip',
  'visa_assistance',
  'honeymoon',
  'corporate_retreat',
  'special_assistance',
];

const VALID_PRIORITIES: RequirementPriority[] = ['standard', 'urgent', 'vip'];

const VALID_STATUSES: RequirementStatus[] = [
  'submitted',
  'in_review',
  'quoted',
  'confirmed',
  'fulfilled',
  'cancelled',
];

const VALID_TIERS: AccommodationTier[] = [
  'Luxury Lodge',
  'Tented Camp',
  'Beach Resort',
  'Boutique Hotel',
  'Budget Comfort',
];

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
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

function cleanStringArray(input: unknown, maxItems = 10, maxLen = 64): string[] {
  if (!Array.isArray(input)) return [];
  const out: string[] = [];
  for (const item of input) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim().slice(0, maxLen);
    if (trimmed && !out.includes(trimmed)) {
      out.push(trimmed);
      if (out.length >= maxItems) break;
    }
  }
  return out;
}

export function buildValidatedRequirementRecord(params: {
  body: Record<string, unknown>;
  ownerId: string;
  fallbackName?: string;
  fallbackEmail?: string;
  fallbackPhone?: string;
  actorLabel: string;
  forcedId?: string;
}): CustomerRequirementRecord {
  const { body } = params;
  const customerName =
    typeof body.customerName === 'string' && body.customerName.trim().length >= 2
      ? body.customerName.trim().slice(0, 120)
      : params.fallbackName || '';

  const customerEmail =
    typeof body.customerEmail === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.customerEmail.trim())
      ? body.customerEmail.trim().toLowerCase().slice(0, 160)
      : params.fallbackEmail || '';

  const customerPhone =
    typeof body.customerPhone === 'string' && body.customerPhone.trim().length >= 5
      ? body.customerPhone.trim().slice(0, 32)
      : params.fallbackPhone || '0752632206';

  if (customerName.length < 2) {
    throw new Error('Customer full name (min 2 characters) is required.');
  }
  if (!customerEmail) {
    throw new Error('Valid customer email address is required.');
  }

  const category: RequirementCategory = VALID_CATEGORIES.includes(body.category as RequirementCategory)
    ? (body.category as RequirementCategory)
    : 'custom_safari';

  const priority: RequirementPriority = VALID_PRIORITIES.includes(body.priority as RequirementPriority)
    ? (body.priority as RequirementPriority)
    : 'standard';

  const accommodationTier: AccommodationTier = VALID_TIERS.includes(
    body.accommodationTier as AccommodationTier
  )
    ? (body.accommodationTier as AccommodationTier)
    : 'Luxury Lodge';

  const destinations = cleanStringArray(body.destinations, 10, 64);
  if (destinations.length === 0) {
    destinations.push('Maasai Mara');
  }

  const dietaryNeeds = cleanStringArray(body.dietaryNeeds, 10, 48);
  const specialRequirements = cleanStringArray(body.specialRequirements, 10, 64);

  const preferredTravelDate =
    typeof body.preferredTravelDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.preferredTravelDate.trim())
      ? body.preferredTravelDate.trim()
      : new Date(Date.now() + 14 * 86400 * 1000).toISOString().slice(0, 10);

  const durationDays = Math.min(60, Math.max(1, Math.round(Number(body.durationDays) || 4)));
  const adults = Math.min(100, Math.max(1, Math.round(Number(body.adults) || 2)));
  const children = Math.min(100, Math.max(0, Math.round(Number(body.children) || 0)));
  const roomsNeeded = Math.min(50, Math.max(1, Math.round(Number(body.roomsNeeded) || Math.ceil(adults / 2))));
  const budgetKES = Math.min(100_000_000, Math.max(5000, Math.round(Number(body.budgetKES) || 95000)));
  const preferredCurrency: 'KES' | 'USD' | 'EUR' =
    body.preferredCurrency === 'USD' || body.preferredCurrency === 'EUR' ? body.preferredCurrency : 'KES';

  const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 1000) : '';
  const now = new Date().toISOString();
  const id =
    params.forcedId && /^[a-zA-Z0-9_-]{4,64}$/.test(params.forcedId)
      ? params.forcedId
      : `REQ-${crypto.randomInt(100000, 999999)}`;

  return {
    id,
    ownerId: params.ownerId,
    customerName,
    customerEmail,
    customerPhone,
    category,
    priority,
    status: 'submitted',
    destinations,
    preferredTravelDate,
    durationDays,
    adults,
    children,
    roomsNeeded,
    accommodationTier,
    budgetKES,
    preferredCurrency,
    dietaryNeeds,
    specialRequirements,
    notes,
    version: 1,
    history: [
      {
        version: 1,
        updatedAt: now,
        updatedBy: params.actorLabel,
        summary: `Created ${category.replace('_', ' ')} (${destinations.join(', ')})`,
        fields: ['created'],
      },
    ],
    createdAt: now,
    updatedAt: now,
  };
}

export function registerRequirementRoutes(app: Express): void {
  // 1. Multi-Customer Filtered Query & Aggregated Stats
  app.get('/api/requirements', (req, res) => {
    const session = getAuthenticatedSession(req);
    if (!session) {
      return res.status(401).json({ error: 'Authentication required to inspect customer requirements.' });
    }

    const isStaff = session.user.role === 'admin' || session.user.role === 'agent';
    const rawStatus = typeof req.query.status === 'string' ? req.query.status : undefined;
    const rawPriority = typeof req.query.priority === 'string' ? req.query.priority : undefined;
    const rawCategory = typeof req.query.category === 'string' ? req.query.category : undefined;
    const destination =
      typeof req.query.destination === 'string' && req.query.destination.trim()
        ? req.query.destination.trim().slice(0, 64)
        : undefined;
    const search =
      typeof req.query.search === 'string' && req.query.search.trim()
        ? req.query.search.trim().slice(0, 120)
        : undefined;

    const status =
      rawStatus && VALID_STATUSES.includes(rawStatus as RequirementStatus)
        ? (rawStatus as RequirementStatus)
        : undefined;
    const priority =
      rawPriority && VALID_PRIORITIES.includes(rawPriority as RequirementPriority)
        ? (rawPriority as RequirementPriority)
        : undefined;
    const category =
      rawCategory && VALID_CATEGORIES.includes(rawCategory as RequirementCategory)
        ? (rawCategory as RequirementCategory)
        : undefined;

    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
    const offset = Math.max(0, Number(req.query.offset) || 0);

    const result = queryCustomerRequirements({
      ownerId: session.user.id,
      includeAllOwners: isStaff,
      status,
      priority,
      category,
      destination,
      search,
      limit,
      offset,
      includeInternalNotes: isStaff,
    });

    return res.json(result);
  });

  // 2. Transactional & Idempotent Customer Requirement Creation
  app.post('/api/requirements', async (req, res) => {
    try {
      const ip = getClientIp(req);
      if (!checkRateLimit(`req_create:${ip}`, 25, 5 * 60 * 1000)) {
        return res.status(429).json({ error: 'Too many requirement submissions. Wait a moment.' });
      }

      const session = getAuthenticatedSession(req);
      const body = (req.body || {}) as Record<string, unknown>;
      const rawIdempKey =
        (typeof req.headers['idempotency-key'] === 'string' && req.headers['idempotency-key'].trim()) ||
        (typeof body.idempotencyKey === 'string' && body.idempotencyKey.trim()) ||
        '';
      const idempotencyKey =
        rawIdempKey && /^[a-zA-Z0-9_.:-]{8,128}$/.test(rawIdempKey)
          ? `${session?.user.id || ip}:${rawIdempKey}`
          : null;

      const txResult = await runDbTransaction('requirements', (db) => {
        if (idempotencyKey) {
          const hit = getIdempotencyMatch(idempotencyKey);
          if (hit) {
            return {
              replayed: true,
              statusCode: hit.statusCode,
              payload: hit.payload,
            };
          }
        }

        const record = buildValidatedRequirementRecord({
          body,
          ownerId: session?.user.id || 'guest',
          fallbackName: session?.user.fullName,
          fallbackEmail: session?.user.email,
          fallbackPhone: session?.user.phone,
          actorLabel: session?.user.email || String(body.customerEmail || 'guest'),
          forcedId: typeof body.id === 'string' ? body.id : undefined,
        });

        db.customerRequirements[record.id] = record;
        appendAuditLog({
          userId: session?.user.id,
          email: record.customerEmail,
          action: 'REQUIREMENT_CREATED',
          detail: `${record.id} (${record.category}, ${record.priority.toUpperCase()}) for ${record.destinations.join(', ')}`,
          ip,
        });

        const responsePayload = {
          requirement: sanitizeCustomerRequirement(
            record,
            Boolean(session && (session.user.role === 'admin' || session.user.role === 'agent'))
          ),
        };
        if (idempotencyKey) {
          saveIdempotencyMatch(idempotencyKey, 201, responsePayload);
        }
        return { replayed: false, statusCode: 201, payload: responsePayload };
      });

      return res.status(txResult.statusCode).json(txResult.payload);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Unable to save customer requirement.' });
    }
  });

  // 3. Optimistically Locked & Role-Partitioned Requirement Update
  app.patch('/api/requirements/:id', async (req, res) => {
    try {
      const ip = getClientIp(req);
      const session = getAuthenticatedSession(req);
      if (!session) {
        return res.status(401).json({ error: 'Authentication required to update customer requirements.' });
      }
      if (session.user.mfaEnabled && !session.token.mfaVerified) {
        return res.status(403).json({ error: 'MFA verification required.' });
      }

      const reqId = req.params.id;
      if (!/^[a-zA-Z0-9_-]{3,64}$/.test(reqId)) {
        return res.status(400).json({ error: 'Invalid requirement ID format.' });
      }

      const isStaff = session.user.role === 'admin' || session.user.role === 'agent';
      const body = (req.body || {}) as Record<string, unknown>;

      const outcome = await runDbTransaction(`req:${reqId}`, (db) => {
        const record = db.customerRequirements[reqId];
        if (!record) {
          return { status: 404 as const, payload: { error: 'Customer requirement not found.' } };
        }

        const isOwner =
          record.ownerId === session.user.id ||
          record.customerEmail.toLowerCase() === session.user.email.toLowerCase();

        if (!isStaff && !isOwner) {
          return {
            status: 403 as const,
            payload: { error: 'You do not have permission to update this requirement.' },
          };
        }

        // Optimistic Concurrency Check (prevents lost multi-tab / multi-agent writes)
        if (body.expectedVersion !== undefined) {
          const expectedVersion = Number(body.expectedVersion);
          if (!Number.isFinite(expectedVersion) || expectedVersion !== record.version) {
            return {
              status: 409 as const,
              payload: {
                error: `Version conflict: record is already at v${record.version}. Reload before saving.`,
                latestVersion: record.version,
                requirement: sanitizeCustomerRequirement(record, isStaff),
              },
            };
          }
        }

        if ((record.status === 'fulfilled' || record.status === 'cancelled') && !isStaff) {
          return {
            status: 400 as const,
            payload: { error: 'Fulfilled or cancelled requirements are locked. Contact SafariQuest support.' },
          };
        }

        const changedFields: string[] = [];
        const summaryParts: string[] = [];

        if (
          typeof body.preferredTravelDate === 'string' &&
          /^\d{4}-\d{2}-\d{2}$/.test(body.preferredTravelDate.trim()) &&
          body.preferredTravelDate.trim() !== record.preferredTravelDate
        ) {
          summaryParts.push(`Date: ${record.preferredTravelDate} -> ${body.preferredTravelDate.trim()}`);
          record.preferredTravelDate = body.preferredTravelDate.trim();
          changedFields.push('preferredTravelDate');
        }

        if (body.durationDays !== undefined) {
          const days = Math.min(60, Math.max(1, Math.round(Number(body.durationDays))));
          if (Number.isFinite(days) && days !== record.durationDays) {
            record.durationDays = days;
            summaryParts.push(`Duration: ${days}d`);
            changedFields.push('durationDays');
          }
        }

        if (body.adults !== undefined) {
          const adults = Math.min(100, Math.max(1, Math.round(Number(body.adults))));
          if (Number.isFinite(adults) && adults !== record.adults) {
            record.adults = adults;
            changedFields.push('adults');
          }
        }

        if (body.children !== undefined) {
          const children = Math.min(100, Math.max(0, Math.round(Number(body.children))));
          if (Number.isFinite(children) && children !== record.children) {
            record.children = children;
            changedFields.push('children');
          }
        }

        if (body.roomsNeeded !== undefined) {
          const rooms = Math.min(50, Math.max(1, Math.round(Number(body.roomsNeeded))));
          if (Number.isFinite(rooms) && rooms !== record.roomsNeeded) {
            record.roomsNeeded = rooms;
            changedFields.push('roomsNeeded');
          }
        }

        if (
          typeof body.accommodationTier === 'string' &&
          VALID_TIERS.includes(body.accommodationTier as AccommodationTier) &&
          body.accommodationTier !== record.accommodationTier
        ) {
          record.accommodationTier = body.accommodationTier as AccommodationTier;
          summaryParts.push(`Stay: ${record.accommodationTier}`);
          changedFields.push('accommodationTier');
        }

        if (body.budgetKES !== undefined) {
          const budget = Math.min(100_000_000, Math.max(5000, Math.round(Number(body.budgetKES))));
          if (Number.isFinite(budget) && budget !== record.budgetKES) {
            record.budgetKES = budget;
            summaryParts.push(`Budget: KES ${budget.toLocaleString()}`);
            changedFields.push('budgetKES');
          }
        }

        if (Array.isArray(body.destinations)) {
          const dests = cleanStringArray(body.destinations, 10, 64);
          if (dests.length > 0 && JSON.stringify(dests) !== JSON.stringify(record.destinations)) {
            record.destinations = dests;
            changedFields.push('destinations');
          }
        }

        if (Array.isArray(body.dietaryNeeds)) {
          const diet = cleanStringArray(body.dietaryNeeds, 10, 48);
          if (JSON.stringify(diet) !== JSON.stringify(record.dietaryNeeds)) {
            record.dietaryNeeds = diet;
            changedFields.push('dietaryNeeds');
          }
        }

        if (Array.isArray(body.specialRequirements)) {
          const spec = cleanStringArray(body.specialRequirements, 10, 64);
          if (JSON.stringify(spec) !== JSON.stringify(record.specialRequirements)) {
            record.specialRequirements = spec;
            changedFields.push('specialRequirements');
          }
        }

        if (typeof body.notes === 'string') {
          const nextNotes = body.notes.trim().slice(0, 1000);
          if (nextNotes !== record.notes) {
            record.notes = nextNotes;
            changedFields.push('notes');
          }
        }

        // Customer can self-cancel an open requirement; staff can update any lifecycle stage & quotes
        if (body.status === 'cancelled' && record.status !== 'cancelled') {
          record.status = 'cancelled';
          summaryParts.push('Cancelled');
          changedFields.push('status');
        } else if (isStaff) {
          if (
            typeof body.status === 'string' &&
            VALID_STATUSES.includes(body.status as RequirementStatus) &&
            body.status !== record.status
          ) {
            summaryParts.push(`Status: ${record.status} -> ${body.status}`);
            record.status = body.status as RequirementStatus;
            changedFields.push('status');
          }

          if (
            typeof body.priority === 'string' &&
            VALID_PRIORITIES.includes(body.priority as RequirementPriority) &&
            body.priority !== record.priority
          ) {
            summaryParts.push(`Priority: ${body.priority.toUpperCase()}`);
            record.priority = body.priority as RequirementPriority;
            changedFields.push('priority');
          }

          if (body.quotedAmountKES !== undefined && body.quotedAmountKES !== null && body.quotedAmountKES !== '') {
            const quoted = Math.min(100_000_000, Math.max(1000, Math.round(Number(body.quotedAmountKES))));
            if (Number.isFinite(quoted) && quoted !== record.quotedAmountKES) {
              record.quotedAmountKES = quoted;
              if (record.status === 'submitted' || record.status === 'in_review') {
                record.status = 'quoted';
              }
              summaryParts.push(`Quoted: KES ${quoted.toLocaleString()}`);
              changedFields.push('quotedAmountKES');
            }
          }

          if (typeof body.quotedNotes === 'string') {
            const qNotes = body.quotedNotes.trim().slice(0, 800);
            if (qNotes !== (record.quotedNotes || '')) {
              record.quotedNotes = qNotes;
              changedFields.push('quotedNotes');
            }
          }

          if (typeof body.assignedAgentName === 'string') {
            const agent = body.assignedAgentName.trim().slice(0, 100);
            if (agent !== (record.assignedAgentName || '')) {
              record.assignedAgentName = agent || undefined;
              changedFields.push('assignedAgentName');
            }
          }

          if (typeof body.internalStaffNotes === 'string') {
            const staffNotes = body.internalStaffNotes.trim().slice(0, 800);
            if (staffNotes !== (record.internalStaffNotes || '')) {
              record.internalStaffNotes = staffNotes || undefined;
              changedFields.push('internalStaffNotes');
            }
          }
        }

        if (changedFields.length === 0) {
          return {
            status: 400 as const,
            payload: { error: 'No changes detected in requirement update.' },
          };
        }

        const now = new Date().toISOString();
        record.version += 1;
        record.updatedAt = now;
        record.history.unshift({
          version: record.version,
          updatedAt: now,
          updatedBy: session.user.email,
          summary: summaryParts.join(' · ') || `Updated ${changedFields.join(', ')}`,
          fields: changedFields,
        });
        if (record.history.length > 30) {
          record.history = record.history.slice(0, 30);
        }

        appendAuditLog({
          userId: session.user.id,
          email: session.user.email,
          action: 'REQUIREMENT_UPDATED',
          detail: `${record.id} v${record.version}: ${changedFields.join(', ')}`,
          ip,
        });

        return {
          status: 200 as const,
          payload: { requirement: sanitizeCustomerRequirement(record, isStaff) },
        };
      });

      return res.status(outcome.status).json(outcome.payload);
    } catch (err) {
      console.error('Update requirement error:', err);
      return res.status(500).json({ error: 'Failed to update customer requirement.' });
    }
  });

  // 4. Admin-Only Hard Delete for Cleanup
  app.delete('/api/requirements/:id', async (req, res) => {
    try {
      const ip = getClientIp(req);
      const session = getAuthenticatedSession(req);
      if (!session || session.user.role !== 'admin') {
        return res.status(403).json({ error: 'Admin authorization required to delete records.' });
      }
      if (session.user.mfaEnabled && !session.token.mfaVerified) {
        return res.status(403).json({ error: 'MFA verification required.' });
      }

      const reqId = req.params.id;
      const deleted = await runDbTransaction(`req:${reqId}`, (db) => {
        const existing = db.customerRequirements[reqId];
        if (!existing) return false;
        delete db.customerRequirements[reqId];
        appendAuditLog({
          userId: session.user.id,
          email: session.user.email,
          action: 'REQUIREMENT_DELETED',
          detail: `Removed customer requirement ${reqId}`,
          ip,
        });
        return true;
      });

      if (!deleted) {
        return res.status(404).json({ error: 'Requirement not found.' });
      }
      return res.json({ deleted: true, id: reqId });
    } catch (err) {
      console.error('Delete requirement error:', err);
      return res.status(500).json({ error: 'Failed to delete requirement.' });
    }
  });

  // 5. Database Health, Index Metrics & Verified Snapshot Backups (Admin)
  app.get('/api/database/health', (req, res) => {
    const session = getAuthenticatedSession(req);
    if (!session || (session.user.role !== 'admin' && session.user.role !== 'agent')) {
      return res.status(403).json({ error: 'Admin or agent authorization required.' });
    }
    return res.json(getDatabaseHealthReport());
  });

  app.post('/api/database/snapshot', async (req, res) => {
    try {
      const ip = getClientIp(req);
      const session = getAuthenticatedSession(req);
      if (!session || session.user.role !== 'admin') {
        return res.status(403).json({ error: 'Admin authorization required to trigger DB snapshots.' });
      }
      if (session.user.mfaEnabled && !session.token.mfaVerified) {
        return res.status(403).json({ error: 'MFA verification required.' });
      }

      const reason =
        typeof req.body?.reason === 'string' && req.body.reason.trim()
          ? req.body.reason.trim()
          : 'admin-backup';
      const snapshot = await createVerifiedDbSnapshot(reason);

      appendAuditLog({
        userId: session.user.id,
        email: session.user.email,
        action: 'DB_SNAPSHOT_CREATED',
        detail: `Created verified database snapshot ${snapshot.fileName} (${snapshot.sizeBytes} bytes)`,
        ip,
      });
      await persistDb();

      return res.status(201).json({
        snapshot,
        health: getDatabaseHealthReport(),
      });
    } catch (err) {
      console.error('Create DB snapshot error:', err);
      return res.status(500).json({ error: 'Failed to create verified database snapshot.' });
    }
  });
}
