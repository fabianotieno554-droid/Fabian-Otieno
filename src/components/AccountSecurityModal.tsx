import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  ShieldCheck,
  ShieldAlert,
  Lock,
  KeyRound,
  QrCode,
  Copy,
  Check,
  Calendar,
  Users,
  Edit3,
  History,
  FileText,
  LogOut,
  RefreshCw,
  Sliders,
  AlertCircle,
  CheckCircle2,
  UserCheck,
  Mail,
  Bell,
  Terminal,
  Cpu,
  Key,
  Trash2,
  RotateCw,
  Download,
  Plus,
  ClipboardList,
  Database,
  Search,
  Sparkles,
  Utensils,
  HeartHandshake,
  Save,
} from 'lucide-react';
import { useAuth, MfaEnrollmentData } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import { useCurrency } from '../context/CurrencyContext';
import { useLanguage } from '../context/LanguageContext';
import { TOUR_PACKAGES, SIDE_SCROLL_PACKAGES } from '../data/toursData';
import {
  AccommodationTier,
  ApiKeyScope,
  BookingSubmission,
  CustomerRequirementItem,
  NotificationCategory,
  RequirementCategory,
  RequirementPriority,
  RequirementStatus,
  ServerBookingRecord,
  TourPackage,
} from '../types/tour';
import {
  E2eeVerificationResult,
  runEncryptedHandshakeAndVerify,
  signSshChallengeWithPrivateKeyPem,
} from '../utils/endpointCrypto';

export type AccountSecurityTab =
  | 'security'
  | 'requirements'
  | 'crypto'
  | 'bookings'
  | 'packages'
  | 'audit';

interface AccountSecurityModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenReceipt: (booking: BookingSubmission) => void;
  initialTab?: AccountSecurityTab;
}

type ModalTab = AccountSecurityTab;

const DESTINATION_OPTIONS = [
  'Nairobi',
  'Maasai Mara',
  'Mombasa & Diani',
  'Tsavo',
  'Amboseli',
  'Mt. Kenya',
  'Cape Town',
  'Zanzibar',
  'Dubai',
  'Miami',
  'Tokyo',
];

const DIETARY_OPTIONS = ['Halal', 'Vegetarian', 'Vegan', 'Gluten-Free', 'Kosher', 'Kids Menu'];

const SPECIAL_REQ_OPTIONS = [
  'Wheelchair Accessible 4x4',
  'Private Multi-Lingual Guide',
  'VIP Airport Transfer',
  'Honeymoon Setup',
  'Interconnecting Rooms',
  'Baby Car Seat',
  'Photo/Drone Permit',
];

const TIER_OPTIONS: AccommodationTier[] = [
  'Luxury Lodge',
  'Tented Camp',
  'Beach Resort',
  'Boutique Hotel',
  'Budget Comfort',
];

const CATEGORY_LABELS: Record<RequirementCategory, string> = {
  custom_safari: 'Custom Multi-Park Safari',
  group_event: 'Group / Family Event',
  airport_vip: 'VIP Airport & Concierge',
  visa_assistance: 'Visa & Flight Desk',
  honeymoon: 'Honeymoon & Anniversary',
  corporate_retreat: 'Corporate Retreat',
  special_assistance: 'Accessibility & Medical Care',
};

