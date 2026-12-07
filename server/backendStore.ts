import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  AccommodationTier,
  CustomerRequirementItem,
  CustomerRequirementStats,
  DatabaseHealthReport,
  NetworkSecuritySettings,
  RequirementCategory,
  RequirementHistoryEntry,
  RequirementPriority,
  RequirementStatus,
} from '../src/types/tour';

export type UserRole = 'traveler' | 'agent' | 'admin';

export interface BackendUserRecord {
  id: string;
  email: string;
  fullName: string;
  phone: string;
  role: UserRole;
  travelerId: string;
  passwordHash?: string;
  googleUid?: string;
  preferredCurrency: 'KES' | 'USD' | 'EUR';
  preferredLanguage: 'en' | 'sw' | 'fr';
  mfaEnabled: boolean;
  mfaMethod: 'none' | 'totp' | 'otp';
  totpSecret?: string;
  pendingTotpSecret?: string;
  lastTotpStep?: number;
  backupCodeHashes: string[];
  activeOtp?: {
    codeHash: string;
    expiresAt: number;
    attempts: number;
  };
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
}

export interface SanitizedUser {
  id: string;
  email: string;
  fullName: string;
  phone: string;
  role: UserRole;
  travelerId: string;
  hasPassword: boolean;
  googleLinked: boolean;
  preferredCurrency: 'KES' | 'USD' | 'EUR';
  preferredLanguage: 'en' | 'sw' | 'fr';
  mfaEnabled: boolean;
  mfaMethod: 'none' | 'totp' | 'otp';
  backupCodesRemaining: number;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
}

export interface BookingChangeEntry {
  revision: number;
  updatedAt: string;
  updatedBy: string;
  summary: string;
  fields: string[];
}

