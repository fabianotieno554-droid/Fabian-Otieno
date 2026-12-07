export type Currency = 'KES' | 'USD' | 'EUR';

export interface GenderPricing {
  maleUSD: number;
  femaleUSD: number;
  maleKES: number;
  femaleKES: number;
}

export interface CityDestination {
  id: string;
  name: string;
  country: string;
  region: string;
  tagline: string;
  description: string;
  image: string;
  startingPriceKES: number;
  fixedUsdPrice?: number;
  genderPricing?: GenderPricing;
  mealPlan?: string;
  duration: string;
  topHighlights: string[];
  bestTimeToVisit: string;
  includedItems: string[];
  itinerarySummary: {
    day: number;
    title: string;
    description: string;
  }[];
}

export interface DayItinerary {
  day: number;
  title: string;
  tagline?: string;
  morning?: string;
  afternoon?: string;
  evening?: string;
  description: string;
  meals?: string[];
  accommodation?: string;
  activities?: string[];
  highlight?: string;
}

export interface TourPackage {
  id: string;
  title: string;
  cityId: string;
  cityName: string;
  category: 'City Highlights' | 'Beach & Island' | 'Big Five Safari' | 'International City';
  durationDays: number;
  nightsCount?: number;
  mealPlan?: string;
  pricePerPersonKES: number;
  fixedUsdPrice?: number;
  fixedEurPrice?: number;
  pricingNote?: string;
  genderPricing?: GenderPricing;
  image: string;
  badge?: string;
  rating: number;
  reviewCount: number;
  description: string;
  inclusions: string[];
  featured?: boolean;
  itinerary?: DayItinerary[];
}

export interface BookingSubmission {
  id: string;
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
  status: 'confirmed' | 'pending_verification';
  createdAt: string;
  notes?: string;
}

export interface Testimonial {
  id: string;
  name: string;
  origin: string;
  tourTaken: string;
  date: string;
  quote: string;
  rating: number;
}

export type TravelVideoCategory = 'all' | 'game-park' | 'hotel' | 'city';

export interface TourChapter {
  id: string;
  name: string;
  nameSw?: string;
  nameFr?: string;
  timestamp: number; // in seconds
  thumbnailUrl: string;
  tag: string;
}

export interface TravelVideo {
  id: string;
  title: string;
  titleSw: string;
  titleFr: string;
  category: 'game-park' | 'hotel' | 'city';
  location: string;
  locationSw?: string;
  locationFr?: string;
  duration: string;
  videoUrl: string;
  posterUrl: string;
  description: string;
  descriptionSw: string;
  descriptionFr: string;
  highlights: string[];
  highlightsSw?: string[];
  highlightsFr?: string[];
  relatedPackageId: string;
  tags?: string[];
  viewsCount?: string;
  chapters?: TourChapter[];
}

export type UserRole = 'traveler' | 'agent' | 'admin';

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