export const AccountSecurityModal: React.FC<AccountSecurityModalProps> = ({
  isOpen,
  onClose,
  onOpenReceipt,
  initialTab,
}) => {
  const {
    user,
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
    updateBooking,
    refreshRequirements,
    createRequirement,
    updateRequirement,
    deleteRequirement,
    refreshDbHealth,
    createDbSnapshot,
    updatePackage,
    resetPackage,
    refreshAuditLogs,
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
  } = useAuth();
  const { broadcastAdminNotification } = useNotifications();

  const { setCurrentCurrency } = useCurrency();
  const { setLanguage } = useLanguage();

  const [authMode, setAuthMode] = useState<'login' | 'register' | 'ssh'>('login');
  const [activeTab, setActiveTab] = useState<ModalTab>(initialTab || 'security');

  useEffect(() => {
    if (isOpen && initialTab) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Auth form fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');

  // MFA challenge fields
  const [challengeCode, setChallengeCode] = useState('');
  const [otpPreviewInfo, setOtpPreviewInfo] = useState<{
    maskedEmail: string;
    code?: string;
  } | null>(null);

  // MFA enrollment state
  const [enrollmentData, setEnrollmentData] = useState<MfaEnrollmentData | null>(null);
  const [enrollConfirmCode, setEnrollConfirmCode] = useState('');
  const [freshRecoveryCodes, setFreshRecoveryCodes] = useState<string[] | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [copiedCodes, setCopiedCodes] = useState(false);
  const [disableMfaCode, setDisableMfaCode] = useState('');
  const [disableMfaPassword, setDisableMfaPassword] = useState('');
  const [showDisableMfaForm, setShowDisableMfaForm] = useState(false);

  // Profile & password update state
  const [profileName, setProfileName] = useState('');
  const [profilePhone, setProfilePhone] = useState('');
  const [profileCurrency, setProfileCurrency] = useState<'KES' | 'USD' | 'EUR'>('KES');
  const [profileLanguage, setProfileLanguage] = useState<'en' | 'sw' | 'fr'>('en');
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');

  // Booking update state
  const [editingBookingId, setEditingBookingId] = useState<string | null>(null);
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);
  const [editTravelDate, setEditTravelDate] = useState('');
  const [editGuestsCount, setEditGuestsCount] = useState(2);
  const [editPaymentType, setEditPaymentType] = useState<'full' | 'deposit'>('deposit');
  const [editMpesaCode, setEditMpesaCode] = useState('');
  const [editNotes, setEditNotes] = useState('');

  // Admin package editor state
  const allBasePackages = useMemo<TourPackage[]>(() => {
    const map = new Map<string, TourPackage>();
    [...TOUR_PACKAGES, ...SIDE_SCROLL_PACKAGES].forEach((p) => {
      if (!map.has(p.id)) map.set(p.id, p);
    });
    return Array.from(map.values());
  }, []);

  const [selectedEditPkgId, setSelectedEditPkgId] = useState<string>(
    allBasePackages[0]?.id || 'pkg-nbo-day'
  );
  const [pkgTitle, setPkgTitle] = useState('');
  const [pkgKes, setPkgKes] = useState('');
  const [pkgUsd, setPkgUsd] = useState('');
  const [pkgEur, setPkgEur] = useState('');
  const [pkgDays, setPkgDays] = useState('3');
  const [pkgNights, setPkgNights] = useState('2');
  const [pkgMealPlan, setPkgMealPlan] = useState('');
  const [pkgBadge, setPkgBadge] = useState('');
  const [pkgDesc, setPkgDesc] = useState('');
  const [pkgFeatured, setPkgFeatured] = useState(false);

  // Admin real-time push broadcast state
  const [pushCategory, setPushCategory] = useState<NotificationCategory>('special_offer');
  const [pushTitle, setPushTitle] = useState('');
  const [pushBody, setPushBody] = useState('');
  const [pushBadge, setPushBadge] = useState('Special Offer');

  // 512-bit API Keys, SSH & Endpoint Encryption Vault state
  const [e2eeTestResult, setE2eeTestResult] = useState<E2eeVerificationResult | null>(null);
  const [newApiKeyLabel, setNewApiKeyLabel] = useState('');
  const [newApiKeyScopes, setNewApiKeyScopes] = useState<ApiKeyScope[]>([
    'packages:read',
    'bookings:read',
    'bookings:write',
    'security:e2ee',
  ]);
  const [newApiKeyRequireHmac, setNewApiKeyRequireHmac] = useState(true);
  const [newApiKeyExpiryDays, setNewApiKeyExpiryDays] = useState<string>('90');
  const [newApiKeyOrigin, setNewApiKeyOrigin] = useState('');
  const [revealedPlainApiKey, setRevealedPlainApiKey] = useState<string | null>(null);
  const [copiedApiKey, setCopiedApiKey] = useState(false);

  const [newSshLabel, setNewSshLabel] = useState('');
  const [newSshPublicKey, setNewSshPublicKey] = useState('');
  const [generatedSshBundle, setGeneratedSshBundle] = useState<{
    privateKeyPem: string;
    publicKeyLine: string;
    fingerprint: string;
    encryptedTransport: boolean;
  } | null>(null);
  const [copiedSshPriv, setCopiedSshPriv] = useState(false);

  // Unauthenticated SSH challenge login state
  const [sshLoginLookup, setSshLoginLookup] = useState('');
  const [sshChallengeData, setSshChallengeData] = useState<{
    challengeId: string;
    challengeText: string;
    fingerprint: string;
    algorithm: 'ssh-ed25519' | 'ssh-rsa';
  } | null>(null);
  const [sshPrivateKeyInput, setSshPrivateKeyInput] = useState('');
  const [sshSignatureInput, setSshSignatureInput] = useState('');

  // Authenticated quick SSH verification test drawer
  const [testingSshKeyId, setTestingSshKeyId] = useState<string | null>(null);
  const [testingSshPem, setTestingSshPem] = useState('');

  // Multi-Customer Requirements & Database Manager state
  const [reqFilterSearch, setReqFilterSearch] = useState('');
  const [reqFilterStatus, setReqFilterStatus] = useState('');
  const [reqFilterPriority, setReqFilterPriority] = useState('');
  const [reqFilterCategory, setReqFilterCategory] = useState('');
  const [showNewReqForm, setShowNewReqForm] = useState(false);

  const [reqCustomerName, setReqCustomerName] = useState('');
  const [reqCustomerEmail, setReqCustomerEmail] = useState('');
  const [reqCustomerPhone, setReqCustomerPhone] = useState('');
  const [reqCategory, setReqCategory] = useState<RequirementCategory>('custom_safari');
  const [reqPriority, setReqPriority] = useState<RequirementPriority>('standard');
  const [reqDestinations, setReqDestinations] = useState<string[]>(['Maasai Mara']);
  const [reqTravelDate, setReqTravelDate] = useState(
    new Date(Date.now() + 21 * 86400 * 1000).toISOString().slice(0, 10)
  );
  const [reqDurationDays, setReqDurationDays] = useState(5);
  const [reqAdults, setReqAdults] = useState(2);
  const [reqChildren, setReqChildren] = useState(0);
  const [reqRoomsNeeded, setReqRoomsNeeded] = useState(1);
  const [reqTier, setReqTier] = useState<AccommodationTier>('Luxury Lodge');
  const [reqBudgetKES, setReqBudgetKES] = useState(160000);
  const [reqCurrency, setReqCurrency] = useState<'KES' | 'USD' | 'EUR'>('KES');
  const [reqDietary, setReqDietary] = useState<string[]>([]);
  const [reqSpecial, setReqSpecial] = useState<string[]>([]);
  const [reqNotes, setReqNotes] = useState('');

  const [editingReqId, setEditingReqId] = useState<string | null>(null);
  const [expandedReqHistoryId, setExpandedReqHistoryId] = useState<string | null>(null);
  const [editReqExpectedVersion, setEditReqExpectedVersion] = useState(1);
  const [editReqTravelDate, setEditReqTravelDate] = useState('');
  const [editReqDurationDays, setEditReqDurationDays] = useState(4);
  const [editReqAdults, setEditReqAdults] = useState(2);
  const [editReqChildren, setEditReqChildren] = useState(0);
  const [editReqRooms, setEditReqRooms] = useState(1);
  const [editReqTier, setEditReqTier] = useState<AccommodationTier>('Luxury Lodge');
  const [editReqBudgetKES, setEditReqBudgetKES] = useState(120000);
  const [editReqDestinations, setEditReqDestinations] = useState<string[]>([]);
  const [editReqDietary, setEditReqDietary] = useState<string[]>([]);
  const [editReqSpecial, setEditReqSpecial] = useState<string[]>([]);
  const [editReqNotes, setEditReqNotes] = useState('');
  const [editReqStatus, setEditReqStatus] = useState<RequirementStatus>('submitted');
  const [editReqPriority, setEditReqPriority] = useState<RequirementPriority>('standard');
  const [editReqQuotedKES, setEditReqQuotedKES] = useState('');
  const [editReqQuotedNotes, setEditReqQuotedNotes] = useState('');
  const [editReqAgentName, setEditReqAgentName] = useState('');
  const [editReqStaffNotes, setEditReqStaffNotes] = useState('');

  useEffect(() => {
    if (user) {
      setProfileName(user.fullName);
      setProfilePhone(user.phone);
      setProfileCurrency(user.preferredCurrency);
      setProfileLanguage(user.preferredLanguage);
      setReqCustomerName((prev) => prev || user.fullName);
      setReqCustomerEmail((prev) => prev || user.email);
      setReqCustomerPhone((prev) => prev || user.phone);
      setReqCurrency(user.preferredCurrency);
    }
  }, [user]);

  useEffect(() => {
    const base = allBasePackages.find((p) => p.id === selectedEditPkgId);
    if (!base) return;
    const ov = packageOverrides[base.id];
    setPkgTitle(ov?.title ?? base.title);
    setPkgKes(String(ov?.pricePerPersonKES ?? base.pricePerPersonKES));
    const effUsd = ov?.fixedUsdPrice !== undefined ? ov.fixedUsdPrice : base.fixedUsdPrice;
    const effEur = ov?.fixedEurPrice !== undefined ? ov.fixedEurPrice : base.fixedEurPrice;
    setPkgUsd(effUsd !== undefined ? String(effUsd) : '');
    setPkgEur(effEur !== undefined ? String(effEur) : '');
    setPkgDays(String(ov?.durationDays ?? base.durationDays));
    setPkgNights(String(ov?.nightsCount ?? base.nightsCount ?? Math.max(0, base.durationDays - 1)));
    setPkgMealPlan(ov?.mealPlan ?? base.mealPlan ?? '');
    setPkgBadge(ov?.badge ?? base.badge ?? '');
    setPkgDesc(ov?.description ?? base.description);
    setPkgFeatured(typeof ov?.featured === 'boolean' ? ov.featured : Boolean(base.featured));
  }, [selectedEditPkgId, packageOverrides, allBasePackages]);

  useEffect(() => {
    if (isOpen) {
      setErrorMsg(null);
      setSuccessMsg(null);
      void fetchSecurityStatus().catch(() => {});
      if (user) {
        void refreshBookings();
        void refreshRequirements();
        void refreshAuditLogs();
        void listApiKeys().catch(() => {});
        void listSshKeys().catch(() => {});
        if (user.role === 'admin' || user.role === 'agent') {
          void refreshDbHealth();
        }
      }
    }
  }, [
    isOpen,
    user,
    refreshBookings,
    refreshRequirements,
    refreshDbHealth,
    refreshAuditLogs,
    fetchSecurityStatus,
    listApiKeys,
    listSshKeys,
  ]);

  if (!isOpen) return null;

  const clearFeedback = () => {
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    setBusy(true);
    try {
      if (authMode === 'register') {
        await register({ fullName, email, password, phone });
        setSuccessMsg('Account created and authenticated. Enable 2FA below for maximum protection.');
      } else {
        const res = await login({ email, password });
        if (res.mfaRequired) {
          setSuccessMsg('Password verified. Complete the second verification factor to sign in.');
        } else {
          setSuccessMsg('Signed in successfully.');
        }
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleLogin = async () => {
    clearFeedback();
    setBusy(true);
    try {
      const res = await loginWithGoogle();
      if (res.mfaRequired) {
        setSuccessMsg('Google identity verified. Enter your second-factor verification code.');
      } else {
        setSuccessMsg('Signed in with Google.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Google Sign-In was cancelled or failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSendChallengeOtp = async () => {
    clearFeedback();
    setBusy(true);
    try {
      const res = await sendChallengeOtp();
      setOtpPreviewInfo({
        maskedEmail: res.maskedEmail,
        code: res.verificationPreviewCode,
      });
      setSuccessMsg(`One-time 6-digit code prepared for ${res.maskedEmail}.`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to dispatch verification code.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    setBusy(true);
    try {
      const res = await verifyMfaChallenge(challengeCode);
      setChallengeCode('');
      setOtpPreviewInfo(null);
      setSuccessMsg(`2FA verified via ${res.method.toUpperCase()}. Welcome back!`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Invalid verification code.');
    } finally {
      setBusy(false);
    }
  };

  const handleStartEnrollMfa = async () => {
    clearFeedback();
    setBusy(true);
    try {
      const data = await startMfaEnrollment();
      setEnrollmentData(data);
      setEnrollConfirmCode('');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to start MFA enrollment.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmEnrollMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    setBusy(true);
    try {
      const codes = await confirmMfaEnrollment(enrollConfirmCode);
      setFreshRecoveryCodes(codes);
      setEnrollmentData(null);
      setEnrollConfirmCode('');
      setSuccessMsg('Two-Factor Authentication is now active! Save your single-use recovery codes below.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Verification code did not match.');
    } finally {
      setBusy(false);
    }
  };

  const handleRotateCodes = async () => {
    clearFeedback();
    setBusy(true);
    try {
      const codes = await regenerateRecoveryCodes();
      setFreshRecoveryCodes(codes);
      setSuccessMsg('Generated 8 fresh single-use backup recovery codes. Previous codes are now void.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to rotate recovery codes.');
    } finally {
      setBusy(false);
    }
  };

  const handleDisableMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    setBusy(true);
    try {
      await disableMfa({
        code: disableMfaCode.trim() || undefined,
        password: disableMfaPassword || undefined,
      });
      setShowDisableMfaForm(false);
      setDisableMfaCode('');
      setDisableMfaPassword('');
      setFreshRecoveryCodes(null);
      setSuccessMsg('Multi-Factor Authentication has been disabled.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not disable MFA.');
    } finally {
      setBusy(false);
    }
  };

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    setBusy(true);
    try {
      await updateProfile({
        fullName: profileName,
        phone: profilePhone,
        preferredCurrency: profileCurrency,
        preferredLanguage: profileLanguage,
      });
      setCurrentCurrency(profileCurrency);
      setLanguage(profileLanguage);
      setSuccessMsg('Profile details and preferences updated securely.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Profile update failed.');
    } finally {
      setBusy(false);
    }
  };

  const handlePasswordSave = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    setBusy(true);
    try {
      await changePassword({
        currentPassword: currentPwd || undefined,
        newPassword: newPwd,
      });
      setCurrentPwd('');
      setNewPwd('');
      setSuccessMsg('Account password updated securely.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Password update failed.');
    } finally {
      setBusy(false);
    }
  };

  const startEditingBooking = (b: ServerBookingRecord) => {
    setEditingBookingId(b.id);
    setEditTravelDate(b.travelDate);
    setEditGuestsCount(b.guestsCount);
    setEditPaymentType(b.paymentType);
    setEditMpesaCode(b.mpesaCode || '');
    setEditNotes(b.notes || '');
    clearFeedback();
  };

  const handleSaveBookingUpdate = async (b: ServerBookingRecord) => {
    clearFeedback();
    setBusy(true);
    try {
      const updated = await updateBooking(b.id, {
        travelDate: editTravelDate,
        guestsCount: editGuestsCount,
        paymentType: editPaymentType,
        mpesaCode: editMpesaCode.trim() || undefined,
        notes: editNotes,
      });
      setEditingBookingId(null);
      setSuccessMsg(`Booking ${updated.id} updated to Rev #${updated.revisionCount}.`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not update booking.');
    } finally {
      setBusy(false);
    }
  };

  const handleCancelBooking = async (b: ServerBookingRecord) => {
    clearFeedback();
    setBusy(true);
    try {
      const updated = await updateBooking(b.id, { status: 'cancelled' });
      setEditingBookingId(null);
      setSuccessMsg(`Booking ${updated.id} marked as cancelled (Rev #${updated.revisionCount}).`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to cancel booking.');
    } finally {
      setBusy(false);
    }
  };

  const handleSavePackageUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    setBusy(true);
    try {
      await updatePackage(selectedEditPkgId, {
        title: pkgTitle,
        pricePerPersonKES: Number(pkgKes),
        fixedUsdPrice: pkgUsd.trim() ? Number(pkgUsd) : null,
        fixedEurPrice: pkgEur.trim() ? Number(pkgEur) : null,
        durationDays: Number(pkgDays),
        nightsCount: Number(pkgNights),
        mealPlan: pkgMealPlan,
        badge: pkgBadge,
        description: pkgDesc,
        featured: pkgFeatured,
      });
      setSuccessMsg(`Live package "${pkgTitle}" updated across the catalog.`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Package update failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleResetPackageOverride = async () => {
    clearFeedback();
    setBusy(true);
    try {
      await resetPackage(selectedEditPkgId);
      setSuccessMsg('Package restored to default catalog specification.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Reset failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleBroadcastPushAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    setBusy(true);
    try {
      const result = await broadcastAdminNotification({
        category: pushCategory,
        title: pushTitle,
        body: pushBody,
        packageId: selectedEditPkgId,
        badge: pushBadge,
      });
      setPushTitle('');
      setPushBody('');
      setSuccessMsg(
        `Push alert "${result.notification.title}" broadcast live (${result.delivered} subscribed browser push endpoints + live tabs).`
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to dispatch broadcast notification.');
    } finally {
      setBusy(false);
    }
  };

  const handleRunE2eeVerification = async () => {
    clearFeedback();
    setBusy(true);
    try {
      const result = await runEncryptedHandshakeAndVerify(
        `SafariQuest E2EE Integrity Probe (${new Date().toISOString()})`
      );
      setE2eeTestResult(result);
      await fetchSecurityStatus();
      setSuccessMsg(
        `Verified end-to-end encrypted channel ${result.channelId} (${result.algorithm}) against server SSH host ${result.hostSshFingerprint}.`
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Encrypted endpoint verification failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleApiScope = (scope: ApiKeyScope) => {
    setNewApiKeyScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]
    );
  };

  const handleCreateApiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    setBusy(true);
    try {
      const res = await createApiKey({
        label: newApiKeyLabel,
        scopes: newApiKeyScopes.length > 0 ? newApiKeyScopes : ['packages:read'],
        expiresInDays: newApiKeyExpiryDays === 'never' ? null : Number(newApiKeyExpiryDays),
        requireHmacSignature: newApiKeyRequireHmac,
        allowedOrigin: newApiKeyOrigin.trim() || undefined,
      });
      setRevealedPlainApiKey(res.plaintextKey);
      setNewApiKeyLabel('');
      setNewApiKeyOrigin('');
      setSuccessMsg(
        `Issued 512-bit (64-byte) API key "${res.apiKey.label}". Copy it now — it will never be displayed again.`
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to issue API key.');
    } finally {
      setBusy(false);
    }
  };

  const handleRotateApiKey = async (keyId: string) => {
    clearFeedback();
    setBusy(true);
    try {
      const res = await rotateApiKey(keyId);
      setRevealedPlainApiKey(res.plaintextKey);
      setSuccessMsg(
        `Rotated 512-bit secret for "${res.apiKey.label}". Copy the new key immediately.`
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'API key rotation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeApiKey = async (keyId: string) => {
    clearFeedback();
    setBusy(true);
    try {
      await revokeApiKey(keyId);
      setSuccessMsg('API key revoked immediately across all backend endpoints.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to revoke API key.');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateSshKey = async () => {
    clearFeedback();
    setBusy(true);
    try {
      const res = await generateSshKey(newSshLabel.trim() || 'SafariQuest Workstation Key');
      setGeneratedSshBundle({
        privateKeyPem: res.privateKeyPem,
        publicKeyLine: res.publicKeyLine,
        fingerprint: res.fingerprint,
        encryptedTransport: res.encryptedTransport,
      });
      setTestingSshPem(res.privateKeyPem);
      setNewSshLabel('');
      setSuccessMsg(
        `Ed25519 SSH keypair created (${res.fingerprint})${
          res.encryptedTransport ? ' over AES-256-GCM E2EE tunnel' : ''
        }. Download or save your private key now.`
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to generate Ed25519 SSH key.');
    } finally {
      setBusy(false);
    }
  };

  const handleRegisterSshKey = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    setBusy(true);
    try {
      const key = await registerSshKey({
        label: newSshLabel.trim() || 'External SSH Key',
        publicKey: newSshPublicKey,
      });
      setNewSshLabel('');
      setNewSshPublicKey('');
      setSuccessMsg(`Registered ${key.algorithm} SSH key (${key.fingerprint}).`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to register SSH public key.');
    } finally {
      setBusy(false);
    }
  };

  const handleTestSshKeySignature = async (keyId: string) => {
    clearFeedback();
    if (!testingSshPem.trim()) {
      setErrorMsg('Paste the matching Ed25519 PKCS#8 private key PEM to sign and verify this SSH challenge.');
      return;
    }
    setBusy(true);
    try {
      const chal = await requestSshChallenge({ keyId });
      const sig = await signSshChallengeWithPrivateKeyPem(testingSshPem, chal.challengeText);
      const result = await verifySshChallenge({
        challengeId: chal.challengeId,
        signatureBase64: sig,
        testOnly: true,
      });
      setTestingSshKeyId(null);
      setSuccessMsg(
        `Cryptographic SSH signature verified for ${result.sshKey?.fingerprint || chal.fingerprint}!`
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'SSH signature verification test failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRequestSshLoginChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    setBusy(true);
    try {
      const chal = await requestSshChallenge({ emailOrFingerprint: sshLoginLookup });
      setSshChallengeData(chal);
      setSuccessMsg(`Issued single-use SSH challenge for ${chal.fingerprint} (${chal.algorithm}).`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to locate matching SSH key.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifySshLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sshChallengeData) return;
    clearFeedback();
    setBusy(true);
    try {
      let sig = sshSignatureInput.trim();
      if (!sig && sshPrivateKeyInput.trim()) {
        sig = await signSshChallengeWithPrivateKeyPem(
          sshPrivateKeyInput,
          sshChallengeData.challengeText
        );
      }
      if (!sig) {
        throw new Error('Provide your Ed25519 private key PEM or Base64 signature.');
      }
      const res = await verifySshChallenge({
        challengeId: sshChallengeData.challengeId,
        signatureBase64: sig,
      });
      setSshChallengeData(null);
      setSshPrivateKeyInput('');
      setSshSignatureInput('');
      if (res.mfaRequired) {
        setSuccessMsg('SSH key signature verified! Complete your 2FA step to finish signing in.');
      } else {
        setSuccessMsg('Authenticated cryptographically via SSH key!');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'SSH login verification failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleOpenVoucher = (b: ServerBookingRecord) => {
    onClose();
    onOpenReceipt({
      id: b.id,
      fullName: b.fullName,
      email: b.email,
      phone: b.phone,
      cityId: b.cityId,
      packageId: b.packageId,
      packageName: b.packageName,
      travelDate: b.travelDate,
      guestsCount: b.guestsCount,
      travelerBreakdown: b.travelerBreakdown,
      totalAmountKES: b.totalAmountKES,
      depositAmountKES: b.depositAmountKES,
      paymentType: b.paymentType,
      mpesaCode: b.mpesaCode,
      status: b.status === 'confirmed' ? 'confirmed' : 'pending_verification',
      createdAt: b.createdAt,
      notes: b.notes,
    });
  };

  const toggleArrayOption = (
    setter: React.Dispatch<React.SetStateAction<string[]>>,
    value: string,
    minOne = false
  ) => {
    setter((prev) => {
      if (prev.includes(value)) {
        if (minOne && prev.length <= 1) return prev;
        return prev.filter((v) => v !== value);
      }
      return [...prev, value];
    });
  };

  const handleApplyRequirementFilters = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    await refreshRequirements({
      search: reqFilterSearch.trim() || undefined,
      status: reqFilterStatus || undefined,
      priority: reqFilterPriority || undefined,
      category: reqFilterCategory || undefined,
    });
  };

  const handleCreateRequirementSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    setBusy(true);
    try {
      const created = await createRequirement({
        customerName: reqCustomerName.trim() || user?.fullName,
        customerEmail: reqCustomerEmail.trim() || user?.email,
        customerPhone: reqCustomerPhone.trim() || user?.phone,
        category: reqCategory,
        priority: reqPriority,
        destinations: reqDestinations.length > 0 ? reqDestinations : ['Maasai Mara'],
        preferredTravelDate: reqTravelDate,
        durationDays: Number(reqDurationDays) || 4,
        adults: Number(reqAdults) || 2,
        children: Number(reqChildren) || 0,
        roomsNeeded: Number(reqRoomsNeeded) || 1,
        accommodationTier: reqTier,
        budgetKES: Number(reqBudgetKES) || 95000,
        preferredCurrency: reqCurrency,
        dietaryNeeds: reqDietary,
        specialRequirements: reqSpecial,
        notes: reqNotes.trim(),
      });
      setShowNewReqForm(false);
      setReqNotes('');
      setReqDietary([]);
      setReqSpecial([]);
      setSuccessMsg(
        `Saved customer requirement ${created.id} (v${created.version}) cleanly inside indexed database.`
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to save customer requirement.');
    } finally {
      setBusy(false);
    }
  };

  const startEditingRequirement = (r: CustomerRequirementItem) => {
    setEditingReqId(r.id);
    setEditReqExpectedVersion(r.version);
    setEditReqTravelDate(r.preferredTravelDate);
    setEditReqDurationDays(r.durationDays);
    setEditReqAdults(r.adults);
    setEditReqChildren(r.children);
    setEditReqRooms(r.roomsNeeded);
    setEditReqTier(r.accommodationTier);
    setEditReqBudgetKES(r.budgetKES);
    setEditReqDestinations(r.destinations);
    setEditReqDietary(r.dietaryNeeds);
    setEditReqSpecial(r.specialRequirements);
    setEditReqNotes(r.notes || '');
    setEditReqStatus(r.status);
    setEditReqPriority(r.priority);
    setEditReqQuotedKES(r.quotedAmountKES !== undefined ? String(r.quotedAmountKES) : '');
    setEditReqQuotedNotes(r.quotedNotes || '');
    setEditReqAgentName(r.assignedAgentName || '');
    setEditReqStaffNotes(r.internalStaffNotes || '');
    clearFeedback();
  };

  const handleSaveRequirementUpdate = async (r: CustomerRequirementItem) => {
    clearFeedback();
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        expectedVersion: editReqExpectedVersion,
        preferredTravelDate: editReqTravelDate,
        durationDays: Number(editReqDurationDays),
        adults: Number(editReqAdults),
        children: Number(editReqChildren),
        roomsNeeded: Number(editReqRooms),
        accommodationTier: editReqTier,
        budgetKES: Number(editReqBudgetKES),
        destinations: editReqDestinations,
        dietaryNeeds: editReqDietary,
        specialRequirements: editReqSpecial,
        notes: editReqNotes,
      };
      if (isStaff) {
        payload.status = editReqStatus;
        payload.priority = editReqPriority;
        if (editReqQuotedKES.trim()) {
          payload.quotedAmountKES = Number(editReqQuotedKES);
        }
        payload.quotedNotes = editReqQuotedNotes;
        payload.assignedAgentName = editReqAgentName;
        payload.internalStaffNotes = editReqStaffNotes;
      }

      const updated = await updateRequirement(r.id, payload);
      setEditingReqId(null);
      setSuccessMsg(`Requirement ${updated.id} saved atomically (now v${updated.version}).`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to update customer requirement.');
      if (String(err?.message || '').toLowerCase().includes('conflict')) {
        void refreshRequirements();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCancelRequirement = async (r: CustomerRequirementItem) => {
    clearFeedback();
    setBusy(true);
    try {
      const updated = await updateRequirement(r.id, {
        expectedVersion: r.version,
        status: 'cancelled',
      });
      setEditingReqId(null);
      setSuccessMsg(`Requirement ${updated.id} marked as cancelled (v${updated.version}).`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to cancel requirement.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteRequirement = async (reqId: string) => {
    clearFeedback();
    setBusy(true);
    try {
      await deleteRequirement(reqId);
      setEditingReqId(null);
      setSuccessMsg(`Deleted requirement ${reqId} from backend database.`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to delete requirement.');
    } finally {
      setBusy(false);
    }
  };

  const handleTriggerDbSnapshot = async () => {
    clearFeedback();
    setBusy(true);
    try {
      const snap = await createDbSnapshot('admin-console');
      setSuccessMsg(`Verified backup snapshot ${snap.fileName} created (${snap.sizeBytes} bytes).`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Snapshot backup failed.');
    } finally {
      setBusy(false);
    }
  };

  const isStaff = user?.role === 'admin' || user?.role === 'agent';

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-4xl w-full overflow-hidden shadow-2xl border border-slate-200 dark:border-slate-800 my-8">
        {/* Modal Header */}
        <div className="bg-slate-900 dark:bg-slate-950 text-white px-6 py-5 flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-600/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <span className="text-[11px] font-bold text-emerald-400 uppercase tracking-widest block">
                SafariQuest Identity & Live Update Engine
              </span>
              <h2 className="text-lg sm:text-xl font-extrabold">
                {user
                  ? `${user.fullName} · ${user.role.toUpperCase()}`
                  : mfaChallenge
                  ? 'Multi-Factor Verification Challenge'
                  : 'Account Sign In & Security Center'}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full hover:bg-white/10 text-slate-400 hover:text-white transition cursor-pointer"
            aria-label="Close Account Modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Feedback Banners */}
        <div className="px-6 pt-4 space-y-2">
          {errorMsg && (
            <div className="p-3 bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-800 rounded-xl text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}
          {successMsg && (
            <div className="p-3 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-800 rounded-xl text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}
        </div>

        {/* STATE 1: MFA SECOND-FACTOR CHALLENGE */}
        {!user && mfaChallenge && (
          <div className="p-6 sm:p-8 space-y-5">
            <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 space-y-1">
              <div className="font-bold flex items-center gap-1.5 text-sm">
                <Lock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <span>2-Step Verification Required ({mfaChallenge.maskedEmail})</span>
              </div>
              <p>
                Enter the 6-digit code from your Authenticator App, use a single-use Backup Recovery
                Code (e.g. A1B2-C3D4), or request a temporary 6-digit security code below.
              </p>
            </div>

            <form onSubmit={handleVerifyChallenge} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-300 mb-1">
                  Verification Code / Recovery Code
                </label>
                <input
                  type="text"
                  required
                  value={challengeCode}
                  onChange={(e) => setChallengeCode(e.target.value)}
                  placeholder="123456 or XXXX-XXXX"
                  className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-base font-mono tracking-widest uppercase text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={busy}
                  className="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-bold rounded-xl text-sm cursor-pointer"
                >
                  {busy ? 'Verifying...' : 'Verify & Sign In'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSendChallengeOtp}
                  className="px-4 py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-semibold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Send 6-Digit Security Code</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearMfaChallenge();
                    clearFeedback();
                  }}
                  className="ml-auto text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 underline cursor-pointer"
                >
                  Back to Sign In
                </button>
              </div>
            </form>

            {otpPreviewInfo && (
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs space-y-1">
                <div className="font-bold text-slate-800 dark:text-slate-200">
                  Security Code Sent to {otpPreviewInfo.maskedEmail}
                </div>
                {otpPreviewInfo.code && (
                  <p className="text-slate-600 dark:text-slate-300">
                    One-Time Code:{' '}
                    <span className="font-mono font-black text-emerald-700 dark:text-emerald-400 text-sm tracking-widest">
                      {otpPreviewInfo.code}
                    </span>{' '}
                    (expires in 5 minutes)
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {/* STATE 2: SIGN IN / REGISTER */}
        {!user && !mfaChallenge && (
          <div className="p-6 sm:p-8 space-y-6">
            {/* Google Sign-In */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Instant Google Sign-In
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Sign in securely with Google to sync bookings across devices & enforce 2FA.
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleGoogleLogin}
                className="px-4 py-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-900 dark:text-white font-bold rounded-xl text-xs sm:text-sm shadow-2xs flex items-center justify-center gap-2 shrink-0 cursor-pointer"
              >
                <UserCheck className="w-4 h-4 text-emerald-600" />
                <span>Continue with Google</span>
              </button>
            </div>

            {/* Switcher */}
            <div className="flex flex-wrap border-b border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('login');
                  clearFeedback();
                }}
                className={`px-4 py-2.5 text-sm font-bold border-b-2 transition cursor-pointer ${
                  authMode === 'login'
                    ? 'border-emerald-600 text-emerald-700 dark:text-emerald-400'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                Sign In with Password
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('ssh');
                  clearFeedback();
                }}
                className={`px-4 py-2.5 text-sm font-bold border-b-2 transition flex items-center gap-1.5 cursor-pointer ${
                  authMode === 'ssh'
                    ? 'border-emerald-600 text-emerald-700 dark:text-emerald-400'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <Terminal className="w-3.5 h-3.5" />
                <span>Sign In with SSH Key</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('register');
                  clearFeedback();
                }}
                className={`px-4 py-2.5 text-sm font-bold border-b-2 transition cursor-pointer ${
                  authMode === 'register'
                    ? 'border-emerald-600 text-emerald-700 dark:text-emerald-400'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                Create Account
              </button>
            </div>

            {authMode === 'ssh' ? (
              <div className="space-y-4">
                <form onSubmit={handleRequestSshLoginChallenge} className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-300 mb-1">
                      Account Email or SSH Fingerprint (SHA256:...)
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        required
                        value={sshLoginLookup}
                        onChange={(e) => setSshLoginLookup(e.target.value)}
                        placeholder="you@example.com or SHA256:..."
                        className="flex-1 min-w-[220px] px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-mono text-slate-900 dark:text-white"
                      />
                      <button
                        type="submit"
                        disabled={busy}
                        className="px-4 py-2.5 bg-slate-900 dark:bg-emerald-700 hover:bg-slate-800 dark:hover:bg-emerald-600 text-white font-bold rounded-xl text-xs cursor-pointer"
                      >
                        Request SSH Challenge
                      </button>
                    </div>
                  </div>
                </form>

                {sshChallengeData && (
                  <form
                    onSubmit={handleVerifySshLogin}
                    className="p-4 rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/30 space-y-3"
                  >
                    <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      Single-Use Challenge ({sshChallengeData.algorithm} · {sshChallengeData.fingerprint})
                    </div>
                    <code className="block p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-mono break-all select-all">
                      {sshChallengeData.challengeText}
                    </code>
                    <div>
                      <label className="block text-[11px] font-bold uppercase text-slate-600 dark:text-slate-300 mb-1">
                        Ed25519 Private Key PEM (Signs locally via WebCrypto)
                      </label>
                      <textarea
                        rows={3}
                        value={sshPrivateKeyInput}
                        onChange={(e) => setSshPrivateKeyInput(e.target.value)}
                        placeholder="-----BEGIN PRIVATE KEY-----..."
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold uppercase text-slate-600 dark:text-slate-300 mb-1">
                        Or Paste Raw Base64 Signature
                      </label>
                      <input
                        type="text"
                        value={sshSignatureInput}
                        onChange={(e) => setSshSignatureInput(e.target.value)}
                        placeholder="Optional Base64 signature..."
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-mono"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={busy}
                      className="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded-xl text-xs cursor-pointer"
                    >
                      {busy ? 'Verifying Signature...' : 'Verify SSH Signature & Sign In'}
                    </button>
                  </form>
                )}
              </div>
            ) : (
              <form onSubmit={handleAuthSubmit} className="space-y-4">
                {authMode === 'register' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-300 mb-1">
                        Full Name
                      </label>
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g. Fabian Otieno"
                        className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-300 mb-1">
                        Phone / M-Pesa Number
                      </label>
                      <input
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="0752 632 206"
                        className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-300 mb-1">
                      Email Address
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-300 mb-1">
                      Password (min 8 chars)
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full sm:w-auto px-6 py-2.5 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-bold rounded-xl text-sm cursor-pointer"
                >
                  {busy
                    ? 'Please wait...'
                    : authMode === 'register'
                    ? 'Create SafariQuest Account'
                    : 'Sign In Securely'}
                </button>
              </form>
            )}
          </div>
        )}

        {/* STATE 3: AUTHENTICATED SECURITY, MFA & UPDATE WORKSPACE */}
        {user && (
          <div className="p-6 space-y-6">
            {/* Top Status & Tab Navigation */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('security');
                    clearFeedback();
                  }}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                    activeTab === 'security'
                      ? 'bg-emerald-700 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Security & MFA</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('requirements');
                    clearFeedback();
                    void handleApplyRequirementFilters();
                    if (isStaff) {
                      void refreshDbHealth();
                    }
                  }}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                    activeTab === 'requirements'
                      ? 'bg-emerald-700 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  <ClipboardList className="w-3.5 h-3.5" />
                  <span>Customer Requests ({requirementStats?.total ?? requirements.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('crypto');
                    clearFeedback();
                    void fetchSecurityStatus().catch(() => {});
                    void listApiKeys().catch(() => {});
                    void listSshKeys().catch(() => {});
                  }}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                    activeTab === 'crypto'
                      ? 'bg-emerald-700 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  <Terminal className="w-3.5 h-3.5" />
                  <span>API Keys & SSH</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('bookings');
                    clearFeedback();
                    void refreshBookings();
                  }}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                    activeTab === 'bookings'
                      ? 'bg-emerald-700 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  <Calendar className="w-3.5 h-3.5" />
                  <span>Bookings & Updates ({bookings.length})</span>
                </button>
                {isStaff && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('packages');
                      clearFeedback();
                    }}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                      activeTab === 'packages'
                        ? 'bg-emerald-700 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    <Sliders className="w-3.5 h-3.5" />
                    <span>Package Updates</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('audit');
                    clearFeedback();
                    void refreshAuditLogs();
                  }}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                    activeTab === 'audit'
                      ? 'bg-emerald-700 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  <History className="w-3.5 h-3.5" />
                  <span>Audit Log</span>
                </button>
              </div>

              <button
                type="button"
                onClick={logout}
                className="px-3.5 py-2 rounded-xl text-xs font-bold bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 hover:bg-rose-100 flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>

            {/* TAB 1: SECURITY, MFA, PROFILE & PASSWORD UPDATES */}
            {activeTab === 'security' && (
              <div className="space-y-6">
                {/* MFA Status & Enrollment Card */}
                <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      {user.mfaEnabled ? (
                        <ShieldCheck className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <ShieldAlert className="w-6 h-6 text-amber-600 dark:text-amber-400" />
                      )}
                      <div>
                        <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                          Multi-Factor Authentication (TOTP 2FA)
                        </h3>
                        <p className="text-xs text-slate-600 dark:text-slate-400">
                          {user.mfaEnabled
                            ? `Active (${user.mfaMethod.toUpperCase()}) · ${user.backupCodesRemaining} single-use recovery codes left`
                            : 'Protect logins & booking modifications with an Authenticator App + recovery codes.'}
                        </p>
                      </div>
                    </div>

                    {!user.mfaEnabled && !enrollmentData && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleStartEnrollMfa}
                        className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer"
                      >
                        <QrCode className="w-4 h-4" />
                        <span>Enable 2FA Authenticator</span>
                      </button>
                    )}

                    {user.mfaEnabled && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={handleRotateCodes}
                          className="px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Rotate Recovery Codes</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowDisableMfaForm((v) => !v)}
                          className="px-3 py-1.5 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 rounded-xl text-xs font-bold cursor-pointer"
                        >
                          Disable 2FA
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Enrollment QR & Secret Step */}
                  {enrollmentData && (
                    <div className="pt-4 border-t border-slate-200 dark:border-slate-700 grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
                      <div className="md:col-span-4 flex justify-center">
                        <img
                          src={enrollmentData.qrDataUrl}
                          alt="SafariQuest TOTP QR Code"
                          className="w-44 h-44 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white p-2"
                        />
                      </div>
                      <div className="md:col-span-8 space-y-3">
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          Scan this QR code in Google Authenticator, Authy, 1Password, or Apple Passwords,
                          or copy the setup secret:
                        </p>
                        <div className="flex items-center gap-2">
                          <code className="flex-1 px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-mono tracking-wider text-emerald-700 dark:text-emerald-400 select-all">
                            {enrollmentData.secret}
                          </code>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(enrollmentData.secret);
                              setCopiedSecret(true);
                              setTimeout(() => setCopiedSecret(false), 1800);
                            }}
                            className="px-3 py-2 rounded-lg bg-slate-800 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                          >
                            {copiedSecret ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                            <span>{copiedSecret ? 'Copied' : 'Copy'}</span>
                          </button>
                        </div>

                        <form onSubmit={handleConfirmEnrollMfa} className="flex gap-2">
                          <input
                            type="text"
                            required
                            maxLength={6}
                            value={enrollConfirmCode}
                            onChange={(e) => setEnrollConfirmCode(e.target.value)}
                            placeholder="Enter 6-digit code"
                            className="flex-1 px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm font-mono tracking-widest"
                          />
                          <button
                            type="submit"
                            disabled={busy}
                            className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer"
                          >
                            Confirm & Activate
                          </button>
                          <button
                            type="button"
                            onClick={() => setEnrollmentData(null)}
                            className="px-3 py-2 rounded-xl bg-slate-200 dark:bg-slate-700 text-xs font-bold cursor-pointer"
                          >
                            Cancel
                          </button>
                        </form>
                      </div>
                    </div>
                  )}

                  {/* Recovery Codes Display */}
                  {freshRecoveryCodes && freshRecoveryCodes.length > 0 && (
                    <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold text-amber-900 dark:text-amber-200">
                          Single-Use Backup Recovery Codes (Save these offline now)
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(freshRecoveryCodes.join('\n'));
                            setCopiedCodes(true);
                            setTimeout(() => setCopiedCodes(false), 2000);
                          }}
                          className="px-2.5 py-1 bg-amber-700 text-white rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                        >
                          {copiedCodes ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedCodes ? 'Copied' : 'Copy All'}</span>
                        </button>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {freshRecoveryCodes.map((c) => (
                          <code
                            key={c}
                            className="px-2.5 py-1.5 rounded bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 text-center font-mono text-xs font-bold text-slate-900 dark:text-slate-100"
                          >
                            {c}
                          </code>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Disable MFA Confirmation */}
                  {showDisableMfaForm && user.mfaEnabled && (
                    <form
                      onSubmit={handleDisableMfa}
                      className="pt-3 border-t border-slate-200 dark:border-slate-700 grid grid-cols-1 sm:grid-cols-3 gap-2"
                    >
                      <input
                        type="text"
                        value={disableMfaCode}
                        onChange={(e) => setDisableMfaCode(e.target.value)}
                        placeholder="Current 6-digit TOTP"
                        className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-mono"
                      />
                      {user.hasPassword && (
                        <input
                          type="password"
                          value={disableMfaPassword}
                          onChange={(e) => setDisableMfaPassword(e.target.value)}
                          placeholder="Or account password"
                          className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs"
                        />
                      )}
                      <button
                        type="submit"
                        disabled={busy}
                        className="px-4 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold cursor-pointer"
                      >
                        Confirm Disable MFA
                      </button>
                    </form>
                  )}
                </div>

                {/* Profile Update Form */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <form
                    onSubmit={handleProfileSave}
                    className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3"
                  >
                    <h4 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Edit3 className="w-4 h-4 text-emerald-600" />
                      <span>Update Profile & Preferences</span>
                    </h4>
                    <div>
                      <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                        Full Name ({user.travelerId})
                      </label>
                      <input
                        type="text"
                        required
                        value={profileName}
                        onChange={(e) => setProfileName(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                        Phone Number
                      </label>
                      <input
                        type="tel"
                        required
                        value={profilePhone}
                        onChange={(e) => setProfilePhone(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                          Currency
                        </label>
                        <select
                          value={profileCurrency}
                          onChange={(e) => setProfileCurrency(e.target.value as 'KES' | 'USD' | 'EUR')}
                          className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                        >
                          <option value="KES">KES</option>
                          <option value="USD">USD</option>
                          <option value="EUR">EUR</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                          Language
                        </label>
                        <select
                          value={profileLanguage}
                          onChange={(e) => setProfileLanguage(e.target.value as 'en' | 'sw' | 'fr')}
                          className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                        >
                          <option value="en">English</option>
                          <option value="sw">Kiswahili</option>
                          <option value="fr">Français</option>
                        </select>
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={busy}
                      className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold cursor-pointer"
                    >
                      Save Profile Updates
                    </button>
                  </form>

                  {/* Password Update Form */}
                  <form
                    onSubmit={handlePasswordSave}
                    className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3"
                  >
                    <h4 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Lock className="w-4 h-4 text-emerald-600" />
                      <span>{user.hasPassword ? 'Update Password' : 'Set Account Password'}</span>
                    </h4>
                    {user.hasPassword && (
                      <div>
                        <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                          Current Password
                        </label>
                        <input
                          type="password"
                          required
                          value={currentPwd}
                          onChange={(e) => setCurrentPwd(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
                        />
                      </div>
                    )}
                    <div>
                      <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                        New Password (min 8 chars)
                      </label>
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={newPwd}
                        onChange={(e) => setNewPwd(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={busy}
                      className="px-4 py-2 bg-slate-900 dark:bg-emerald-700 hover:bg-slate-800 dark:hover:bg-emerald-600 text-white rounded-xl text-xs font-bold cursor-pointer"
                    >
                      Update Password
                    </button>
                  </form>
                </div>
              </div>
            )}

            {/* TAB 2: LIVE BOOKINGS & REVISION UPDATES */}
            {activeTab === 'bookings' && (
              <div className="space-y-4">
                {bookingsLoading && (
                  <p className="text-xs text-slate-500">Loading reservations from backend...</p>
                )}
                {!bookingsLoading && bookings.length === 0 && (
                  <div className="p-6 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500 dark:text-slate-400">
                    No reservations found on your account yet. Book any safari package or verify an M-Pesa
                    code to track and update reservations here.
                  </div>
                )}

                {bookings.map((b) => {
                  const isEditing = editingBookingId === b.id;
                  const perGuestKES =
                    b.guestsCount > 0 ? b.totalAmountKES / b.guestsCount : b.totalAmountKES;
                  const previewTotalKES = Math.round(perGuestKES * editGuestsCount);
                  const previewDepositKES = Math.round(previewTotalKES * 0.3);

                  return (
                    <div
                      key={b.id}
                      className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-black text-emerald-700 dark:text-emerald-400">
                              {b.id}
                            </span>
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
                              Rev #{b.revisionCount}
                            </span>
                            <span
                              className={`text-[11px] font-bold px-2 py-0.5 rounded ${
                                b.status === 'confirmed'
                                  ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
                                  : b.status === 'cancelled'
                                  ? 'bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300'
                                  : 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300'
                              }`}
                            >
                              {b.status.replace('_', ' ').toUpperCase()}
                            </span>
                          </div>
                          <h4 className="text-sm font-extrabold text-slate-900 dark:text-white mt-1">
                            {b.packageName}
                          </h4>
                          <div className="text-xs text-slate-600 dark:text-slate-400 flex flex-wrap gap-x-4 gap-y-1 mt-1">
                            <span className="flex items-center gap-1">
                              <Calendar className="w-3.5 h-3.5" /> {b.travelDate}
                            </span>
                            <span className="flex items-center gap-1">
                              <Users className="w-3.5 h-3.5" /> {b.guestsCount} guests
                            </span>
                            <span className="font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                              KES {b.totalAmountKES.toLocaleString()} ({b.paymentType})
                            </span>
                            {b.mpesaCode && <span className="font-mono">M-Pesa: {b.mpesaCode}</span>}
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenVoucher(b)}
                            className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5 text-emerald-600" />
                            <span>Voucher</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedHistoryId(expandedHistoryId === b.id ? null : b.id)
                            }
                            className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <History className="w-3.5 h-3.5" />
                            <span>History</span>
                          </button>
                          {(b.status !== 'cancelled' || isStaff) && (
                            <button
                              type="button"
                              onClick={() =>
                                isEditing ? setEditingBookingId(null) : startEditingBooking(b)
                              }
                              className="px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>{isEditing ? 'Close Edit' : 'Edit / Update'}</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {isEditing && (
                        <div className="pt-3 border-t border-slate-200 dark:border-slate-700 space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                            <div>
                              <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                                Travel Date
                              </label>
                              <input
                                type="date"
                                value={editTravelDate}
                                onChange={(e) => setEditTravelDate(e.target.value)}
                                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                                Guests
                              </label>
                              <input
                                type="number"
                                min={1}
                                max={50}
                                value={editGuestsCount}
                                onChange={(e) =>
                                  setEditGuestsCount(Math.max(1, Number(e.target.value) || 1))
                                }
                                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                                Payment Plan
                              </label>
                              <select
                                value={editPaymentType}
                                onChange={(e) =>
                                  setEditPaymentType(e.target.value as 'full' | 'deposit')
                                }
                                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs"
                              >
                                <option value="deposit">30% Deposit</option>
                                <option value="full">100% Full</option>
                              </select>
                            </div>
                            <div>
                              <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                                M-Pesa Ref
                              </label>
                              <input
                                type="text"
                                value={editMpesaCode}
                                onChange={(e) => setEditMpesaCode(e.target.value)}
                                placeholder="QKH..."
                                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-mono uppercase"
                              />
                            </div>
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                              Special Requests / Notes
                            </label>
                            <textarea
                              rows={2}
                              value={editNotes}
                              onChange={(e) => setEditNotes(e.target.value)}
                              placeholder="Airport pickup details, dietary notes..."
                              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs"
                            />
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="text-slate-600 dark:text-slate-300 font-semibold tabular-nums">
                              Updated Total: KES {previewTotalKES.toLocaleString()} (30% deposit: KES{' '}
                              {previewDepositKES.toLocaleString()})
                            </span>
                            <div className="flex items-center gap-2">
                              {b.status !== 'cancelled' && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleCancelBooking(b)}
                                  className="px-3 py-1.5 rounded-xl bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 font-bold cursor-pointer"
                                >
                                  Cancel Booking
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleSaveBookingUpdate(b)}
                                className="px-4 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer"
                              >
                                Save Booking Update
                              </button>
                            </div>
                          </div>
                        </div>
                      )}

                      {expandedHistoryId === b.id && b.changeHistory?.length > 0 && (
                        <div className="pt-3 border-t border-slate-200 dark:border-slate-700 space-y-1.5">
                          <span className="text-[11px] font-bold uppercase text-slate-500">
                            Revision Timeline
                          </span>
                          {b.changeHistory.map((h) => (
                            <div
                              key={`${b.id}-${h.revision}`}
                              className="text-xs text-slate-600 dark:text-slate-300 flex flex-wrap justify-between gap-2"
                            >
                              <span>
                                <strong>Rev #{h.revision}</strong>: {h.summary} ({h.updatedBy})
                              </span>
                              <span className="text-slate-400">
                                {new Date(h.updatedAt).toLocaleString()}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* TAB 3: ADMIN / AGENT LIVE PACKAGE UPDATES */}
            {activeTab === 'packages' && isStaff && (
              <form onSubmit={handleSavePackageUpdate} className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex-1 min-w-[240px]">
                    <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                      Select Package to Update
                    </label>
                    <select
                      value={selectedEditPkgId}
                      onChange={(e) => setSelectedEditPkgId(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                    >
                      {allBasePackages.map((p) => (
                        <option key={p.id} value={p.id}>
                          {packageOverrides[p.id] ? '[Modified] ' : ''}
                          {p.cityName} — {p.title}
                        </option>
                      ))}
                    </select>
                  </div>
                  {packageOverrides[selectedEditPkgId] && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleResetPackageOverride}
                      className="px-3.5 py-2 mt-4 rounded-xl bg-slate-200 dark:bg-slate-700 text-xs font-bold cursor-pointer"
                    >
                      Reset to Default
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                      Package Title
                    </label>
                    <input
                      type="text"
                      required
                      value={pkgTitle}
                      onChange={(e) => setPkgTitle(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                      Badge Label
                    </label>
                    <input
                      type="text"
                      value={pkgBadge}
                      onChange={(e) => setPkgBadge(e.target.value)}
                      placeholder="e.g. Limited Offer"
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                      Price (KES)
                    </label>
                    <input
                      type="number"
                      required
                      value={pkgKes}
                      onChange={(e) => setPkgKes(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                      Fixed USD (Opt)
                    </label>
                    <input
                      type="number"
                      value={pkgUsd}
                      onChange={(e) => setPkgUsd(e.target.value)}
                      placeholder="Auto"
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                      Fixed EUR (Opt)
                    </label>
                    <input
                      type="number"
                      value={pkgEur}
                      onChange={(e) => setPkgEur(e.target.value)}
                      placeholder="Auto"
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                      Days
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      value={pkgDays}
                      onChange={(e) => setPkgDays(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                      Nights
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={60}
                      value={pkgNights}
                      onChange={(e) => setPkgNights(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                      Meal Plan
                    </label>
                    <input
                      type="text"
                      value={pkgMealPlan}
                      onChange={(e) => setPkgMealPlan(e.target.value)}
                      placeholder="e.g. Bed & Breakfast"
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300 mt-4 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pkgFeatured}
                      onChange={(e) => setPkgFeatured(e.target.checked)}
                      className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    <span>Mark as Featured Package</span>
                  </label>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                    Description
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={pkgDesc}
                    onChange={(e) => setPkgDesc(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                  />
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded-xl text-xs cursor-pointer"
                >
                  Publish Live Package Update (Auto-Notifies Subscribers)
                </button>
              </form>
            )}

            {activeTab === 'packages' && isStaff && (
              <form
                onSubmit={handleBroadcastPushAlert}
                className="mt-6 p-5 rounded-2xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/50 dark:bg-emerald-950/20 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                    <Bell className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span>Broadcast Instant Push Notification</span>
                  </h4>
                  <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                    Web Push + Live Stream
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                      Alert Type
                    </label>
                    <select
                      value={pushCategory}
                      onChange={(e) => setPushCategory(e.target.value as NotificationCategory)}
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                    >
                      <option value="special_offer">Special Offer / Flash Deal</option>
                      <option value="price_drop">Price Drop Alert</option>
                      <option value="package_status">Tour Package Status Update</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                      Alert Title
                    </label>
                    <input
                      type="text"
                      required
                      value={pushTitle}
                      onChange={(e) => setPushTitle(e.target.value)}
                      placeholder="e.g. Flash Offer on Dubai Visa Packages"
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                      Badge Label
                    </label>
                    <input
                      type="text"
                      value={pushBadge}
                      onChange={(e) => setPushBadge(e.target.value)}
                      placeholder="e.g. Limited Offer"
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                    Push Notification Message
                  </label>
                  <textarea
                    rows={2}
                    required
                    value={pushBody}
                    onChange={(e) => setPushBody(e.target.value)}
                    placeholder="Announce special offer details, lowered tariffs, or updated safari slots..."
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-5 py-2 bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-500 text-white font-bold rounded-xl text-xs cursor-pointer"
                >
                  Send Push Broadcast Now
                </button>
              </form>
            )}

            {/* TAB 2: API KEYS (512-BIT), SSH AUTH & ENDPOINT ENCRYPTION VAULT */}
            {activeTab === 'crypto' && (
              <div className="space-y-6">
                {/* Section 1: High-Strength Endpoint Encryption Status & Live E2EE Probe */}
                <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-emerald-600/15 border border-emerald-500/30 flex items-center justify-center text-emerald-700 dark:text-emerald-400">
                        <Cpu className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                          Endpoint Encryption & 512-Bit (64-Byte) Master Vault
                        </h3>
                        <p className="text-xs text-slate-600 dark:text-slate-400">
                          {securityStatus?.cipherSuite || 'ECDH-P256 + HKDF-SHA512 + AES-256-GCM'} · Anti-Replay ({securityStatus?.replayWindowSeconds || 300}s)
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleRunE2eeVerification}
                      className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>Run Encrypted Handshake & Verify</span>
                    </button>
                  </div>

                  {securityStatus && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                        <span className="text-[11px] font-bold uppercase text-slate-500 block">
                          Master & API Key Strength
                        </span>
                        <span className="font-mono font-extrabold text-emerald-700 dark:text-emerald-400">
                          {securityStatus.masterKeyBits}-bit (64-Byte CSPRNG)
                        </span>
                      </div>
                      <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                        <span className="text-[11px] font-bold uppercase text-slate-500 block">
                          Server SSH Host Key ({securityStatus.sshHostAlgorithm})
                        </span>
                        <span className="font-mono font-bold text-slate-900 dark:text-slate-100 break-all">
                          {securityStatus.sshHostFingerprint}
                        </span>
                      </div>
                      <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                        <span className="text-[11px] font-bold uppercase text-slate-500 block">
                          Verified E2EE Payloads
                        </span>
                        <span className="font-mono font-extrabold text-slate-900 dark:text-slate-100">
                          {securityStatus.encryptedRequestsVerified} verified · {securityStatus.activeE2eeChannels} live channels
                        </span>
                      </div>
                    </div>
                  )}

                  {e2eeTestResult && (
                    <div className="p-4 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-800 text-xs space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-emerald-900 dark:text-emerald-200">
                        <span>
                          AES-256-GCM Tunnel Verified · Channel {e2eeTestResult.channelId}
                        </span>
                        <span>
                          Host Key: {e2eeTestResult.hostSignatureStatus === 'verified' ? 'Ed25519 Signature Verified' : 'ECDH Derived'}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2 font-mono text-[11px]">
                        <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 break-all">
                          <span className="font-bold text-slate-500 block mb-1">Encrypted Request Ciphertext (Wire):</span>
                          {e2eeTestResult.outgoingEnvelope.ciphertext.slice(0, 72)}...
                        </div>
                        <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800">
                          <span className="font-bold text-slate-500 block mb-1">Decrypted Server Proof:</span>
                          {e2eeTestResult.decryptedResponse.receivedMessage} ({e2eeTestResult.decryptedResponse.masterKeyStrengthBits}-bit Vault)
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Section 2: 64-Byte (512-Bit) API Keys for Website & App */}
                <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
                  <div className="flex items-center gap-2">
                    <Key className="w-4 h-4 text-emerald-600" />
                    <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                      64-Byte (512-Bit) App & Website API Keys (/api/v1/*)
                    </h3>
                  </div>

                  {revealedPlainApiKey && (
                    <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-amber-900 dark:text-amber-200">
                          New 512-Bit API Key Issued — Save Offline Now (Shown Once)
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(revealedPlainApiKey);
                            setCopiedApiKey(true);
                            setTimeout(() => setCopiedApiKey(false), 1800);
                          }}
                          className="px-3 py-1 bg-amber-700 text-white rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                        >
                          {copiedApiKey ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedApiKey ? 'Copied Key' : 'Copy API Key'}</span>
                        </button>
                      </div>
                      <code className="block p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 font-mono text-xs break-all select-all">
                        {revealedPlainApiKey}
                      </code>
                      <code className="block p-2.5 rounded-lg bg-slate-900 text-emerald-300 font-mono text-[11px] overflow-x-auto">
                        {`curl -H "X-API-Key: ${revealedPlainApiKey}" https://Kenya-Quest-Safari.com/api/v1/packages`}
                      </code>
                    </div>
                  )}

                  <form onSubmit={handleCreateApiKey} className="space-y-3 bg-slate-50/70 dark:bg-slate-800/30 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                          Key Name / Client App
                        </label>
                        <input
                          type="text"
                          required
                          value={newApiKeyLabel}
                          onChange={(e) => setNewApiKeyLabel(e.target.value)}
                          placeholder="e.g. SafariQuest Android / Partner API"
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                          Expiration
                        </label>
                        <select
                          value={newApiKeyExpiryDays}
                          onChange={(e) => setNewApiKeyExpiryDays(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                        >
                          <option value="30">30 Days</option>
                          <option value="90">90 Days</option>
                          <option value="365">1 Year</option>
                          <option value="never">No Expiry</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                          Allowed Origin (Optional)
                        </label>
                        <input
                          type="url"
                          value={newApiKeyOrigin}
                          onChange={(e) => setNewApiKeyOrigin(e.target.value)}
                          placeholder="https://Kenya-Quest-Safari.com"
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-3 text-xs">
                      {(['packages:read', 'bookings:read', 'bookings:write', 'security:e2ee', ...(isStaff ? ['notifications:write' as ApiKeyScope] : [])] as ApiKeyScope[]).map((scope) => (
                        <label key={scope} className="flex items-center gap-1.5 font-mono text-[11px] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={newApiKeyScopes.includes(scope)}
                            onChange={() => handleToggleApiScope(scope)}
                            className="rounded border-slate-300 text-emerald-600"
                          />
                          <span>{scope}</span>
                        </label>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newApiKeyRequireHmac}
                          onChange={(e) => setNewApiKeyRequireHmac(e.target.checked)}
                          className="rounded border-slate-300 text-emerald-600"
                        />
                        <span>Enforce HMAC-SHA512 Request Signature + Nonce</span>
                      </label>

                      <button
                        type="submit"
                        disabled={busy}
                        className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Generate 512-Bit API Key</span>
                      </button>
                    </div>
                  </form>

                  <div className="space-y-2">
                    {apiKeys.length === 0 && (
                      <p className="text-xs text-slate-500">No 512-bit API keys issued yet.</p>
                    )}
                    {apiKeys.map((k) => (
                      <div
                        key={k.id}
                        className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3 text-xs"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-slate-900 dark:text-white">{k.label}</span>
                            <code className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                              {k.keyPrefix}
                            </code>
                            <span className="px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-[10px] font-bold">
                              {k.bitStrength}-bit
                            </span>
                            {k.requireHmacSignature && (
                              <span className="px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 text-[10px] font-bold">
                                HMAC-SHA512
                              </span>
                            )}
                            {k.revoked && (
                              <span className="px-2 py-0.5 rounded bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 text-[10px] font-bold">
                                REVOKED
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            Scopes: {k.scopes.join(', ')} · Calls: {k.usageCount}
                          </div>
                        </div>

                        {!k.revoked && (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleRotateApiKey(k.id)}
                              className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <RotateCw className="w-3 h-3" />
                              <span>Rotate</span>
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleRevokeApiKey(k.id)}
                              className="px-2.5 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Revoke</span>
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Section 3: SSH Key Authentication (Ed25519 & RSA >= 2048-bit) */}
                <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Terminal className="w-4 h-4 text-emerald-600" />
                      <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                        SSH Keypair Authentication (ssh-ed25519 &amp; ssh-rsa 2048+)
                      </h3>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleGenerateSshKey}
                      className="px-3.5 py-2 bg-slate-900 dark:bg-emerald-700 hover:bg-slate-800 dark:hover:bg-emerald-600 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Generate Ed25519 SSH Keypair</span>
                    </button>
                  </div>

                  {generatedSshBundle && (
                    <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 space-y-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-extrabold text-amber-900 dark:text-amber-200">
                          Generated Ed25519 Private Key ({generatedSshBundle.fingerprint})
                        </span>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(generatedSshBundle.privateKeyPem);
                              setCopiedSshPriv(true);
                              setTimeout(() => setCopiedSshPriv(false), 1800);
                            }}
                            className="px-2.5 py-1 bg-amber-700 text-white rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                          >
                            {copiedSshPriv ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                            <span>{copiedSshPriv ? 'Copied PEM' : 'Copy Private Key'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const blob = new Blob([generatedSshBundle.privateKeyPem], {
                                type: 'application/x-pem-file',
                              });
                              const url = URL.createObjectURL(blob);
                              const a = document.createElement('a');
                              a.href = url;
                              a.download = 'safariquest_ed25519.pem';
                              a.click();
                              URL.revokeObjectURL(url);
                            }}
                            className="px-2.5 py-1 bg-slate-800 text-white rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <Download className="w-3 h-3" />
                            <span>Download .pem</span>
                          </button>
                        </div>
                      </div>
                      <textarea
                        readOnly
                        rows={3}
                        value={generatedSshBundle.privateKeyPem}
                        className="w-full p-2 rounded-lg bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 font-mono text-[11px]"
                      />
                    </div>
                  )}

                  <form onSubmit={handleRegisterSshKey} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                    <div className="sm:col-span-3">
                      <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                        SSH Key Label
                      </label>
                      <input
                        type="text"
                        value={newSshLabel}
                        onChange={(e) => setNewSshLabel(e.target.value)}
                        placeholder="e.g. Deploy Laptop"
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                      />
                    </div>
                    <div className="sm:col-span-7">
                      <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                        OpenSSH Public Key (ssh-ed25519 ... or ssh-rsa ...)
                      </label>
                      <input
                        type="text"
                        required
                        value={newSshPublicKey}
                        onChange={(e) => setNewSshPublicKey(e.target.value)}
                        placeholder="ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAI... ops@Kenya-Quest-Safari.com"
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-mono"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <button
                        type="submit"
                        disabled={busy}
                        className="w-full px-3 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded-xl text-xs cursor-pointer"
                      >
                        Add SSH Key
                      </button>
                    </div>
                  </form>

                  <div className="space-y-2">
                    {sshKeys.length === 0 && (
                      <p className="text-xs text-slate-500">No SSH keys registered yet.</p>
                    )}
                    {sshKeys.map((sk) => (
                      <div
                        key={sk.id}
                        className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold text-slate-900 dark:text-white">{sk.label}</span>
                              <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[10px]">
                                {sk.algorithm}
                              </span>
                              <code className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                                {sk.fingerprint}
                              </code>
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                              {sk.publicKeyPreview} · Verified {sk.verificationCount}x
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            {sk.algorithm === 'ssh-ed25519' && (
                              <button
                                type="button"
                                onClick={() =>
                                  setTestingSshKeyId(testingSshKeyId === sk.id ? null : sk.id)
                                }
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-xs font-bold cursor-pointer"
                              >
                                Test SSH Challenge
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => deleteSshKey(sk.id)}
                              className="px-2.5 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-xs font-bold cursor-pointer"
                            >
                              Delete
                            </button>
                          </div>
                        </div>

                        {testingSshKeyId === sk.id && (
                          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                            <textarea
                              rows={2}
                              value={testingSshPem}
                              onChange={(e) => setTestingSshPem(e.target.value)}
                              placeholder="Paste matching -----BEGIN PRIVATE KEY----- PEM block to sign challenge..."
                              className="w-full p-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[11px]"
                            />
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleTestSshKeySignature(sk.id)}
                              className="px-3.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-bold cursor-pointer"
                            >
                              Sign &amp; Verify SSH Challenge Now
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 4: MULTI-CUSTOMER REQUIREMENTS & INDEXED DATABASE WORKSPACE */}
            {activeTab === 'requirements' && (
              <div className="space-y-5">
                {/* Summary KPI Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                  <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40">
                    <span className="text-[11px] font-bold uppercase text-slate-500 block">
                      Total Requests
                    </span>
                    <span className="text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                      {requirementStats?.total ?? requirements.length}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40">
                    <span className="text-[11px] font-bold uppercase text-slate-500 block">
                      Submitted / Review
                    </span>
                    <span className="text-lg font-extrabold text-amber-700 dark:text-amber-400 tabular-nums">
                      {(requirementStats?.submitted ?? 0) + (requirementStats?.inReview ?? 0)}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40">
                    <span className="text-[11px] font-bold uppercase text-slate-500 block">
                      Quoted / Confirmed
                    </span>
                    <span className="text-lg font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
                      {(requirementStats?.quoted ?? 0) + (requirementStats?.confirmed ?? 0)}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40">
                    <span className="text-[11px] font-bold uppercase text-slate-500 block">
                      VIP / Urgent Open
                    </span>
                    <span className="text-lg font-extrabold text-rose-700 dark:text-rose-400 tabular-nums">
                      {requirementStats?.vipOrUrgentOpen ?? 0}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 col-span-2 sm:col-span-1">
                    <span className="text-[11px] font-bold uppercase text-slate-500 block">
                      {isStaff ? 'Pipeline (KES)' : 'Est. Budget'}
                    </span>
                    <span className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white tabular-nums">
                      KES {(
                        (requirementStats?.totalQuotedKES || 0) > 0
                          ? requirementStats!.totalQuotedKES
                          : requirementStats?.totalBudgetKES || 0
                      ).toLocaleString()}
                    </span>
                  </div>
                </div>

                {/* Indexed Filter Bar & New Requirement Action */}
                <form
                  onSubmit={handleApplyRequirementFilters}
                  className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/30 flex flex-wrap items-center gap-2"
                >
                  <div className="relative flex-1 min-w-[180px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={reqFilterSearch}
                      onChange={(e) => setReqFilterSearch(e.target.value)}
                      placeholder="Search ID, customer, park, dietary..."
                      className="w-full pl-8 pr-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                    />
                  </div>

                  <select
                    value={reqFilterStatus}
                    onChange={(e) => setReqFilterStatus(e.target.value)}
                    className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                  >
                    <option value="">All Statuses</option>
                    <option value="submitted">Submitted</option>
                    <option value="in_review">In Review</option>
                    <option value="quoted">Quoted</option>
                    <option value="confirmed">Confirmed</option>
                    <option value="fulfilled">Fulfilled</option>
                    <option value="cancelled">Cancelled</option>
                  </select>

                  <select
                    value={reqFilterPriority}
                    onChange={(e) => setReqFilterPriority(e.target.value)}
                    className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                  >
                    <option value="">All Priorities</option>
                    <option value="standard">Standard</option>
                    <option value="urgent">Urgent</option>
                    <option value="vip">VIP</option>
                  </select>

                  <select
                    value={reqFilterCategory}
                    onChange={(e) => setReqFilterCategory(e.target.value)}
                    className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                  >
                    <option value="">All Categories</option>
                    {(Object.keys(CATEGORY_LABELS) as RequirementCategory[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>

                  <button
                    type="submit"
                    disabled={requirementsLoading}
                    className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${requirementsLoading ? 'animate-spin' : ''}`} />
                    <span>Filter</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowNewReqForm((v) => !v)}
                    className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center gap-1 cursor-pointer ml-auto"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{showNewReqForm ? 'Close Form' : 'New Customer Request'}</span>
                  </button>
                </form>

                {/* Collapsible Multi-Requirement Intake Form */}
                {showNewReqForm && (
                  <form
                    onSubmit={handleCreateRequirementSubmit}
                    className="p-5 rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/20 space-y-4 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <h4 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <Sparkles className="w-4 h-4 text-emerald-600" />
                        <span>Submit Custom Multi-Requirement Itinerary Profile</span>
                      </h4>
                      <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400">
                        Idempotent + ACID Locked
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                          Customer Name
                        </label>
                        <input
                          type="text"
                          required
                          value={reqCustomerName}
                          onChange={(e) => setReqCustomerName(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                          Customer Email
                        </label>
                        <input
                          type="email"
                          required
                          value={reqCustomerEmail}
                          onChange={(e) => setReqCustomerEmail(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                          Phone / WhatsApp
                        </label>
                        <input
                          type="tel"
                          required
                          value={reqCustomerPhone}
                          onChange={(e) => setReqCustomerPhone(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                          Category
                        </label>
                        <select
                          value={reqCategory}
                          onChange={(e) => setReqCategory(e.target.value as RequirementCategory)}
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-semibold"
                        >
                          {(Object.keys(CATEGORY_LABELS) as RequirementCategory[]).map((cat) => (
                            <option key={cat} value={cat}>
                              {CATEGORY_LABELS[cat]}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                          Priority Level
                        </label>
                        <select
                          value={reqPriority}
                          onChange={(e) => setReqPriority(e.target.value as RequirementPriority)}
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-semibold"
                        >
                          <option value="standard">Standard</option>
                          <option value="urgent">Urgent</option>
                          <option value="vip">VIP Concierge</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                          Accommodation Tier
                        </label>
                        <select
                          value={reqTier}
                          onChange={(e) => setReqTier(e.target.value as AccommodationTier)}
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-semibold"
                        >
                          {TIER_OPTIONS.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                          Preferred Travel Date
                        </label>
                        <input
                          type="date"
                          required
                          value={reqTravelDate}
                          onChange={(e) => setReqTravelDate(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                          Days
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={60}
                          value={reqDurationDays}
                          onChange={(e) => setReqDurationDays(Math.max(1, Number(e.target.value) || 1))}
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                          Adults
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={100}
                          value={reqAdults}
                          onChange={(e) => setReqAdults(Math.max(1, Number(e.target.value) || 1))}
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                          Children
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={reqChildren}
                          onChange={(e) => setReqChildren(Math.max(0, Number(e.target.value) || 0))}
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                          Rooms
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={50}
                          value={reqRoomsNeeded}
                          onChange={(e) => setReqRoomsNeeded(Math.max(1, Number(e.target.value) || 1))}
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                          Budget (KES)
                        </label>
                        <input
                          type="number"
                          min={5000}
                          step={5000}
                          value={reqBudgetKES}
                          onChange={(e) => setReqBudgetKES(Math.max(5000, Number(e.target.value) || 5000))}
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                          Quote Currency
                        </label>
                        <select
                          value={reqCurrency}
                          onChange={(e) => setReqCurrency(e.target.value as 'KES' | 'USD' | 'EUR')}
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-semibold"
                        >
                          <option value="KES">KES</option>
                          <option value="USD">USD</option>
                          <option value="EUR">EUR</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <span className="block text-[11px] font-bold uppercase text-slate-500 mb-1.5">
                        Target Destinations (Multi-Select)
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {DESTINATION_OPTIONS.map((dest) => {
                          const active = reqDestinations.includes(dest);
                          return (
                            <label
                              key={dest}
                              className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer ${
                                active
                                  ? 'bg-emerald-700 border-emerald-700 text-white'
                                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              <input
                                type="checkbox"
                                className="sr-only"
                                checked={active}
                                onChange={() => toggleArrayOption(setReqDestinations, dest, true)}
                              />
                              <span>{dest}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <span className="text-[11px] font-bold uppercase text-slate-500 mb-1.5 flex items-center gap-1">
                          <Utensils className="w-3 h-3" /> Dietary Needs
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {DIETARY_OPTIONS.map((diet) => (
                            <label
                              key={diet}
                              className="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] flex items-center gap-1.5 cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={reqDietary.includes(diet)}
                                onChange={() => toggleArrayOption(setReqDietary, diet)}
                                className="rounded border-slate-300 text-emerald-600"
                              />
                              <span>{diet}</span>
                            </label>
                          ))}
                        </div>
                      </div>

                      <div>
                        <span className="text-[11px] font-bold uppercase text-slate-500 mb-1.5 flex items-center gap-1">
                          <HeartHandshake className="w-3 h-3" /> Special Requirements
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {SPECIAL_REQ_OPTIONS.map((spec) => (
                            <label
                              key={spec}
                              className="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] flex items-center gap-1.5 cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={reqSpecial.includes(spec)}
                                onChange={() => toggleArrayOption(setReqSpecial, spec)}
                                className="rounded border-slate-300 text-emerald-600"
                              />
                              <span>{spec}</span>
                            </label>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                        Detailed Itinerary Notes & Custom Requests
                      </label>
                      <textarea
                        rows={2}
                        value={reqNotes}
                        onChange={(e) => setReqNotes(e.target.value)}
                        placeholder="Describe flight arrival windows, interconnecting lodge tents, safari guide language, visa deadlines..."
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                      />
                    </div>

                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowNewReqForm(false)}
                        className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-700 text-xs font-bold cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={busy}
                        className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>{busy ? 'Saving...' : 'Save Customer Requirement'}</span>
                      </button>
                    </div>
                  </form>
                )}

                {/* Customer Requirements List */}
                <div className="space-y-3">
                  {requirementsLoading && (
                    <p className="text-xs text-slate-500">Querying indexed backend store...</p>
                  )}
                  {!requirementsLoading && requirements.length === 0 && (
                    <div className="p-6 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500 dark:text-slate-400">
                      No matching customer requirements found. Submit a new custom safari, group event, or concierge requirement above.
                    </div>
                  )}

                  {requirements.map((r) => {
                    const isEditing = editingReqId === r.id;
                    const isLockedForCustomer =
                      !isStaff && (r.status === 'fulfilled' || r.status === 'cancelled');

                    return (
                      <div
                        key={r.id}
                        className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 space-y-3"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs font-black text-emerald-700 dark:text-emerald-400">
                                {r.id}
                              </span>
                              <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
                                v{r.version}
                              </span>
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase ${
                                  r.priority === 'vip'
                                    ? 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300'
                                    : r.priority === 'urgent'
                                    ? 'bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300'
                                    : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                                }`}
                              >
                                {r.priority}
                              </span>
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase ${
                                  r.status === 'confirmed' || r.status === 'fulfilled'
                                    ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
                                    : r.status === 'cancelled'
                                    ? 'bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300'
                                    : r.status === 'quoted'
                                    ? 'bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300'
                                    : 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300'
                                }`}
                              >
                                {r.status.replace('_', ' ')}
                              </span>
                              <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                                {CATEGORY_LABELS[r.category]}
                              </span>
                            </div>

                            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                              {r.customerName} · {r.customerEmail} · {r.customerPhone}
                            </div>

                            <div className="text-xs text-slate-600 dark:text-slate-400 flex flex-wrap gap-x-4 gap-y-1">
                              <span>Date: {r.preferredTravelDate} ({r.durationDays}d)</span>
                              <span>
                                Party: {r.adults} adults{r.children > 0 ? `, ${r.children} children` : ''} · {r.roomsNeeded} room(s)
                              </span>
                              <span>Stay: {r.accommodationTier}</span>
                              <span className="font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                                Budget: KES {r.budgetKES.toLocaleString()} ({r.preferredCurrency})
                              </span>
                            </div>

                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {r.destinations.map((d) => (
                                <span
                                  key={d}
                                  className="px-2 py-0.5 rounded-md bg-emerald-100/80 dark:bg-emerald-950/70 text-emerald-900 dark:text-emerald-300 text-[11px] font-semibold"
                                >
                                  {d}
                                </span>
                              ))}
                              {r.dietaryNeeds.map((d) => (
                                <span
                                  key={d}
                                  className="px-2 py-0.5 rounded-md bg-amber-100/70 dark:bg-amber-950/50 text-amber-900 dark:text-amber-300 text-[11px]"
                                >
                                  Diet: {d}
                                </span>
                              ))}
                              {r.specialRequirements.map((s) => (
                                <span
                                  key={s}
                                  className="px-2 py-0.5 rounded-md bg-slate-200/80 dark:bg-slate-700 text-slate-800 dark:text-slate-200 text-[11px]"
                                >
                                  {s}
                                </span>
                              ))}
                            </div>

                            {r.notes && (
                              <p className="text-xs text-slate-600 dark:text-slate-300 pt-1">
                                {r.notes}
                              </p>
                            )}

                            {(r.quotedAmountKES !== undefined || r.quotedNotes || r.assignedAgentName) && (
                              <div className="mt-2 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800/70 text-xs space-y-0.5">
                                <div className="font-bold text-emerald-800 dark:text-emerald-300 flex flex-wrap gap-3">
                                  {r.quotedAmountKES !== undefined && (
                                    <span>Official Quote: KES {r.quotedAmountKES.toLocaleString()}</span>
                                  )}
                                  {r.assignedAgentName && <span>Agent: {r.assignedAgentName}</span>}
                                </div>
                                {r.quotedNotes && (
                                  <p className="text-slate-600 dark:text-slate-300">{r.quotedNotes}</p>
                                )}
                              </div>
                            )}

                            {isStaff && r.internalStaffNotes && (
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 italic pt-0.5">
                                Staff Note: {r.internalStaffNotes}
                              </div>
                            )}
                          </div>

                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedReqHistoryId(expandedReqHistoryId === r.id ? null : r.id)
                              }
                              className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <History className="w-3.5 h-3.5" />
                              <span>History ({r.history.length})</span>
                            </button>

                            {!isLockedForCustomer && (
                              <button
                                type="button"
                                onClick={() =>
                                  isEditing ? setEditingReqId(null) : startEditingRequirement(r)
                                }
                                className="px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                <span>{isEditing ? 'Close' : isStaff ? 'Quote / Manage' : 'Edit'}</span>
                              </button>
                            )}

                            {user.role === 'admin' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleDeleteRequirement(r.id)}
                                className="px-2.5 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center gap-1 cursor-pointer"
                                title="Delete Requirement"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Optimistic Locking Edit / Staff Quotation Drawer */}
                        {isEditing && (
                          <div className="pt-3 border-t border-slate-200 dark:border-slate-700 space-y-3 text-xs">
                            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                              <div>
                                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                                  Travel Date
                                </label>
                                <input
                                  type="date"
                                  value={editReqTravelDate}
                                  onChange={(e) => setEditReqTravelDate(e.target.value)}
                                  className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                                  Days
                                </label>
                                <input
                                  type="number"
                                  min={1}
                                  max={60}
                                  value={editReqDurationDays}
                                  onChange={(e) =>
                                    setEditReqDurationDays(Math.max(1, Number(e.target.value) || 1))
                                  }
                                  className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                                  Adults / Kids
                                </label>
                                <div className="flex gap-1.5">
                                  <input
                                    type="number"
                                    min={1}
                                    value={editReqAdults}
                                    onChange={(e) =>
                                      setEditReqAdults(Math.max(1, Number(e.target.value) || 1))
                                    }
                                    className="w-1/2 px-2 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                                  />
                                  <input
                                    type="number"
                                    min={0}
                                    value={editReqChildren}
                                    onChange={(e) =>
                                      setEditReqChildren(Math.max(0, Number(e.target.value) || 0))
                                    }
                                    className="w-1/2 px-2 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                                  />
                                </div>
                              </div>
                              <div>
                                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                                  Stay Tier
                                </label>
                                <select
                                  value={editReqTier}
                                  onChange={(e) =>
                                    setEditReqTier(e.target.value as AccommodationTier)
                                  }
                                  className="w-full px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                                >
                                  {TIER_OPTIONS.map((t) => (
                                    <option key={t} value={t}>
                                      {t}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                                  Budget (KES)
                                </label>
                                <input
                                  type="number"
                                  min={5000}
                                  value={editReqBudgetKES}
                                  onChange={(e) =>
                                    setEditReqBudgetKES(Math.max(5000, Number(e.target.value) || 5000))
                                  }
                                  className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                                />
                              </div>
                            </div>

                            {isStaff && (
                              <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 space-y-2.5">
                                <span className="text-[11px] font-bold uppercase text-emerald-700 dark:text-emerald-400 block">
                                  Staff Quotation & Lifecycle Controls (Lock v{editReqExpectedVersion})
                                </span>
                                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                                  <div>
                                    <label className="block text-[11px] font-bold text-slate-500 mb-1">
                                      Status
                                    </label>
                                    <select
                                      value={editReqStatus}
                                      onChange={(e) =>
                                        setEditReqStatus(e.target.value as RequirementStatus)
                                      }
                                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-semibold"
                                    >
                                      <option value="submitted">Submitted</option>
                                      <option value="in_review">In Review</option>
                                      <option value="quoted">Quoted</option>
                                      <option value="confirmed">Confirmed</option>
                                      <option value="fulfilled">Fulfilled</option>
                                      <option value="cancelled">Cancelled</option>
                                    </select>
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-bold text-slate-500 mb-1">
                                      Priority
                                    </label>
                                    <select
                                      value={editReqPriority}
                                      onChange={(e) =>
                                        setEditReqPriority(e.target.value as RequirementPriority)
                                      }
                                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-semibold"
                                    >
                                      <option value="standard">Standard</option>
                                      <option value="urgent">Urgent</option>
                                      <option value="vip">VIP</option>
                                    </select>
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-bold text-slate-500 mb-1">
                                      Quote Amount (KES)
                                    </label>
                                    <input
                                      type="number"
                                      min={1000}
                                      value={editReqQuotedKES}
                                      onChange={(e) => setEditReqQuotedKES(e.target.value)}
                                      placeholder="e.g. 185000"
                                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-bold text-slate-500 mb-1">
                                      Assigned Agent
                                    </label>
                                    <input
                                      type="text"
                                      value={editReqAgentName}
                                      onChange={(e) => setEditReqAgentName(e.target.value)}
                                      placeholder="Agent Name"
                                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                                    />
                                  </div>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                  <input
                                    type="text"
                                    value={editReqQuotedNotes}
                                    onChange={(e) => setEditReqQuotedNotes(e.target.value)}
                                    placeholder="Customer-visible quote inclusions & validity..."
                                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                                  />
                                  <input
                                    type="text"
                                    value={editReqStaffNotes}
                                    onChange={(e) => setEditReqStaffNotes(e.target.value)}
                                    placeholder="Internal staff-only logistics notes..."
                                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                                  />
                                </div>
                              </div>
                            )}

                            <div>
                              <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                                Customer Notes
                              </label>
                              <textarea
                                rows={2}
                                value={editReqNotes}
                                onChange={(e) => setEditReqNotes(e.target.value)}
                                className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                              />
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-[11px] font-mono text-slate-500">
                                Optimistic Concurrency Check: expectedVersion={editReqExpectedVersion}
                              </span>
                              <div className="flex items-center gap-2">
                                {r.status !== 'cancelled' && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => handleCancelRequirement(r)}
                                    className="px-3 py-1.5 rounded-xl bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 font-bold cursor-pointer"
                                  >
                                    Cancel Request
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleSaveRequirementUpdate(r)}
                                  className="px-4 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer"
                                >
                                  Save Atomic Update
                                </button>
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Revision History Timeline */}
                        {expandedReqHistoryId === r.id && r.history.length > 0 && (
                          <div className="pt-3 border-t border-slate-200 dark:border-slate-700 space-y-1.5">
                            <span className="text-[11px] font-bold uppercase text-slate-500">
                              Requirement Audit Timeline
                            </span>
                            {r.history.map((h) => (
                              <div
                                key={`${r.id}-v${h.version}`}
                                className="text-xs text-slate-600 dark:text-slate-300 flex flex-wrap justify-between gap-2"
                              >
                                <span>
                                  <strong>v{h.version}</strong>: {h.summary} ({h.updatedBy})
                                </span>
                                <span className="text-slate-400">
                                  {new Date(h.updatedAt).toLocaleString()}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Admin Database Health, Secondary Indexes & Verified Snapshots */}
                {isStaff && dbHealth && (
                  <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 space-y-4 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-xl bg-emerald-600/15 border border-emerald-500/30 flex items-center justify-center text-emerald-700 dark:text-emerald-400">
                          <Database className="w-4 h-4" />
                        </div>
                        <div>
                          <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                            Backend Database Engine &amp; Index Health
                          </h4>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {dbHealth.engine} · Store {(dbHealth.databaseFileBytes / 1024).toFixed(1)} KB
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void refreshDbHealth()}
                          className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Refresh</span>
                        </button>
                        {user.role === 'admin' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={handleTriggerDbSnapshot}
                            className="px-3.5 py-1.5 rounded-xl bg-slate-900 dark:bg-emerald-700 hover:bg-slate-800 dark:hover:bg-emerald-600 text-white font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Create DB Snapshot Now</span>
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                      <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                        <span className="text-[10px] font-bold uppercase text-slate-500 block">
                          Requirements
                        </span>
                        <span className="font-mono font-extrabold text-emerald-700 dark:text-emerald-400">
                          {dbHealth.collections.customerRequirements} records
                        </span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                        <span className="text-[10px] font-bold uppercase text-slate-500 block">
                          Bookings / Users
                        </span>
                        <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                          {dbHealth.collections.bookings} / {dbHealth.collections.users}
                        </span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                        <span className="text-[10px] font-bold uppercase text-slate-500 block">
                          Owner Index Keys
                        </span>
                        <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                          {dbHealth.indexes.ownersIndexed}
                        </span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                        <span className="text-[10px] font-bold uppercase text-slate-500 block">
                          Status / Dest Index
                        </span>
                        <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                          {dbHealth.indexes.statusesIndexed} / {dbHealth.indexes.destinationsIndexed}
                        </span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                        <span className="text-[10px] font-bold uppercase text-slate-500 block">
                          Idempotency Guard
                        </span>
                        <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                          {dbHealth.collections.idempotencyKeys} cached
                        </span>
                      </div>
                    </div>

                    {dbHealth.snapshots.length > 0 && (
                      <div className="space-y-1">
                        <span className="text-[11px] font-bold uppercase text-slate-500 block">
                          Recent Rotating Snapshots (Max 5 Retained)
                        </span>
                        {dbHealth.snapshots.map((s) => (
                          <div
                            key={s.fileName}
                            className="flex flex-wrap justify-between gap-2 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 font-mono text-[11px]"
                          >
                            <span className="text-emerald-700 dark:text-emerald-400">{s.fileName}</span>
                            <span className="text-slate-500">
                              {(s.sizeBytes / 1024).toFixed(1)} KB · {new Date(s.createdAt).toLocaleString()}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* TAB 5: SECURITY AUDIT LOG */}
            {activeTab === 'audit' && (
              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {auditLogs.length === 0 && (
                  <p className="text-xs text-slate-500">No security audit events recorded yet.</p>
                )}
                {auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400 mr-2">
                        {log.action}
                      </span>
                      <span className="text-slate-700 dark:text-slate-200">{log.detail}</span>
                    </div>
                    <span className="text-[11px] text-slate-400">
                      {new Date(log.createdAt).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