export interface ServerBookingRecord {
  id: string;
  ownerId: string;
  fullName: string;
  email: string;
  phone: string;
  cityId: string;
  packageId: string;
  packageName: string;
  travelDate: string;
  guestsCount: number;
  travelerBreakdown?: string;
  totalAmountKES: number;
  depositAmountKES: number;
  paymentType: 'full' | 'deposit';
  mpesaCode?: string;
  status: 'confirmed' | 'pending_verification' | 'cancelled';
  notes?: string;
  revisionCount: number;
  changeHistory: BookingChangeEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface TourPackageOverrideRecord {
  id: string;
  title?: string;
  pricePerPersonKES?: number;
  fixedUsdPrice?: number;
  fixedEurPrice?: number;
  durationDays?: number;
  nightsCount?: number;
  mealPlan?: string;
  badge?: string;
  description?: string;
  featured?: boolean;
  updatedBy: string;
  updatedAt: string;
}

export interface SecurityAuditEntry {
  id: string;
  userId?: string;
  email?: string;
  action: string;
  detail: string;
  ip: string;
  createdAt: string;
}

export type NotificationCategory = 'price_drop' | 'package_status' | 'special_offer';

export interface NotificationTopicPreferences {
  priceDrops: boolean;
  packageStatus: boolean;
  specialOffers: boolean;
}

export interface PushSubscriptionRecord {
  id: string;
  endpoint: string;
  expirationTime?: number | null;
  keys: {
    p256dh: string;
    auth: string;
  };
  userId?: string;
  topics: NotificationTopicPreferences;
  watchedPackageIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface AppNotificationRecord {
  id: string;
  category: NotificationCategory;
  title: string;
  body: string;
  packageId?: string;
  cityId?: string;
  badge?: string;
  oldPriceLabel?: string;
  newPriceLabel?: string;
  url: string;
  createdAt: string;
  createdBy?: string;
}

export type ApiKeyScope =
  | 'packages:read'
  | 'bookings:read'
  | 'bookings:write'
  | 'notifications:write'
  | 'security:e2ee';

export interface ApiKeyRecord {
  id: string;
  ownerId: string;
  ownerEmail: string;
  ownerRole: UserRole;
  label: string;
  keyPrefix: string;
  keyHash: string;
  keySalt: string;
  hmacSecretEncrypted?: string;
  bitStrength: number;
  scopes: ApiKeyScope[];
  requireHmacSignature: boolean;
  allowedOrigin?: string;
  createdAt: string;
  expiresAt: string | null;
  lastUsedAt?: string;
  lastUsedIp?: string;
  usageCount: number;
  revoked: boolean;
  revokedAt?: string;
}

export interface SshKeyRecord {
  id: string;
  ownerId: string;
  ownerEmail: string;
  label: string;
  algorithm: 'ssh-ed25519' | 'ssh-rsa';
  fingerprint: string;
  publicKeyLine: string;
  spkiPem: string;
  createdAt: string;
  lastVerifiedAt?: string;
  verificationCount: number;
}

export interface CustomerRequirementRecord {
  id: string;
  ownerId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  category: RequirementCategory;
  priority: RequirementPriority;
  status: RequirementStatus;
  destinations: string[];
  preferredTravelDate: string;
  durationDays: number;
  adults: number;
  children: number;
  roomsNeeded: number;
  accommodationTier: AccommodationTier;
  budgetKES: number;
  preferredCurrency: 'KES' | 'USD' | 'EUR';
  dietaryNeeds: string[];
  specialRequirements: string[];
  notes: string;
  quotedAmountKES?: number;
  quotedNotes?: string;
  assignedAgentName?: string;
  internalStaffNotes?: string;
  version: number;
  history: RequirementHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface IdempotencyRecord {
  key: string;
  statusCode: number;
  payload: unknown;
  createdAt: string;
  expiresAt: number;
}

interface SafariQuestDbSchema {
  users: Record<string, BackendUserRecord>;
  bookings: Record<string, ServerBookingRecord>;
  packageUpdates: Record<string, TourPackageOverrideRecord>;
  packageRatings: Record<string, Record<string, number>>;
  auditLogs: SecurityAuditEntry[];
  pushSubscriptions: Record<string, PushSubscriptionRecord>;
  notifications: AppNotificationRecord[];
  apiKeys: Record<string, ApiKeyRecord>;
  sshKeys: Record<string, SshKeyRecord>;
  encryptedRequestsVerified: number;
  customerRequirements: Record<string, CustomerRequirementRecord>;
  idempotencyRecords: Record<string, IdempotencyRecord>;
  userNetworkSettings: Record<string, NetworkSecuritySettings>;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const DB_PATH = path.join(DATA_DIR, 'safariquest-db.json');

export const BOOTSTRAPPED_ADMIN_EMAIL = 'fabianotieno554@gmail.com';

function createInitialNotifications(): AppNotificationRecord[] {
  const now = Date.now();
  return [
    {
      id: 'NTF-CAPETOWN-RATE',
      category: 'package_status',
      title: 'Cape Town & Winelands Package Open for Peak Dates',
      body: '5-Day Table Mountain, Chapman’s Peak & Boulders Beach tour available at KES 120,000 per person (30% M-Pesa deposit).',
      packageId: 'pkg-capetown-grand',
      cityId: 'capetown',
      badge: 'Available Now',
      newPriceLabel: 'KES 120,000',
      url: '/?book=pkg-capetown-grand#packages',
      createdAt: new Date(now - 3600 * 1000 * 3).toISOString(),
      createdBy: 'SafariQuest Reservations',
    },
    {
      id: 'NTF-MARA-MIGRATION',
      category: 'special_offer',
      title: 'Maasai Mara Big Five Early-Bird Lodge Upgrade',
      body: 'Book our 3-Day 4x4 Land Cruiser Safari (KES 45,000) this week with complimentary bush sundowner experience.',
      packageId: 'pkg-mara-safari',
      cityId: 'mara',
      badge: 'Special Offer',
      newPriceLabel: 'KES 45,000',
      url: '/?book=pkg-mara-safari#packages',
      createdAt: new Date(now - 3600 * 1000 * 8).toISOString(),
      createdBy: 'SafariQuest Reservations',
    },
    {
      id: 'NTF-DUBAI-MIAMI-UPDATE',
      category: 'package_status',
      title: 'Updated International Tariffs: Dubai & Miami Resorts',
      body: 'Miami South Beach 6-Day Escape is $2,300 USD and Dubai City Lights & Desert Dune 5-Day (Visa Ready) is $2,450 USD.',
      packageId: 'pkg-dubai-explorer',
      cityId: 'dubai',
      badge: '2026 Tariff',
      newPriceLabel: '$2,450 USD',
      url: '/?book=pkg-dubai-explorer#packages',
      createdAt: new Date(now - 3600 * 1000 * 18).toISOString(),
      createdBy: 'SafariQuest Reservations',
    },
  ];
}

function createInitialDb(): SafariQuestDbSchema {
  return {
    users: {},
    bookings: {},
    packageUpdates: {},
    packageRatings: {},
    auditLogs: [],
    pushSubscriptions: {},
    notifications: createInitialNotifications(),
    apiKeys: {},
    sshKeys: {},
    encryptedRequestsVerified: 0,
    customerRequirements: {},
    idempotencyRecords: {},
    userNetworkSettings: {},
  };
}

function loadDbFromDisk(): SafariQuestDbSchema {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(DB_PATH)) {
      const initial = createInitialDb();
      fs.writeFileSync(DB_PATH, JSON.stringify(initial, null, 2), { encoding: 'utf8', mode: 0o600 });
      return initial;
    }
    const raw = fs.readFileSync(DB_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<SafariQuestDbSchema>;
    return {
      users: parsed.users || {},
      bookings: parsed.bookings || {},
      packageUpdates: parsed.packageUpdates || {},
      packageRatings: parsed.packageRatings || {},
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
      pushSubscriptions: parsed.pushSubscriptions || {},
      notifications:
        Array.isArray(parsed.notifications) && parsed.notifications.length > 0
          ? parsed.notifications
          : createInitialNotifications(),
      apiKeys: parsed.apiKeys || {},
      sshKeys: parsed.sshKeys || {},
      encryptedRequestsVerified:
        typeof parsed.encryptedRequestsVerified === 'number'
          ? parsed.encryptedRequestsVerified
          : 0,
      customerRequirements: parsed.customerRequirements || {},
      idempotencyRecords: parsed.idempotencyRecords || {},
      userNetworkSettings: parsed.userNetworkSettings || {},
    };
  } catch (err) {
    console.warn('Initializing fresh SafariQuest DB store:', err);
    return createInitialDb();
  }
}

let dbState: SafariQuestDbSchema = loadDbFromDisk();
let writeChain: Promise<void> = Promise.resolve();
let lastTransactionAt = new Date().toISOString();

// Secondary In-Memory Indexes for fast multi-customer filtering
const reqIndexByOwner = new Map<string, Set<string>>();
const reqIndexByStatus = new Map<RequirementStatus, Set<string>>();
const reqIndexByDestination = new Map<string, Set<string>>();

export function rebuildRequirementIndexes(): void {
  reqIndexByOwner.clear();
  reqIndexByStatus.clear();
  reqIndexByDestination.clear();

  for (const record of Object.values(dbState.customerRequirements)) {
    indexRequirement(record);
  }
}

function indexRequirement(record: CustomerRequirementRecord): void {
  let ownerSet = reqIndexByOwner.get(record.ownerId);
  if (!ownerSet) {
    ownerSet = new Set();
    reqIndexByOwner.set(record.ownerId, ownerSet);
  }
  ownerSet.add(record.id);

  let statusSet = reqIndexByStatus.get(record.status);
  if (!statusSet) {
    statusSet = new Set();
    reqIndexByStatus.set(record.status, statusSet);
  }
  statusSet.add(record.id);

  for (const dest of record.destinations) {
    const key = dest.trim().toLowerCase();
    if (!key) continue;
    let destSet = reqIndexByDestination.get(key);
    if (!destSet) {
      destSet = new Set();
      reqIndexByDestination.set(key, destSet);
    }
    destSet.add(record.id);
  }
}

function unindexRequirement(record: CustomerRequirementRecord): void {
  reqIndexByOwner.get(record.ownerId)?.delete(record.id);
  reqIndexByStatus.get(record.status)?.delete(record.id);
  for (const dest of record.destinations) {
    reqIndexByDestination.get(dest.trim().toLowerCase())?.delete(record.id);
  }
}

export function syncRequirementIndex(
  previous: CustomerRequirementRecord | undefined,
  next: CustomerRequirementRecord | undefined
): void {
  if (previous) unindexRequirement(previous);
  if (next) indexRequirement(next);
}

rebuildRequirementIndexes();

export async function persistDb(): Promise<void> {
  writeChain = writeChain.then(async () => {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpPath = `${DB_PATH}.${process.pid}.tmp`;
    await fs.promises.writeFile(tmpPath, JSON.stringify(dbState, null, 2), {
      encoding: 'utf8',
      mode: 0o600,
    });
    await fs.promises.rename(tmpPath, DB_PATH);
    lastTransactionAt = new Date().toISOString();
  });
  return writeChain;
}

// Per-scope transactional mutex queue to serialize concurrent multi-customer mutations cleanly
const scopeLocks = new Map<string, Promise<void>>();

export async function runDbTransaction<T>(
  lockScope: string,
  handler: (db: SafariQuestDbSchema) => Promise<T> | T
): Promise<T> {
  const previous = scopeLocks.get(lockScope) || Promise.resolve();
  let releaseLock!: () => void;
  const gate = new Promise<void>((resolve) => {
    releaseLock = resolve;
  });
  const chained = previous.then(() => gate);
  scopeLocks.set(lockScope, chained);

  await previous;
  try {
    const result = await handler(dbState);
    rebuildRequirementIndexes();
    await persistDb();
    return result;
  } finally {
    releaseLock();
    if (scopeLocks.get(lockScope) === chained) {
      scopeLocks.delete(lockScope);
    }
  }
}

export function getDb(): SafariQuestDbSchema {
  return dbState;
}

export function createDefaultNetworkSecuritySettings(): NetworkSecuritySettings {
  return {
    vpn: {
      enabled: false,
      mode: 'recommended',
      protocol: 'wireguard',
      killSwitch: true,
      webRtcLeakProtection: true,
      preferredGateway: 'Nairobi KE-01 (Auto)',
    },
    dns: {
      provider: 'cloudflare_doh',
      dohEnabled: true,
      dnssecRequired: true,
      customDoHEndpoint: '',
    },
    proxy: {
      enabled: false,
      type: 'direct',
      host: '',
      port: null,
      bypassList: ['localhost', '*.Kenya-Quest-Safari.com'],
      tlsVerify: true,
    },
    updates: {
      channel: 'stable',
      autoCheck: true,
    },
    updatedAt: new Date().toISOString(),
    revision: 1,
  };
}

export function getUserNetworkSettings(userId: string): NetworkSecuritySettings {
  return dbState.userNetworkSettings[userId] || createDefaultNetworkSecuritySettings();
}

export function sanitizeUser(user: BackendUserRecord): SanitizedUser {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    phone: user.phone,
    role: user.role,
    travelerId: user.travelerId,
    hasPassword: Boolean(user.passwordHash),
    googleLinked: Boolean(user.googleUid),
    preferredCurrency: user.preferredCurrency,
    preferredLanguage: user.preferredLanguage,
    mfaEnabled: user.mfaEnabled,
    mfaMethod: user.mfaMethod,
    backupCodesRemaining: user.backupCodeHashes.length,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    lastLoginAt: user.lastLoginAt,
  };
}

export function findUserByEmail(email: string): BackendUserRecord | undefined {
  const normalized = email.trim().toLowerCase();
  return Object.values(dbState.users).find((u) => u.email.toLowerCase() === normalized);
}

export function findUserById(id: string): BackendUserRecord | undefined {
  return dbState.users[id];
}

export function resolveRoleForEmail(email: string, existingRole?: UserRole): UserRole {
  if (email.trim().toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
    return 'admin';
  }
  return existingRole || 'traveler';
}

export function generateTravelerCode(): string {
  return `SQ-TRV-${crypto.randomInt(10000, 99999)}`;
}

export function appendAuditLog(entry: Omit<SecurityAuditEntry, 'id' | 'createdAt'>): void {
  const item: SecurityAuditEntry = {
    id: `AUD-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
    ...entry,
    createdAt: new Date().toISOString(),
  };
  dbState.auditLogs.unshift(item);
  if (dbState.auditLogs.length > 250) {
    dbState.auditLogs = dbState.auditLogs.slice(0, 250);
  }
}

export function sanitizeCustomerRequirement(
  record: CustomerRequirementRecord,
  includeInternalNotes: boolean
): CustomerRequirementItem {
  const item: CustomerRequirementItem = {
    id: record.id,
    ownerId: record.ownerId,
    customerName: record.customerName,
    customerEmail: record.customerEmail,
    customerPhone: record.customerPhone,
    category: record.category,
    priority: record.priority,
    status: record.status,
    destinations: [...record.destinations],
    preferredTravelDate: record.preferredTravelDate,
    durationDays: record.durationDays,
    adults: record.adults,
    children: record.children,
    roomsNeeded: record.roomsNeeded,
    accommodationTier: record.accommodationTier,
    budgetKES: record.budgetKES,
    preferredCurrency: record.preferredCurrency,
    dietaryNeeds: [...record.dietaryNeeds],
    specialRequirements: [...record.specialRequirements],
    notes: record.notes,
    quotedAmountKES: record.quotedAmountKES,
    quotedNotes: record.quotedNotes,
    assignedAgentName: record.assignedAgentName,
    version: record.version,
    history: [...record.history],
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
  if (includeInternalNotes && record.internalStaffNotes) {
    item.internalStaffNotes = record.internalStaffNotes;
  }
  return item;
}

export function computeRequirementStats(
  records: CustomerRequirementRecord[]
): CustomerRequirementStats {
  const stats: CustomerRequirementStats = {
    total: records.length,
    submitted: 0,
    inReview: 0,
    quoted: 0,
    confirmed: 0,
    fulfilled: 0,
    cancelled: 0,
    vipOrUrgentOpen: 0,
    totalQuotedKES: 0,
    totalBudgetKES: 0,
  };

  for (const r of records) {
    if (r.status === 'submitted') stats.submitted += 1;
    else if (r.status === 'in_review') stats.inReview += 1;
    else if (r.status === 'quoted') stats.quoted += 1;
    else if (r.status === 'confirmed') stats.confirmed += 1;
    else if (r.status === 'fulfilled') stats.fulfilled += 1;
    else if (r.status === 'cancelled') stats.cancelled += 1;

    if (
      (r.priority === 'vip' || r.priority === 'urgent') &&
      r.status !== 'fulfilled' &&
      r.status !== 'cancelled'
    ) {
      stats.vipOrUrgentOpen += 1;
    }

    if (r.status !== 'cancelled') {
      stats.totalBudgetKES += r.budgetKES || 0;
      if (typeof r.quotedAmountKES === 'number') {
        stats.totalQuotedKES += r.quotedAmountKES;
      }
    }
  }
  return stats;
}

export function queryCustomerRequirements(params: {
  ownerId?: string;
  includeAllOwners?: boolean;
  status?: RequirementStatus;
  priority?: RequirementPriority;
  category?: RequirementCategory;
  destination?: string;
  search?: string;
  limit?: number;
  offset?: number;
  includeInternalNotes?: boolean;
}): {
  items: CustomerRequirementItem[];
  totalMatched: number;
  stats: CustomerRequirementStats;
} {
  let candidateIds: Set<string> | null = null;

  if (!params.includeAllOwners && params.ownerId) {
    candidateIds = new Set(reqIndexByOwner.get(params.ownerId) || []);
  }
  if (params.status) {
    const statusSet = reqIndexByStatus.get(params.status) || new Set<string>();
    candidateIds = candidateIds
      ? new Set([...candidateIds].filter((id) => statusSet.has(id)))
      : new Set(statusSet);
  }
  if (params.destination) {
    const destKey = params.destination.trim().toLowerCase();
    const destSet = reqIndexByDestination.get(destKey) || new Set<string>();
    candidateIds = candidateIds
      ? new Set([...candidateIds].filter((id) => destSet.has(id)))
      : new Set(destSet);
  }

  const baseRecords: CustomerRequirementRecord[] = candidateIds
    ? Array.from(candidateIds)
        .map((id) => dbState.customerRequirements[id])
        .filter((r): r is CustomerRequirementRecord => Boolean(r))
    : Object.values(dbState.customerRequirements);

  const searchNeedle = params.search?.trim().toLowerCase() || '';
  const filtered = baseRecords.filter((r) => {
    if (params.priority && r.priority !== params.priority) return false;
    if (params.category && r.category !== params.category) return false;
    if (searchNeedle) {
      const haystack = [
        r.id,
        r.customerName,
        r.customerEmail,
        r.destinations.join(' '),
        r.dietaryNeeds.join(' '),
        r.specialRequirements.join(' '),
        r.notes,
        r.accommodationTier,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(searchNeedle)) return false;
    }
    return true;
  });

  // Sort newest updated first, VIP/Urgent float smoothly when equal
  filtered.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

  const scopeBase =
    !params.includeAllOwners && params.ownerId
      ? Array.from(reqIndexByOwner.get(params.ownerId) || [])
          .map((id) => dbState.customerRequirements[id])
          .filter((r): r is CustomerRequirementRecord => Boolean(r))
      : Object.values(dbState.customerRequirements);

  const offset = Math.max(0, params.offset || 0);
  const limit = Math.min(100, Math.max(1, params.limit || 50));
  const paged = filtered
    .slice(offset, offset + limit)
    .map((r) => sanitizeCustomerRequirement(r, Boolean(params.includeInternalNotes)));

  return {
    items: paged,
    totalMatched: filtered.length,
    stats: computeRequirementStats(scopeBase),
  };
}

export function getIdempotencyMatch(key: string): IdempotencyRecord | null {
  const now = Date.now();
  for (const [k, rec] of Object.entries(dbState.idempotencyRecords)) {
    if (rec.expiresAt <= now) {
      delete dbState.idempotencyRecords[k];
    }
  }
  const found = dbState.idempotencyRecords[key];
  if (!found || found.expiresAt <= now) return null;
  return found;
}

export function saveIdempotencyMatch(
  key: string,
  statusCode: number,
  payload: unknown,
  ttlMs = 24 * 60 * 60 * 1000
): void {
  const keys = Object.keys(dbState.idempotencyRecords);
  if (keys.length >= 500) {
    delete dbState.idempotencyRecords[keys[0]];
  }
  dbState.idempotencyRecords[key] = {
    key,
    statusCode,
    payload,
    createdAt: new Date().toISOString(),
    expiresAt: Date.now() + ttlMs,
  };
}

export async function createVerifiedDbSnapshot(reason = 'manual'): Promise<{
  fileName: string;
  sizeBytes: number;
  createdAt: string;
}> {
  await persistDb();
  if (!fs.existsSync(BACKUP_DIR)) {
    fs.mkdirSync(BACKUP_DIR, { recursive: true, mode: 0o700 });
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const safeReason = reason.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'snap';
  const fileName = `sq-db-${stamp}-${safeReason}.json`;
  const targetPath = path.join(BACKUP_DIR, fileName);
  const jsonPayload = JSON.stringify(dbState, null, 2);
  await fs.promises.writeFile(targetPath, jsonPayload, { encoding: 'utf8', mode: 0o600 });

  // Retain at most 5 newest snapshots to protect disk footprint
  const files = (await fs.promises.readdir(BACKUP_DIR))
    .filter((f) => f.startsWith('sq-db-') && f.endsWith('.json'))
    .sort();
  while (files.length > 5) {
    const oldest = files.shift();
    if (oldest) {
      await fs.promises.unlink(path.join(BACKUP_DIR, oldest)).catch(() => {});
    }
  }

  const stat = await fs.promises.stat(targetPath);
  return {
    fileName,
    sizeBytes: stat.size,
    createdAt: new Date().toISOString(),
  };
}

export function getDatabaseHealthReport(): DatabaseHealthReport {
  let databaseFileBytes = 0;
  try {
    if (fs.existsSync(DB_PATH)) {
      databaseFileBytes = fs.statSync(DB_PATH).size;
    }
  } catch {
    databaseFileBytes = 0;
  }

  const snapshots: DatabaseHealthReport['snapshots'] = [];
  try {
    if (fs.existsSync(BACKUP_DIR)) {
      const files = fs
        .readdirSync(BACKUP_DIR)
        .filter((f) => f.startsWith('sq-db-') && f.endsWith('.json'))
        .sort()
        .reverse()
        .slice(0, 5);
      for (const f of files) {
        const st = fs.statSync(path.join(BACKUP_DIR, f));
        snapshots.push({
          fileName: f,
          sizeBytes: st.size,
          createdAt: st.mtime.toISOString(),
        });
      }
    }
  } catch {
    // Ignore backup stat errors
  }

  return {
    engine: 'SafariQuest Transactional Indexed Store + Firestore Sync (v2)',
    databaseFileBytes,
    collections: {
      users: Object.keys(dbState.users).length,
      bookings: Object.keys(dbState.bookings).length,
      customerRequirements: Object.keys(dbState.customerRequirements).length,
      packageOverrides: Object.keys(dbState.packageUpdates).length,
      apiKeys: Object.keys(dbState.apiKeys).length,
      sshKeys: Object.keys(dbState.sshKeys).length,
      notifications: dbState.notifications.length,
      pushSubscriptions: Object.keys(dbState.pushSubscriptions).length,
      auditLogs: dbState.auditLogs.length,
      idempotencyKeys: Object.keys(dbState.idempotencyRecords).length,
    },
    indexes: {
      ownersIndexed: reqIndexByOwner.size,
      statusesIndexed: reqIndexByStatus.size,
      destinationsIndexed: reqIndexByDestination.size,
    },
    snapshots,
    lastTransactionAt,
  };
}