export interface MfaChallengeState {
  challengeToken: string;
  mfaMethod: 'none' | 'totp' | 'otp';
  maskedEmail: string;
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

export interface AppNotificationItem {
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

export interface ApiKeySummary {
  id: string;
  label: string;
  keyPrefix: string;
  bitStrength: number;
  hashAlgorithm: string;
  scopes: ApiKeyScope[];
  requireHmacSignature: boolean;
  allowedOrigin?: string;
  createdAt: string;
  expiresAt: string | null;
  lastUsedAt?: string;
  usageCount: number;
  revoked: boolean;
  revokedAt?: string;
}

export interface SshKeySummary {
  id: string;
  label: string;
  algorithm: 'ssh-ed25519' | 'ssh-rsa';
  fingerprint: string;
  publicKeyPreview: string;
  createdAt: string;
  lastVerifiedAt?: string;
  verificationCount: number;
}

export interface EndpointSecurityStatus {
  cipherSuite: string;
  keyDerivation: string;
  masterKeyBits: number;
  apiKeyEntropyBits: number;
  sshHostAlgorithm: string;
  sshHostFingerprint: string;
  sshHostPublicKey: string;
  replayWindowSeconds: number;
  activeE2eeChannels: number;
  encryptedRequestsVerified: number;
}

export type RequirementCategory =
  | 'custom_safari'
  | 'group_event'
  | 'airport_vip'
  | 'visa_assistance'
  | 'honeymoon'
  | 'corporate_retreat'
  | 'special_assistance';

export type RequirementPriority = 'standard' | 'urgent' | 'vip';

export type RequirementStatus =
  | 'submitted'
  | 'in_review'
  | 'quoted'
  | 'confirmed'
  | 'fulfilled'
  | 'cancelled';

export type AccommodationTier =
  | 'Luxury Lodge'
  | 'Tented Camp'
  | 'Beach Resort'
  | 'Boutique Hotel'
  | 'Budget Comfort';

export interface RequirementHistoryEntry {
  version: number;
  updatedAt: string;
  updatedBy: string;
  summary: string;
  fields: string[];
}

export interface CustomerRequirementItem {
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

export interface CustomerRequirementStats {
  total: number;
  submitted: number;
  inReview: number;
  quoted: number;
  confirmed: number;
  fulfilled: number;
  cancelled: number;
  vipOrUrgentOpen: number;
  totalQuotedKES: number;
  totalBudgetKES: number;
}

export interface DatabaseHealthReport {
  engine: string;
  databaseFileBytes: number;
  collections: {
    users: number;
    bookings: number;
    customerRequirements: number;
    packageOverrides: number;
    apiKeys: number;
    sshKeys: number;
    notifications: number;
    pushSubscriptions: number;
    auditLogs: number;
    idempotencyKeys: number;
  };
  indexes: {
    ownersIndexed: number;
    statusesIndexed: number;
    destinationsIndexed: number;
  };
  snapshots: Array<{
    fileName: string;
    sizeBytes: number;
    createdAt: string;
  }>;
  lastTransactionAt: string;
}

export type VpnProtocol = 'wireguard' | 'openvpn' | 'ikev2';
export type VpnPolicyMode = 'disabled' | 'recommended' | 'required_for_admin';
export type DnsProvider = 'system' | 'cloudflare_doh' | 'quad9_doh' | 'google_dot' | 'custom_doh';
export type ProxyType = 'direct' | 'http' | 'https' | 'socks5';
export type UpdateChannel = 'stable' | 'beta';

export interface NetworkSecuritySettings {
  vpn: {
    enabled: boolean;
    mode: VpnPolicyMode;
    protocol: VpnProtocol;
    killSwitch: boolean;
    webRtcLeakProtection: boolean;
    preferredGateway: string;
  };
  dns: {
    provider: DnsProvider;
    dohEnabled: boolean;
    dnssecRequired: boolean;
    customDoHEndpoint: string;
  };
  proxy: {
    enabled: boolean;
    type: ProxyType;
    host: string;
    port: number | null;
    bypassList: string[];
    tlsVerify: boolean;
  };
  updates: {
    channel: UpdateChannel;
    autoCheck: boolean;
    lastCheckedAt?: string;
  };
  updatedAt: string;
  revision: number;
}

export interface SystemReleaseNote {
  version: string;
  releasedAt: string;
  title: string;
  highlights: string[];
}

export interface SystemVersionInfo {
  appName: string;
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  buildId: string;
  buildDate: string;
  apiProtocolVersion: string;
  cryptoEngine: string;
  databaseEngine: string;
  channel: UpdateChannel;
  checkedAt: string;
  releaseNotes: SystemReleaseNote[];
}

export interface NetworkInspectionResult {
  observedIp: string;
  ipClassification: 'loopback' | 'private' | 'public' | 'unknown';
  protocol: string;
  tlsActive: boolean;
  proxyHeadersDetected: string[];
  forwardedChain: string[];
  dnsResolverHealth: {
    testedHost: string;
    resolved: boolean;
    latencyMs: number;
    ipv4Count: number;
    dnssecReady: boolean;
  };
  checkedAt: string;
}


