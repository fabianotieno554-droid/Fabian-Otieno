import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
  deleteDoc,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import {
  AccommodationTier,
  ApiKeyScope,
  ApiKeySummary,
  BookingSubmission,
  CustomerRequirementItem,
  CustomerRequirementStats,
  DatabaseHealthReport,
  EndpointSecurityStatus,
  MfaChallengeState,
  NetworkInspectionResult,
  NetworkSecuritySettings,
  RequirementCategory,
  RequirementPriority,
  RequirementStatus,
  SanitizedUser,
  SecurityAuditEntry,
  ServerBookingRecord,
  SshKeySummary,
  SystemVersionInfo,
  TourPackage,
  TourPackageOverrideRecord,
  UpdateChannel,
} from '../types/tour';
import {
  ClientEncryptedEnvelope,
  decryptEnvelope,
  establishE2eeChannel,
} from '../utils/endpointCrypto';

const TOKEN_STORAGE_KEY = 'safariquest_session_token_v1';

function getStoredToken(): string | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage.getItem(TOKEN_STORAGE_KEY) : null;
  } catch {
    return null;
  }
}

function setStoredToken(token: string | null): void {
  try {
    if (typeof window === 'undefined') return;
    if (token) {
      window.sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export interface MfaEnrollmentData {
  secret: string;
  otpAuthUri: string;
  qrDataUrl: string;
}

export interface UpdateBookingPayload {
  travelDate?: string;
  guestsCount?: number;
  paymentType?: 'full' | 'deposit';
  mpesaCode?: string;
  notes?: string;
  status?: 'confirmed' | 'pending_verification' | 'cancelled';
}

export interface UpdatePackagePayload {
  title?: string;
  pricePerPersonKES?: number;
  fixedUsdPrice?: number | null;
  fixedEurPrice?: number | null;
  durationDays?: number;
  nightsCount?: number;
  mealPlan?: string;
  badge?: string;
  description?: string;
  featured?: boolean;
}

export interface RequirementFilters {
  status?: string;
  priority?: string;
  category?: string;
  destination?: string;
  search?: string;
}

export interface CreateRequirementPayload {
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  category: RequirementCategory;
  priority: RequirementPriority;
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
  notes?: string;
}

export interface UpdateRequirementPayload {
  expectedVersion?: number;
  preferredTravelDate?: string;
  durationDays?: number;
  adults?: number;
  children?: number;
  roomsNeeded?: number;
  accommodationTier?: AccommodationTier;
  budgetKES?: number;
  destinations?: string[];
  dietaryNeeds?: string[];
  specialRequirements?: string[];
  notes?: string;
  status?: RequirementStatus;
  priority?: RequirementPriority;
  quotedAmountKES?: number;
  quotedNotes?: string;
  assignedAgentName?: string;
  internalStaffNotes?: string;
}

interface AuthContextValue {
  user: SanitizedUser | null;
  mfaVerified: boolean;
  authLoading: boolean;
  firebaseReady: boolean;
  mfaChallenge: MfaChallengeState | null;
  bookings: ServerBookingRecord[];
  bookingsLoading: boolean;
  requirements: CustomerRequirementItem[];
  requirementStats: CustomerRequirementStats | null;
  requirementsLoading: boolean;
  dbHealth: DatabaseHealthReport | null;
  packageOverrides: Record<string, TourPackageOverrideRecord>;
  auditLogs: SecurityAuditEntry[];
  register: (payload: {
    fullName: string;
    email: string;
    password: string;
    phone?: string;
  }) => Promise<void>;
  login: (payload: { email: string; password: string }) => Promise<{ mfaRequired: boolean }>;
  loginWithGoogle: () => Promise<{ mfaRequired: boolean }>;
  sendChallengeOtp: () => Promise<{ maskedEmail: string; verificationPreviewCode?: string }>;
  verifyMfaChallenge: (code: string) => Promise<{ method: string }>;
  clearMfaChallenge: () => void;
  logout: () => Promise<void>;
  startMfaEnrollment: () => Promise<MfaEnrollmentData>;
  confirmMfaEnrollment: (code: string) => Promise<string[]>;
  regenerateRecoveryCodes: () => Promise<string[]>;
  disableMfa: (payload: { code?: string; password?: string }) => Promise<void>;
  updateProfile: (payload: {
    fullName?: string;
    phone?: string;
    preferredCurrency?: 'KES' | 'USD' | 'EUR';
    preferredLanguage?: 'en' | 'sw' | 'fr';
  }) => Promise<void>;
  changePassword: (payload: { currentPassword?: string; newPassword: string }) => Promise<void>;
  refreshBookings: () => Promise<void>;
  saveBooking: (booking: BookingSubmission) => Promise<ServerBookingRecord | null>;
  updateBooking: (bookingId: string, payload: UpdateBookingPayload) => Promise<ServerBookingRecord>;
  refreshRequirements: (filters?: RequirementFilters) => Promise<void>;
  createRequirement: (payload: CreateRequirementPayload) => Promise<CustomerRequirementItem>;
  updateRequirement: (reqId: string, payload: UpdateRequirementPayload) => Promise<CustomerRequirementItem>;
  deleteRequirement: (reqId: string) => Promise<void>;
  refreshDbHealth: () => Promise<DatabaseHealthReport | null>;
  createDbSnapshot: (reason?: string) => Promise<{ fileName: string; sizeBytes: number; createdAt: string }>;
  refreshPackages: () => Promise<void>;
  updatePackage: (packageId: string, payload: UpdatePackagePayload) => Promise<void>;
  resetPackage: (packageId: string) => Promise<void>;
  refreshAuditLogs: () => Promise<void>;
  applyPackageOverrides: (packages: TourPackage[]) => TourPackage[];
  securityStatus: EndpointSecurityStatus | null;
  apiKeys: ApiKeySummary[];
  sshKeys: SshKeySummary[];
  fetchSecurityStatus: () => Promise<EndpointSecurityStatus>;
  listApiKeys: () => Promise<ApiKeySummary[]>;
  createApiKey: (payload: {
    label: string;
    scopes: ApiKeyScope[];
    expiresInDays: number | null;
    requireHmacSignature: boolean;
    allowedOrigin?: string;
  }) => Promise<{ apiKey: ApiKeySummary; plaintextKey: string }>;
  rotateApiKey: (keyId: string) => Promise<{ apiKey: ApiKeySummary; plaintextKey: string }>;
  revokeApiKey: (keyId: string) => Promise<void>;
  listSshKeys: () => Promise<SshKeySummary[]>;
  generateSshKey: (label: string) => Promise<{
    sshKey: SshKeySummary;
    privateKeyPem: string;
    publicKeyLine: string;
    fingerprint: string;
    encryptedTransport: boolean;
  }>;
  registerSshKey: (payload: { label: string; publicKey: string }) => Promise<SshKeySummary>;
  deleteSshKey: (keyId: string) => Promise<void>;
  requestSshChallenge: (payload: {
    emailOrFingerprint?: string;
    keyId?: string;
  }) => Promise<{
    challengeId: string;
    challengeText: string;
    fingerprint: string;
    algorithm: 'ssh-ed25519' | 'ssh-rsa';
    expiresAt: string;
  }>;
  verifySshChallenge: (payload: {
    challengeId: string;
    signatureBase64: string;
    testOnly?: boolean;
  }) => Promise<{ verified: boolean; mfaRequired?: boolean; sshKey?: SshKeySummary }>;
  networkSettings: NetworkSecuritySettings;
  systemVersion: SystemVersionInfo | null;
  networkInspection: NetworkInspectionResult | null;
  refreshNetworkSettings: () => Promise<NetworkSecuritySettings>;
  updateNetworkSettings: (settings: NetworkSecuritySettings) => Promise<NetworkSecuritySettings>;
  checkAppUpdates: (channel?: UpdateChannel) => Promise<SystemVersionInfo>;
  inspectNetworkConnection: () => Promise<NetworkInspectionResult>;
}

const DEFAULT_NETWORK_SETTINGS: NetworkSecuritySettings = {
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
  updatedAt: new Date(0).toISOString(),
  revision: 1,
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

async function syncFirebaseUserDocs(backendUser: SanitizedUser): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) return;

  const publicRef = doc(db, 'users', fbUser.uid);
  try {
    const snap = await getDoc(publicRef);
    if (!snap.exists()) {
      await setDoc(publicRef, {
        uid: fbUser.uid,
        displayName: backendUser.fullName.slice(0, 100),
        role: 'traveler',
        mfaEnabled: backendUser.mfaEnabled,
        preferredCurrency: backendUser.preferredCurrency,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(publicRef, {
        displayName: backendUser.fullName.slice(0, 100),
        mfaEnabled: backendUser.mfaEnabled,
        preferredCurrency: backendUser.preferredCurrency,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.WRITE, `users/${fbUser.uid}`);
    } catch {
      // Logged in telemetry format; backend remains authoritative if Firestore rule check denies
    }
  }

  const privateRef = doc(db, 'users', fbUser.uid, 'private', 'profile');
  try {
    const privSnap = await getDoc(privateRef);
    if (!privSnap.exists()) {
      await setDoc(privateRef, {
        uid: fbUser.uid,
        email: backendUser.email,
        phone: backendUser.phone || '0752632206',
        travelerId: backendUser.travelerId,
        totalTrips: 0,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(privateRef, {
        email: backendUser.email,
        phone: backendUser.phone || '0752632206',
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.WRITE, `users/${fbUser.uid}/private/profile`);
    } catch {
      // Non-fatal fallback
    }
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<SanitizedUser | null>(null);
  const [mfaVerified, setMfaVerified] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);
  const [firebaseReady, setFirebaseReady] = useState(false);
  const [mfaChallenge, setMfaChallenge] = useState<MfaChallengeState | null>(null);
  const [bookings, setBookings] = useState<ServerBookingRecord[]>([]);
  const [bookingsLoading, setBookingsLoading] = useState(false);
  const [requirements, setRequirements] = useState<CustomerRequirementItem[]>([]);
  const [requirementStats, setRequirementStats] = useState<CustomerRequirementStats | null>(null);
  const [requirementsLoading, setRequirementsLoading] = useState(false);
  const [dbHealth, setDbHealth] = useState<DatabaseHealthReport | null>(null);
  const [packageOverrides, setPackageOverrides] = useState<Record<string, TourPackageOverrideRecord>>({});
  const [auditLogs, setAuditLogs] = useState<SecurityAuditEntry[]>([]);
  const [securityStatus, setSecurityStatus] = useState<EndpointSecurityStatus | null>(null);
  const [apiKeys, setApiKeys] = useState<ApiKeySummary[]>([]);
  const [sshKeys, setSshKeys] = useState<SshKeySummary[]>([]);
  const [networkSettings, setNetworkSettings] = useState<NetworkSecuritySettings>(
    DEFAULT_NETWORK_SETTINGS
  );
  const [systemVersion, setSystemVersion] = useState<SystemVersionInfo | null>(null);
  const [networkInspection, setNetworkInspection] = useState<NetworkInspectionResult | null>(null);

  const refreshPackages = useCallback(async () => {
    try {
      const res = await apiFetch<{ overrides: Record<string, TourPackageOverrideRecord> }>('/api/packages');
      const serverOverrides = res.overrides || {};
      // Also merge any Firestore /tourPackages overrides safely
      try {
        const snap = await getDocs(collection(db, 'tourPackages'));
        const combined = { ...serverOverrides };
        snap.forEach((docSnap) => {
          const data = docSnap.data() as TourPackageOverrideRecord;
          if (!combined[docSnap.id]) {
            combined[docSnap.id] = { ...data, id: docSnap.id };
          }
        });
        setPackageOverrides(combined);
      } catch {
        setPackageOverrides(serverOverrides);
      }
    } catch (err) {
      console.warn('Could not load package overrides:', err);
    }
  }, []);

  const refreshBookings = useCallback(async () => {
    setBookingsLoading(true);
    try {
      const res = await apiFetch<{ bookings: ServerBookingRecord[] }>('/api/bookings');
      setBookings(res.bookings || []);
    } catch {
      setBookings([]);
    } finally {
      setBookingsLoading(false);
    }
  }, []);

  const refreshRequirements = useCallback(async (filters?: RequirementFilters) => {
    setRequirementsLoading(true);
    try {
      const qs = new URLSearchParams();
      if (filters?.status) qs.set('status', filters.status);
      if (filters?.priority) qs.set('priority', filters.priority);
      if (filters?.category) qs.set('category', filters.category);
      if (filters?.destination) qs.set('destination', filters.destination);
      if (filters?.search?.trim()) qs.set('search', filters.search.trim());
      const query = qs.toString() ? `?${qs.toString()}` : '';
      const res = await apiFetch<{
        items: CustomerRequirementItem[];
        totalMatched: number;
        stats: CustomerRequirementStats;
      }>(`/api/requirements${query}`);
      setRequirements(res.items || []);
      setRequirementStats(res.stats || null);
    } catch {
      setRequirements([]);
      setRequirementStats(null);
    } finally {
      setRequirementsLoading(false);
    }
  }, []);

  const refreshDbHealth = useCallback(async (): Promise<DatabaseHealthReport | null> => {
    try {
      const report = await apiFetch<DatabaseHealthReport>('/api/database/health');
      setDbHealth(report);
      return report;
    } catch {
      return null;
    }
  }, []);

  const refreshAuditLogs = useCallback(async () => {
    try {
      const res = await apiFetch<{ logs: SecurityAuditEntry[] }>('/api/auth/audit-log');
      setAuditLogs(res.logs || []);
    } catch {
      setAuditLogs([]);
    }
  }, []);

  const refreshNetworkSettings = useCallback(async (): Promise<NetworkSecuritySettings> => {
    try {
      const res = await apiFetch<{ authenticated: boolean; settings: NetworkSecuritySettings }>(
        '/api/settings/network'
      );
      if (res.settings) {
        setNetworkSettings(res.settings);
        return res.settings;
      }
    } catch {
      // Fallback safely to default policy
    }
    return DEFAULT_NETWORK_SETTINGS;
  }, []);

  const updateNetworkSettings = useCallback(
    async (settings: NetworkSecuritySettings): Promise<NetworkSecuritySettings> => {
      const res = await apiFetch<{ saved: boolean; settings: NetworkSecuritySettings }>(
        '/api/settings/network',
        {
          method: 'PUT',
          body: JSON.stringify(settings),
        }
      );
      setNetworkSettings(res.settings);
      await refreshAuditLogs();
      return res.settings;
    },
    [refreshAuditLogs]
  );

  const checkAppUpdates = useCallback(
    async (channel?: UpdateChannel): Promise<SystemVersionInfo> => {
      const res = await apiFetch<SystemVersionInfo>('/api/settings/check-update', {
        method: 'POST',
        body: JSON.stringify(channel ? { channel } : {}),
      });
      setSystemVersion(res);
      return res;
    },
    []
  );

  const inspectNetworkConnection = useCallback(async (): Promise<NetworkInspectionResult> => {
    const res = await apiFetch<NetworkInspectionResult>('/api/settings/network-inspect');
    setNetworkInspection(res);
    return res;
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, () => {
      setFirebaseReady(true);
    });

    (async () => {
      try {
        const [me] = await Promise.all([
          apiFetch<{ user: SanitizedUser | null; mfaVerified: boolean }>('/api/auth/me'),
          refreshPackages(),
          refreshNetworkSettings(),
        ]);
        apiFetch<SystemVersionInfo>('/api/settings/system')
          .then((ver) => setSystemVersion(ver))
          .catch(() => {});
        setUser(me.user);
        setMfaVerified(Boolean(me.mfaVerified));
        if (me.user) {
          void refreshBookings();
          void refreshRequirements();
          void refreshAuditLogs();
          if (me.user.role === 'admin' || me.user.role === 'agent') {
            void refreshDbHealth();
          }
        }
      } catch {
        setUser(null);
      } finally {
        setAuthLoading(false);
      }
    })();

    return () => unsubscribe();
  }, [refreshAuditLogs, refreshBookings, refreshDbHealth, refreshNetworkSettings, refreshPackages, refreshRequirements]);

  const register = useCallback(
    async (payload: { fullName: string; email: string; password: string; phone?: string }) => {
      const res = await apiFetch<{ user: SanitizedUser; sessionToken: string }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setStoredToken(res.sessionToken);
      setUser(res.user);
      setMfaVerified(true);
      setMfaChallenge(null);
      await Promise.all([refreshBookings(), refreshRequirements(), refreshAuditLogs(), refreshNetworkSettings()]);
    },
    [refreshAuditLogs, refreshBookings, refreshNetworkSettings, refreshRequirements]
  );

  const login = useCallback(
    async (payload: { email: string; password: string }) => {
      const res = await apiFetch<{
        mfaRequired: boolean;
        challengeToken?: string;
        mfaMethod?: 'none' | 'totp' | 'otp';
        maskedEmail?: string;
        user?: SanitizedUser;
        sessionToken?: string;
      }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      if (res.mfaRequired && res.challengeToken) {
        setMfaChallenge({
          challengeToken: res.challengeToken,
          mfaMethod: res.mfaMethod || 'totp',
          maskedEmail: res.maskedEmail || payload.email,
        });
        return { mfaRequired: true };
      }

      if (res.sessionToken && res.user) {
        setStoredToken(res.sessionToken);
        setUser(res.user);
        setMfaVerified(true);
        setMfaChallenge(null);
        await Promise.all([
          refreshBookings(),
          refreshRequirements(),
          refreshAuditLogs(),
          refreshNetworkSettings(),
        ]);
        if (res.user.role === 'admin' || res.user.role === 'agent') {
          void refreshDbHealth();
        }
      }
      return { mfaRequired: false };
    },
    [refreshAuditLogs, refreshBookings, refreshDbHealth, refreshNetworkSettings, refreshRequirements]
  );

  const loginWithGoogle = useCallback(async () => {
    const credential = await signInWithPopup(auth, googleProvider);
    const idToken = await credential.user.getIdToken();

    const res = await apiFetch<{
      mfaRequired: boolean;
      challengeToken?: string;
      mfaMethod?: 'none' | 'totp' | 'otp';
      maskedEmail?: string;
      user?: SanitizedUser;
      sessionToken?: string;
    }>('/api/auth/firebase-exchange', {
      method: 'POST',
      body: JSON.stringify({ idToken }),
    });

    if (res.mfaRequired && res.challengeToken) {
      setMfaChallenge({
        challengeToken: res.challengeToken,
        mfaMethod: res.mfaMethod || 'totp',
        maskedEmail: res.maskedEmail || credential.user.email || '',
      });
      return { mfaRequired: true };
    }

    if (res.sessionToken && res.user) {
      setStoredToken(res.sessionToken);
      setUser(res.user);
      setMfaVerified(true);
      setMfaChallenge(null);
      await syncFirebaseUserDocs(res.user);
      await Promise.all([
        refreshBookings(),
        refreshRequirements(),
        refreshAuditLogs(),
        refreshNetworkSettings(),
      ]);
      if (res.user.role === 'admin' || res.user.role === 'agent') {
        void refreshDbHealth();
      }
    }
    return { mfaRequired: false };
  }, [refreshAuditLogs, refreshBookings, refreshDbHealth, refreshNetworkSettings, refreshRequirements]);

  const sendChallengeOtp = useCallback(async () => {
    const res = await apiFetch<{
      sent: boolean;
      maskedEmail: string;
      verificationPreviewCode?: string;
    }>('/api/auth/mfa/send-otp', {
      method: 'POST',
      body: JSON.stringify(mfaChallenge ? { challengeToken: mfaChallenge.challengeToken } : {}),
    });
    return {
      maskedEmail: res.maskedEmail,
      verificationPreviewCode: res.verificationPreviewCode,
    };
  }, [mfaChallenge]);

  const verifyMfaChallenge = useCallback(
    async (code: string) => {
      if (!mfaChallenge) {
        throw new Error('No active MFA verification challenge.');
      }
      const res = await apiFetch<{
        verified: boolean;
        method: string;
        user: SanitizedUser;
        sessionToken: string;
      }>('/api/auth/mfa/challenge/verify', {
        method: 'POST',
        body: JSON.stringify({
          challengeToken: mfaChallenge.challengeToken,
          code,
        }),
      });
      setStoredToken(res.sessionToken);
      setUser(res.user);
      setMfaVerified(true);
      setMfaChallenge(null);
      await syncFirebaseUserDocs(res.user);
      await Promise.all([
        refreshBookings(),
        refreshRequirements(),
        refreshAuditLogs(),
        refreshNetworkSettings(),
      ]);
      if (res.user.role === 'admin' || res.user.role === 'agent') {
        void refreshDbHealth();
      }
      return { method: res.method };
    },
    [mfaChallenge, refreshAuditLogs, refreshBookings, refreshDbHealth, refreshNetworkSettings, refreshRequirements]
  );

  const clearMfaChallenge = useCallback(() => {
    setMfaChallenge(null);
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network errors during logout
    }
    try {
      if (auth.currentUser) {
        await signOut(auth);
      }
    } catch {
      // Ignore Firebase sign-out error
    }
    setStoredToken(null);
    setUser(null);
    setMfaVerified(false);
    setMfaChallenge(null);
    setBookings([]);
    setRequirements([]);
    setRequirementStats(null);
    setDbHealth(null);
    setAuditLogs([]);
    setApiKeys([]);
    setSshKeys([]);
    setNetworkSettings(DEFAULT_NETWORK_SETTINGS);
  }, []);

  const startMfaEnrollment = useCallback(async () => {
    return apiFetch<MfaEnrollmentData>('/api/auth/mfa/enroll', {
      method: 'POST',
    });
  }, []);

  const confirmMfaEnrollment = useCallback(
    async (code: string) => {
      const res = await apiFetch<{
        mfaEnabled: boolean;
        recoveryCodes: string[];
        user: SanitizedUser;
        sessionToken: string;
      }>('/api/auth/mfa/confirm-enroll', {
        method: 'POST',
        body: JSON.stringify({ code }),
      });
      setStoredToken(res.sessionToken);
      setUser(res.user);
      setMfaVerified(true);
      await syncFirebaseUserDocs(res.user);
      await refreshAuditLogs();
      return res.recoveryCodes;
    },
    [refreshAuditLogs]
  );

  const regenerateRecoveryCodes = useCallback(async () => {
    const res = await apiFetch<{
      recoveryCodes: string[];
      user: SanitizedUser;
    }>('/api/auth/mfa/regenerate-codes', {
      method: 'POST',
    });
    setUser(res.user);
    await refreshAuditLogs();
    return res.recoveryCodes;
  }, [refreshAuditLogs]);

  const disableMfa = useCallback(
    async (payload: { code?: string; password?: string }) => {
      const res = await apiFetch<{ user: SanitizedUser }>('/api/auth/mfa/disable', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setUser(res.user);
      await syncFirebaseUserDocs(res.user);
      await refreshAuditLogs();
    },
    [refreshAuditLogs]
  );

  const updateProfile = useCallback(
    async (payload: {
      fullName?: string;
      phone?: string;
      preferredCurrency?: 'KES' | 'USD' | 'EUR';
      preferredLanguage?: 'en' | 'sw' | 'fr';
    }) => {
      const res = await apiFetch<{ user: SanitizedUser }>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      setUser(res.user);
      await syncFirebaseUserDocs(res.user);
      await refreshAuditLogs();
    },
    [refreshAuditLogs]
  );

  const changePassword = useCallback(
    async (payload: { currentPassword?: string; newPassword: string }) => {
      const res = await apiFetch<{ updated: boolean; user: SanitizedUser }>('/api/auth/password', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setUser(res.user);
      await refreshAuditLogs();
    },
    [refreshAuditLogs]
  );

  const saveBooking = useCallback(
    async (booking: BookingSubmission): Promise<ServerBookingRecord | null> => {
      try {
        const res = await apiFetch<{ booking: ServerBookingRecord }>('/api/bookings', {
          method: 'POST',
          body: JSON.stringify(booking),
        });
        setBookings((prev) => [res.booking, ...prev.filter((b) => b.id !== res.booking.id)]);

        const fbUser = auth.currentUser;
        if (fbUser && fbUser.emailVerified) {
          try {
            const firestoreDoc: Record<string, unknown> = {
              id: res.booking.id,
              ownerId: fbUser.uid,
              fullName: res.booking.fullName,
              email: res.booking.email,
              phone: res.booking.phone,
              cityId: res.booking.cityId,
              packageId: res.booking.packageId,
              packageName: res.booking.packageName,
              travelDate: res.booking.travelDate,
              guestsCount: res.booking.guestsCount,
              totalAmountKES: res.booking.totalAmountKES,
              depositAmountKES: res.booking.depositAmountKES,
              paymentType: res.booking.paymentType,
              status: res.booking.status,
              revisionCount: 1,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            };
            if (res.booking.mpesaCode) firestoreDoc.mpesaCode = res.booking.mpesaCode;
            if (res.booking.travelerBreakdown) firestoreDoc.travelerBreakdown = res.booking.travelerBreakdown;
            if (res.booking.notes) firestoreDoc.notes = res.booking.notes;
            await setDoc(doc(db, 'bookings', res.booking.id), firestoreDoc);
          } catch {
            // Firestore sync is supplementary; backend DB persists authoritatively
          }
        }
        return res.booking;
      } catch (err) {
        console.warn('Could not sync booking to server:', err);
        return null;
      }
    },
    []
  );

  const updateBooking = useCallback(
    async (bookingId: string, payload: UpdateBookingPayload): Promise<ServerBookingRecord> => {
      const res = await apiFetch<{ booking: ServerBookingRecord }>(
        `/api/bookings/${encodeURIComponent(bookingId)}`,
        {
          method: 'PATCH',
          body: JSON.stringify(payload),
        }
      );
      setBookings((prev) =>
        prev.map((item) => (item.id === bookingId ? res.booking : item))
      );

      const fbUser = auth.currentUser;
      if (fbUser && fbUser.emailVerified) {
        try {
          const bookingRef = doc(db, 'bookings', bookingId);
          const snap = await getDoc(bookingRef);
          if (snap.exists()) {
            const updateFields: Record<string, unknown> = {
              travelDate: res.booking.travelDate,
              guestsCount: res.booking.guestsCount,
              totalAmountKES: res.booking.totalAmountKES,
              depositAmountKES: res.booking.depositAmountKES,
              paymentType: res.booking.paymentType,
              status: res.booking.status,
              revisionCount: (snap.data()?.revisionCount || 1) + 1,
              updatedAt: serverTimestamp(),
            };
            if (res.booking.mpesaCode) updateFields.mpesaCode = res.booking.mpesaCode;
            if (res.booking.notes !== undefined) updateFields.notes = res.booking.notes;
            await updateDoc(bookingRef, updateFields);
          }
        } catch {
          // Non-fatal supplementary Firestore sync
        }
      }

      await refreshAuditLogs();
      return res.booking;
    },
    [refreshAuditLogs]
  );

  const createRequirement = useCallback(
    async (payload: CreateRequirementPayload): Promise<CustomerRequirementItem> => {
      const idempotencyKey =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

      const res = await apiFetch<{ requirement: CustomerRequirementItem }>('/api/requirements', {
        method: 'POST',
        headers: {
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify(payload),
      });

      const created = res.requirement;
      setRequirements((prev) => [created, ...prev.filter((r) => r.id !== created.id)]);

      const fbUser = auth.currentUser;
      if (fbUser && fbUser.emailVerified) {
        try {
          const firestoreReq: Record<string, unknown> = {
            id: created.id,
            ownerId: fbUser.uid,
            customerName: created.customerName.slice(0, 120),
            customerEmail: created.customerEmail.slice(0, 160),
            customerPhone: created.customerPhone.slice(0, 32),
            category: created.category,
            priority: created.priority,
            status: 'submitted',
            destinations: created.destinations.slice(0, 10),
            preferredTravelDate: created.preferredTravelDate,
            durationDays: created.durationDays,
            adults: created.adults,
            children: created.children,
            roomsNeeded: created.roomsNeeded,
            accommodationTier: created.accommodationTier,
            budgetKES: created.budgetKES,
            preferredCurrency: created.preferredCurrency,
            version: 1,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (created.dietaryNeeds.length > 0) {
            firestoreReq.dietaryNeeds = created.dietaryNeeds.slice(0, 10);
          }
          if (created.specialRequirements.length > 0) {
            firestoreReq.specialRequirements = created.specialRequirements.slice(0, 10);
          }
          if (created.notes) {
            firestoreReq.notes = created.notes.slice(0, 1000);
          }
          await setDoc(doc(db, 'customerRequirements', created.id), firestoreReq);
        } catch (fsErr) {
          try {
            handleFirestoreError(fsErr, OperationType.WRITE, `customerRequirements/${created.id}`);
          } catch {
            // Backend database remains authoritative
          }
        }
      }

      await Promise.all([
        refreshRequirements(),
        refreshAuditLogs(),
        user?.role === 'admin' || user?.role === 'agent' ? refreshDbHealth() : Promise.resolve(null),
      ]);
      return created;
    },
    [refreshAuditLogs, refreshDbHealth, refreshRequirements, user?.role]
  );

  const updateRequirement = useCallback(
    async (reqId: string, payload: UpdateRequirementPayload): Promise<CustomerRequirementItem> => {
      const res = await apiFetch<{ requirement: CustomerRequirementItem }>(
        `/api/requirements/${encodeURIComponent(reqId)}`,
        {
          method: 'PATCH',
          body: JSON.stringify(payload),
        }
      );

      const updated = res.requirement;
      setRequirements((prev) => prev.map((item) => (item.id === reqId ? updated : item)));

      const fbUser = auth.currentUser;
      if (fbUser && fbUser.emailVerified) {
        try {
          const reqRef = doc(db, 'customerRequirements', reqId);
          const snap = await getDoc(reqRef);
          if (snap.exists()) {
            const updateFields: Record<string, unknown> = {
              destinations: updated.destinations.slice(0, 10),
              preferredTravelDate: updated.preferredTravelDate,
              durationDays: updated.durationDays,
              adults: updated.adults,
              children: updated.children,
              roomsNeeded: updated.roomsNeeded,
              accommodationTier: updated.accommodationTier,
              budgetKES: updated.budgetKES,
              preferredCurrency: updated.preferredCurrency,
              dietaryNeeds: updated.dietaryNeeds.slice(0, 10),
              specialRequirements: updated.specialRequirements.slice(0, 10),
              notes: (updated.notes || '').slice(0, 1000),
              status: updated.status,
              version: (snap.data()?.version || 1) + 1,
              updatedAt: serverTimestamp(),
            };
            if (user?.role === 'admin') {
              updateFields.priority = updated.priority;
              if (updated.quotedAmountKES !== undefined) {
                updateFields.quotedAmountKES = updated.quotedAmountKES;
              }
              if (updated.quotedNotes !== undefined) {
                updateFields.quotedNotes = updated.quotedNotes.slice(0, 800);
              }
              if (updated.assignedAgentName !== undefined) {
                updateFields.assignedAgentName = updated.assignedAgentName.slice(0, 100);
              }
            }
            await updateDoc(reqRef, updateFields);
          }
        } catch {
          // Non-fatal supplementary Firestore sync
        }
      }

      await Promise.all([
        refreshRequirements(),
        refreshAuditLogs(),
        user?.role === 'admin' || user?.role === 'agent' ? refreshDbHealth() : Promise.resolve(null),
      ]);
      return updated;
    },
    [refreshAuditLogs, refreshDbHealth, refreshRequirements, user?.role]
  );

  const deleteRequirement = useCallback(
    async (reqId: string) => {
      await apiFetch<{ deleted: boolean; id: string }>(
        `/api/requirements/${encodeURIComponent(reqId)}`,
        { method: 'DELETE' }
      );
      setRequirements((prev) => prev.filter((item) => item.id !== reqId));

      const fbUser = auth.currentUser;
      if (fbUser && fbUser.emailVerified && user?.role === 'admin') {
        try {
          await deleteDoc(doc(db, 'customerRequirements', reqId));
        } catch {
          // Ignore if Firestore doc wasn't synced
        }
      }

      await Promise.all([refreshRequirements(), refreshAuditLogs(), refreshDbHealth()]);
    },
    [refreshAuditLogs, refreshDbHealth, refreshRequirements, user?.role]
  );

  const createDbSnapshot = useCallback(
    async (reason = 'admin-backup') => {
      const res = await apiFetch<{
        snapshot: { fileName: string; sizeBytes: number; createdAt: string };
        health: DatabaseHealthReport;
      }>('/api/database/snapshot', {
        method: 'POST',
        body: JSON.stringify({ reason }),
      });
      setDbHealth(res.health);
      await refreshAuditLogs();
      return res.snapshot;
    },
    [refreshAuditLogs]
  );

  const updatePackage = useCallback(
    async (packageId: string, payload: UpdatePackagePayload) => {
      const res = await apiFetch<{
        override: TourPackageOverrideRecord;
        overrides: Record<string, TourPackageOverrideRecord>;
      }>(`/api/packages/${encodeURIComponent(packageId)}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      setPackageOverrides(res.overrides || {});

      const fbUser = auth.currentUser;
      if (fbUser && fbUser.emailVerified && user?.role === 'admin' && res.override) {
        try {
          const fsPayload: Record<string, unknown> = {
            id: packageId,
            title: res.override.title || packageId,
            pricePerPersonKES: res.override.pricePerPersonKES || 30000,
            durationDays: res.override.durationDays || 3,
            description: res.override.description || 'Updated SafariQuest tour package.',
            updatedBy: fbUser.uid,
            updatedAt: serverTimestamp(),
          };
          if (res.override.fixedUsdPrice !== undefined) fsPayload.fixedUsdPrice = res.override.fixedUsdPrice;
          if (res.override.fixedEurPrice !== undefined) fsPayload.fixedEurPrice = res.override.fixedEurPrice;
          if (res.override.nightsCount !== undefined) fsPayload.nightsCount = res.override.nightsCount;
          if (res.override.mealPlan) fsPayload.mealPlan = res.override.mealPlan;
          if (res.override.badge) fsPayload.badge = res.override.badge;
          if (typeof res.override.featured === 'boolean') fsPayload.featured = res.override.featured;
          await setDoc(doc(db, 'tourPackages', packageId), fsPayload);
        } catch {
          // Non-fatal Firestore sync
        }
      }

      await refreshAuditLogs();
    },
    [refreshAuditLogs, user?.role]
  );

  const resetPackage = useCallback(
    async (packageId: string) => {
      const res = await apiFetch<{ overrides: Record<string, TourPackageOverrideRecord> }>(
        `/api/packages/${encodeURIComponent(packageId)}/reset`,
        {
          method: 'POST',
        }
      );
      setPackageOverrides(res.overrides || {});

      const fbUser = auth.currentUser;
      if (fbUser && fbUser.emailVerified && user?.role === 'admin') {
        try {
          await deleteDoc(doc(db, 'tourPackages', packageId));
        } catch {
          // Ignore if doc absent
        }
      }

      await refreshAuditLogs();
    },
    [refreshAuditLogs, user?.role]
  );

  const applyPackageOverrides = useCallback(
    (packages: TourPackage[]): TourPackage[] => {
      return packages.map((pkg) => {
        const override = packageOverrides[pkg.id];
        if (!override) return pkg;
        return {
          ...pkg,
          title: override.title ?? pkg.title,
          pricePerPersonKES: override.pricePerPersonKES ?? pkg.pricePerPersonKES,
          fixedUsdPrice:
            override.fixedUsdPrice !== undefined ? override.fixedUsdPrice : pkg.fixedUsdPrice,
          fixedEurPrice:
            override.fixedEurPrice !== undefined ? override.fixedEurPrice : pkg.fixedEurPrice,
          durationDays: override.durationDays ?? pkg.durationDays,
          nightsCount: override.nightsCount ?? pkg.nightsCount,
          mealPlan: override.mealPlan !== undefined ? override.mealPlan : pkg.mealPlan,
          badge: override.badge !== undefined ? override.badge : pkg.badge,
          description: override.description ?? pkg.description,
          featured: typeof override.featured === 'boolean' ? override.featured : pkg.featured,
        };
      });
    },
    [packageOverrides]
  );

  const fetchSecurityStatus = useCallback(async () => {
    const res = await apiFetch<EndpointSecurityStatus>('/api/security/status');
    setSecurityStatus(res);
    return res;
  }, []);

  const listApiKeys = useCallback(async () => {
    const res = await apiFetch<{ apiKeys: ApiKeySummary[] }>('/api/security/api-keys');
    setApiKeys(res.apiKeys || []);
    return res.apiKeys || [];
  }, []);

  const createApiKey = useCallback(
    async (payload: {
      label: string;
      scopes: ApiKeyScope[];
      expiresInDays: number | null;
      requireHmacSignature: boolean;
      allowedOrigin?: string;
    }) => {
      const res = await apiFetch<{ apiKey: ApiKeySummary; plaintextKey: string }>(
        '/api/security/api-keys',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );
      setApiKeys((prev) => [res.apiKey, ...prev]);
      await refreshAuditLogs();
      return res;
    },
    [refreshAuditLogs]
  );

  const rotateApiKey = useCallback(
    async (keyId: string) => {
      const res = await apiFetch<{ apiKey: ApiKeySummary; plaintextKey: string }>(
        `/api/security/api-keys/${encodeURIComponent(keyId)}/rotate`,
        { method: 'POST' }
      );
      setApiKeys((prev) => prev.map((k) => (k.id === keyId ? res.apiKey : k)));
      await refreshAuditLogs();
      return res;
    },
    [refreshAuditLogs]
  );

  const revokeApiKey = useCallback(
    async (keyId: string) => {
      const res = await apiFetch<{ apiKey: ApiKeySummary }>(
        `/api/security/api-keys/${encodeURIComponent(keyId)}`,
        { method: 'DELETE' }
      );
      setApiKeys((prev) => prev.map((k) => (k.id === keyId ? res.apiKey : k)));
      await refreshAuditLogs();
    },
    [refreshAuditLogs]
  );

  const listSshKeys = useCallback(async () => {
    const res = await apiFetch<{ sshKeys: SshKeySummary[] }>('/api/security/ssh/keys');
    setSshKeys(res.sshKeys || []);
    return res.sshKeys || [];
  }, []);

  const generateSshKey = useCallback(
    async (label: string) => {
      let channel = null;
      try {
        channel = await establishE2eeChannel();
      } catch {
        channel = null;
      }

      const res = await apiFetch<{
        sshKey: SshKeySummary;
        privateKeyPem?: string;
        publicKeyLine: string;
        fingerprint: string;
        encryptedEnvelope?: ClientEncryptedEnvelope;
      }>('/api/security/ssh/keys/generate', {
        method: 'POST',
        body: JSON.stringify({
          label,
          channelId: channel?.channelId,
        }),
      });

      let privateKeyPem = res.privateKeyPem || '';
      let encryptedTransport = false;
      if (channel && res.encryptedEnvelope) {
        const decrypted = await decryptEnvelope<{ privateKeyPem: string }>(
          channel,
          res.encryptedEnvelope
        );
        privateKeyPem = decrypted.privateKeyPem;
        encryptedTransport = true;
      }

      setSshKeys((prev) => [res.sshKey, ...prev]);
      await refreshAuditLogs();
      return {
        sshKey: res.sshKey,
        privateKeyPem,
        publicKeyLine: res.publicKeyLine,
        fingerprint: res.fingerprint,
        encryptedTransport,
      };
    },
    [refreshAuditLogs]
  );

  const registerSshKey = useCallback(
    async (payload: { label: string; publicKey: string }) => {
      const res = await apiFetch<{ sshKey: SshKeySummary }>('/api/security/ssh/keys', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setSshKeys((prev) => [res.sshKey, ...prev]);
      await refreshAuditLogs();
      return res.sshKey;
    },
    [refreshAuditLogs]
  );

  const deleteSshKey = useCallback(
    async (keyId: string) => {
      await apiFetch<{ deleted: boolean; id: string }>(
        `/api/security/ssh/keys/${encodeURIComponent(keyId)}`,
        { method: 'DELETE' }
      );
      setSshKeys((prev) => prev.filter((k) => k.id !== keyId));
      await refreshAuditLogs();
    },
    [refreshAuditLogs]
  );

  const requestSshChallenge = useCallback(
    async (payload: { emailOrFingerprint?: string; keyId?: string }) => {
      return apiFetch<{
        challengeId: string;
        challengeText: string;
        fingerprint: string;
        algorithm: 'ssh-ed25519' | 'ssh-rsa';
        expiresAt: string;
      }>('/api/security/ssh/challenge', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    []
  );

  const verifySshChallenge = useCallback(
    async (payload: { challengeId: string; signatureBase64: string; testOnly?: boolean }) => {
      const res = await apiFetch<{
        verified: boolean;
        mfaRequired?: boolean;
        challengeToken?: string;
        mfaMethod?: 'none' | 'totp' | 'otp';
        maskedEmail?: string;
        user?: SanitizedUser;
        sessionToken?: string;
        sshKey?: SshKeySummary;
      }>('/api/security/ssh/verify', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      if (payload.testOnly) {
        if (res.sshKey) {
          setSshKeys((prev) => prev.map((k) => (k.id === res.sshKey!.id ? res.sshKey! : k)));
        }
        await refreshAuditLogs();
        return { verified: true, sshKey: res.sshKey };
      }

      if (res.mfaRequired && res.challengeToken) {
        setMfaChallenge({
          challengeToken: res.challengeToken,
          mfaMethod: res.mfaMethod || 'totp',
          maskedEmail: res.maskedEmail || '',
        });
        return { verified: true, mfaRequired: true };
      }

      if (res.sessionToken && res.user) {
        setStoredToken(res.sessionToken);
        setUser(res.user);
        setMfaVerified(true);
        setMfaChallenge(null);
        await Promise.all([
          refreshBookings(),
          refreshRequirements(),
          refreshAuditLogs(),
          listSshKeys(),
          listApiKeys(),
        ]);
        if (res.user.role === 'admin' || res.user.role === 'agent') {
          void refreshDbHealth();
        }
      }
      return { verified: true, mfaRequired: false, sshKey: res.sshKey };
    },
    [listApiKeys, listSshKeys, refreshAuditLogs, refreshBookings, refreshDbHealth, refreshRequirements]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      mfaVerified,
      authLoading,
      firebaseReady,
      mfaChallenge,
      bookings,
      bookingsLoading,
      requirements,
      requirementStats,
      requirementsLoading,
      dbHealth,
      packageOverrides,
      auditLogs,
      register,
      login,
      loginWithGoogle,
      sendChallengeOtp,
      verifyMfaChallenge,
      clearMfaChallenge,
      logout,
      startMfaEnrollment,
      confirmMfaEnrollment,
      regenerateRecoveryCodes,
      disableMfa,
      updateProfile,
      changePassword,
      refreshBookings,
      saveBooking,
      updateBooking,
      refreshRequirements,
      createRequirement,
      updateRequirement,
      deleteRequirement,
      refreshDbHealth,
      createDbSnapshot,
      refreshPackages,
      updatePackage,
      resetPackage,
      refreshAuditLogs,
      applyPackageOverrides,
      securityStatus,
      apiKeys,
      sshKeys,
      fetchSecurityStatus,
      listApiKeys,
      createApiKey,
      rotateApiKey,
      revokeApiKey,
      listSshKeys,
      generateSshKey,
      registerSshKey,
      deleteSshKey,
      requestSshChallenge,
      verifySshChallenge,
      networkSettings,
      systemVersion,
      networkInspection,
      refreshNetworkSettings,
      updateNetworkSettings,
      checkAppUpdates,
      inspectNetworkConnection,
    }),
    [
      apiKeys,
      applyPackageOverrides,
      auditLogs,
      authLoading,
      bookings,
      bookingsLoading,
      changePassword,
      checkAppUpdates,
      clearMfaChallenge,
      confirmMfaEnrollment,
      createApiKey,
      createDbSnapshot,
      createRequirement,
      dbHealth,
      deleteRequirement,
      deleteSshKey,
      disableMfa,
      fetchSecurityStatus,
      firebaseReady,
      generateSshKey,
      inspectNetworkConnection,
      listApiKeys,
      listSshKeys,
      login,
      loginWithGoogle,
      logout,
      mfaChallenge,
      mfaVerified,
      networkInspection,
      networkSettings,
      packageOverrides,
      refreshAuditLogs,
      refreshBookings,
      refreshDbHealth,
      refreshNetworkSettings,
      refreshPackages,
      refreshRequirements,
      regenerateRecoveryCodes,
      register,
      registerSshKey,
      requestSshChallenge,
      requirementStats,
      requirements,
      requirementsLoading,
      resetPackage,
      revokeApiKey,
      rotateApiKey,
      saveBooking,
      securityStatus,
      sendChallengeOtp,
      sshKeys,
      startMfaEnrollment,
      systemVersion,
      updateBooking,
      updateNetworkSettings,
      updatePackage,
      updateProfile,
      updateRequirement,
      user,
      verifyMfaChallenge,
      verifySshChallenge,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider');
  }
  return ctx;
}
