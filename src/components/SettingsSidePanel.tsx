import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Settings,
  ShieldCheck,
  KeyRound,
  Lock,
  RefreshCw,
  Globe,
  Server,
  Network,
  Eye,
  EyeOff,
  Check,
  Copy,
  AlertCircle,
  CheckCircle2,
  QrCode,
  LogOut,
  ExternalLink,
  RotateCw,
  Download,
} from 'lucide-react';
import { useAuth, MfaEnrollmentData } from '../context/AuthContext';
import type { AccountSecurityTab } from './AccountSecurityModal';
import type {
  DnsProvider,
  NetworkSecuritySettings,
  ProxyType,
  UpdateChannel,
  VpnPolicyMode,
  VpnProtocol,
} from '../types/tour';
import { runEncryptedHandshakeAndVerify, E2eeVerificationResult } from '../utils/endpointCrypto';

export type SettingsSectionId =
  | 'security'
  | 'mfa'
  | 'password'
  | 'version'
  | 'vpn'
  | 'dns'
  | 'proxy';

interface SettingsSidePanelProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenAccountSecurity: (tab?: AccountSecurityTab) => void;
}

const SECTION_ITEMS: Array<{
  id: SettingsSectionId;
  label: string;
  sublabel: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'security', label: 'Security', sublabel: 'E2EE, keys & session', icon: ShieldCheck },
  { id: 'mfa', label: 'Multi-Factor Auth', sublabel: '2FA & recovery codes', icon: KeyRound },
  { id: 'password', label: 'Password', sublabel: 'Credential & strength', icon: Lock },
  { id: 'version', label: 'Version & Update', sublabel: 'Release & diagnostics', icon: RefreshCw },
  { id: 'vpn', label: 'VPN', sublabel: 'Tunnel & leak guard', icon: Globe },
  { id: 'dns', label: 'DNS', sublabel: 'DoH & DNSSEC resolver', icon: Server },
  { id: 'proxy', label: 'Proxy', sublabel: 'Gateway & bypass rules', icon: Network },
];

const DNS_PROVIDER_META: Record<
  DnsProvider,
  { name: string; address: string; note: string }
> = {
  system: {
    name: 'System Default Resolver',
    address: 'OS / ISP Assigned',
    note: 'Uses the device or local network DNS without custom encrypted encapsulation.',
  },
  cloudflare_doh: {
    name: 'Cloudflare DoH',
    address: 'https://1.1.1.1/dns-query',
    note: 'Fast encrypted DNS-over-HTTPS with low East Africa peering latency.',
  },
  quad9_doh: {
    name: 'Quad9 Secure DoH',
    address: 'https://dns.quad9.net/dns-query',
    note: 'Encrypted DoH with real-time malicious domain & phishing blocking.',
  },
  google_dot: {
    name: 'Google Public DNS (DoT/DoH)',
    address: 'https://dns.google/dns-query',
    note: 'Strict DNSSEC-validating resolver with global anycast routing.',
  },
  custom_doh: {
    name: 'Custom HTTPS DoH Endpoint',
    address: 'User-defined HTTPS URI',
    note: 'Point DNS lookups to a corporate or private public-IP DNS-over-HTTPS endpoint.',
  },
};

const GATEWAY_PRESETS = [
  'Nairobi KE-01 (Auto)',
  'Mombasa Coastal KE-02',
  'Frankfurt EU-01',
  'London UK-01',
  'Zurich CH-01',
];

function evaluatePasswordStrength(pwd: string): {
  score: number;
  label: string;
  checks: { length: boolean; upperLower: boolean; number: boolean; symbol: boolean };
} {
  const checks = {
    length: pwd.length >= 8,
    upperLower: /[a-z]/.test(pwd) && /[A-Z]/.test(pwd),
    number: /\d/.test(pwd),
    symbol: /[^a-zA-Z0-9]/.test(pwd),
  };
  const score = Object.values(checks).filter(Boolean).length;
  const label =
    pwd.length === 0
      ? 'Not entered'
      : score <= 1
        ? 'Weak'
        : score === 2
          ? 'Fair'
          : score === 3
            ? 'Strong'
            : 'Very Strong';
  return { score, label, checks };
}

export const SettingsSidePanel: React.FC<SettingsSidePanelProps> = ({
  isOpen,
  onClose,
  onOpenAccountSecurity,
}) => {
  const {
    user,
    mfaVerified,
    logout,
    startMfaEnrollment,
    confirmMfaEnrollment,
    regenerateRecoveryCodes,
    disableMfa,
    changePassword,
    securityStatus,
    fetchSecurityStatus,
    networkSettings,
    systemVersion,
    networkInspection,
    updateNetworkSettings,
    checkAppUpdates,
    inspectNetworkConnection,
  } = useAuth();

  const [activeSection, setActiveSection] = useState<SettingsSectionId>('security');
  const [draft, setDraft] = useState<NetworkSecuritySettings>(networkSettings);
  const [bypassInput, setBypassInput] = useState(
    networkSettings.proxy.bypassList.join(', ')
  );
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Security probe state
  const [e2eeResult, setE2eeResult] = useState<E2eeVerificationResult | null>(null);

  // MFA inline enrollment state
  const [enrollmentData, setEnrollmentData] = useState<MfaEnrollmentData | null>(null);
  const [enrollCode, setEnrollCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showDisableMfa, setShowDisableMfa] = useState(false);
  const [disableCode, setDisableCode] = useState('');
  const [disablePwd, setDisablePwd] = useState('');

  // Password inline form state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPwd, setShowCurrentPwd] = useState(false);
  const [showNewPwd, setShowNewPwd] = useState(false);

  // Service worker update indicator
  const [swRefreshing, setSwRefreshing] = useState(false);

  useEffect(() => {
    setDraft(networkSettings);
    setBypassInput(networkSettings.proxy.bypassList.join(', '));
  }, [networkSettings]);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    void fetchSecurityStatus().catch(() => {});
    void inspectNetworkConnection().catch(() => {});
    if (!systemVersion) {
      void checkAppUpdates().catch(() => {});
    }
  }, [isOpen, fetchSecurityStatus, inspectNetworkConnection, checkAppUpdates, systemVersion]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const hasUnsavedNetworkChanges = useMemo(() => {
    const parsedBypass = bypassInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const candidate: NetworkSecuritySettings = {
      ...draft,
      proxy: {
        ...draft.proxy,
        bypassList: parsedBypass,
      },
    };
    return JSON.stringify({
      vpn: candidate.vpn,
      dns: candidate.dns,
      proxy: candidate.proxy,
      updates: { channel: candidate.updates.channel, autoCheck: candidate.updates.autoCheck },
    }) !==
      JSON.stringify({
        vpn: networkSettings.vpn,
        dns: networkSettings.dns,
        proxy: networkSettings.proxy,
        updates: {
          channel: networkSettings.updates.channel,
          autoCheck: networkSettings.updates.autoCheck,
        },
      });
  }, [bypassInput, draft, networkSettings]);

  const passwordStrength = useMemo(() => evaluatePasswordStrength(newPassword), [newPassword]);

  const handleCopy = (id: string, text: string) => {
    if (!navigator.clipboard) return;
    void navigator.clipboard.writeText(text);
    setCopiedKey(id);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleRunSecurityTest = async () => {
    setBusy(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const [probe] = await Promise.all([
        runEncryptedHandshakeAndVerify('SafariQuest Settings Side Panel E2EE Probe'),
        inspectNetworkConnection(),
      ]);
      setE2eeResult(probe);
      setSuccessMsg('512-bit E2EE handshake & TLS channel verified.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not complete E2EE verification.');
    } finally {
      setBusy(false);
    }
  };

  const handleStartMfaEnroll = async () => {
    setBusy(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const data = await startMfaEnrollment();
      setEnrollmentData(data);
      setEnrollCode('');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to initiate authenticator enrollment.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmMfaEnroll = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const codes = await confirmMfaEnrollment(enrollCode.trim());
      setRecoveryCodes(codes);
      setEnrollmentData(null);
      setEnrollCode('');
      setSuccessMsg('Two-factor authentication is now active. Store your backup codes safely.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Invalid 6-digit authenticator code.');
    } finally {
      setBusy(false);
    }
  };

  const handleRegenerateCodes = async () => {
    setBusy(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const codes = await regenerateRecoveryCodes();
      setRecoveryCodes(codes);
      setSuccessMsg('New single-use recovery codes generated.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not regenerate recovery codes.');
    } finally {
      setBusy(false);
    }
  };

  const handleDisableMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await disableMfa({
        code: disableCode.trim() || undefined,
        password: disablePwd || undefined,
      });
      setShowDisableMfa(false);
      setDisableCode('');
      setDisablePwd('');
      setRecoveryCodes(null);
      setSuccessMsg('Multi-factor authentication has been turned off.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to verify disable confirmation.');
    } finally {
      setBusy(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    if (newPassword.length < 8) {
      setErrorMsg('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('New password and confirmation do not match.');
      return;
    }
    setBusy(true);
    try {
      await changePassword({
        currentPassword: user?.hasPassword ? currentPassword : undefined,
        newPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setSuccessMsg('Account password updated securely with salted scrypt hashing.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not update password.');
    } finally {
      setBusy(false);
    }
  };

  const handleCheckUpdates = async (channelOverride?: UpdateChannel) => {
    setBusy(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const ch = channelOverride || draft.updates.channel;
      const info = await checkAppUpdates(ch);
      setSuccessMsg(
        info.updateAvailable
          ? `Preview update v${info.latestVersion} is available on the ${info.channel} channel.`
          : `Running latest version v${info.currentVersion} (${info.buildId}).`
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to check for updates.');
    } finally {
      setBusy(false);
    }
  };

  const handleRefreshAppShell = async () => {
    setSwRefreshing(true);
    setErrorMsg(null);
    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg) {
          await reg.update();
          if (reg.waiting) {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          }
        }
      }
      setSuccessMsg('Service worker cache checked. Reloading assets...');
      setTimeout(() => {
        window.location.reload();
      }, 650);
    } catch {
      setSwRefreshing(false);
      setErrorMsg('Unable to check offline service worker registration in this preview context.');
    }
  };

  const handleSaveNetworkPolicy = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!user) {
      setErrorMsg('Please sign in first to persist VPN, DNS, and Proxy policies to your account.');
      return;
    }
    setBusy(true);
    try {
      const parsedBypass = bypassInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const payload: NetworkSecuritySettings = {
        ...draft,
        proxy: {
          ...draft.proxy,
          bypassList: parsedBypass,
        },
      };
      const saved = await updateNetworkSettings(payload);
      setDraft(saved);
      setBypassInput(saved.proxy.bypassList.join(', '));
      setSuccessMsg(`Security & network policy saved (Revision ${saved.revision}).`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to save network security settings.');
    } finally {
      setBusy(false);
    }
  };

  const handleResetDraft = () => {
    setDraft(networkSettings);
    setBypassInput(networkSettings.proxy.bypassList.join(', '));
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  return (
    <div
      aria-hidden={!isOpen}
      className={`fixed inset-0 z-[70] transition-opacity duration-200 ${
        isOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
      }`}
    >
      {/* Backdrop */}
      <div
        onClick={onClose}
        className="absolute inset-0 bg-slate-950/60 backdrop-blur-xs"
      />

      {/* Slide-over Side Panel */}
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Security & Network Settings Side Panel"
        className={`absolute inset-y-0 right-0 w-full max-w-3xl bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col transform transition-transform duration-200 ease-out ${
          isOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        {/* Top Bar */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-emerald-50 dark:bg-emerald-950/70 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center shrink-0">
              <Settings className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 dark:text-white truncate">
                Security, MFA &amp; Network Settings
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {user
                  ? `${user.fullName} · ${user.email}`
                  : 'Sign in to sync MFA, password & routing settings across sessions'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Settings side panel"
            className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mobile Horizontal Section Strip */}
        <div className="md:hidden border-b border-slate-200 dark:border-slate-800 px-3 py-2 flex items-center gap-1.5 overflow-x-auto shrink-0 bg-slate-50 dark:bg-slate-950/60">
          {SECTION_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveSection(item.id);
                  setErrorMsg(null);
                  setSuccessMsg(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-emerald-700 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Main Split Layout */}
        <div className="flex-1 min-h-0 flex">
          {/* Desktop Left Rail Navigation */}
          <nav
            aria-label="Settings Categories"
            className="hidden md:flex flex-col w-56 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3 gap-1 overflow-y-auto"
          >
            {SECTION_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveSection(item.id);
                    setErrorMsg(null);
                    setSuccessMsg(null);
                  }}
                  className={`w-full text-left px-3 py-2.5 rounded-lg flex items-start gap-2.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                    active
                      ? 'bg-white dark:bg-slate-800 text-emerald-800 dark:text-emerald-300 shadow-xs border border-slate-200 dark:border-slate-700'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60 border border-transparent'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 mt-0.5 shrink-0 ${
                      active
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-bold leading-tight truncate">{item.label}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5 truncate">
                      {item.sublabel}
                    </div>
                  </div>
                </button>
              );
            })}

            <div className="mt-auto pt-3 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAccountSecurity('crypto');
                }}
                className="w-full px-3 py-2 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between cursor-pointer"
              >
                <span>API Keys &amp; SSH</span>
                <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAccountSecurity('audit');
                }}
                className="w-full px-3 py-2 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between cursor-pointer"
              >
                <span>Security Audit Log</span>
                <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
              </button>
            </div>
          </nav>

          {/* Right Content Pane */}
          <div className="flex-1 min-w-0 flex flex-col">
            <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
              {/* Inline feedback banners */}
              {errorMsg && (
                <div className="flex items-start gap-2.5 p-3 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                  <span>{errorMsg}</span>
                </div>
              )}
              {successMsg && (
                <div className="flex items-start gap-2.5 p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                  <span>{successMsg}</span>
                </div>
              )}

              {/* 1. SECURITY SECTION */}
              {activeSection === 'security' && (
                <div className="space-y-5">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      Security &amp; Session Posture
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Inspect endpoint transport encryption, account protection checks, and key vaults.
                    </p>
                  </div>

                  {/* Account session summary */}
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800">
                    <div className="p-4 flex items-center justify-between gap-4">
                      <div>
                        <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                          Account Session
                        </div>
                        <div className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                          {user ? `${user.fullName} (${user.role})` : 'Guest browsing session'}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {user
                            ? `MFA ${user.mfaEnabled ? 'enabled' : 'not enabled'} · Session ${
                                mfaVerified ? 'verified' : 'pending'
                              }`
                            : 'Sign in to enable MFA, password management, and persisted network policies.'}
                        </div>
                      </div>
                      {user ? (
                        <button
                          type="button"
                          onClick={() => void logout()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 hover:bg-rose-100 dark:hover:bg-rose-900/50 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          <span>Sign Out</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenAccountSecurity('security');
                          }}
                          className="px-3.5 py-2 rounded-lg text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Sign In / Register
                        </button>
                      )}
                    </div>

                    <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                      <div>
                        <div className="text-slate-500 dark:text-slate-400">Cipher Suite</div>
                        <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                          {securityStatus?.cipherSuite || 'AES-256-GCM + HKDF-SHA512'}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500 dark:text-slate-400">API Key &amp; SSH Engine</div>
                        <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
                          {securityStatus
                            ? `${securityStatus.apiKeyEntropyBits}-bit API · ${securityStatus.sshHostAlgorithm}`
                            : '512-bit API · Ed25519 SSH'}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500 dark:text-slate-400">Active E2EE Handshakes</div>
                        <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
                          {securityStatus?.encryptedRequestsVerified ?? 0} verified
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500 dark:text-slate-400">Transport Protocol</div>
                        <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                          {networkInspection?.protocol || 'Inspecting...'}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Interactive actions */}
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleRunSecurityTest}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      <span>{busy ? 'Testing...' : 'Verify E2EE & Connection'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenAccountSecurity('crypto');
                      }}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                    >
                      <span>Open API Keys &amp; SSH Vault</span>
                    </button>
                  </div>

                  {e2eeResult && (
                    <div className="rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3.5 text-xs space-y-1">
                      <div className="font-bold text-emerald-700 dark:text-emerald-400">
                        Verified Channel: {e2eeResult.channelId}
                      </div>
                      <div className="text-slate-600 dark:text-slate-300 tabular-nums">
                        Cipher: {e2eeResult.decryptedResponse.cipherSuite} · Verified:{' '}
                        {e2eeResult.decryptedResponse.serverTimestamp}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* 2. MULTI-FACTOR AUTHENTICATION SECTION */}
              {activeSection === 'mfa' && (
                <div className="space-y-5">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      Multi-Factor Authentication (2FA)
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Protect your bookings, saved requirements, and API vault with a TOTP authenticator app and recovery codes.
                    </p>
                  </div>

                  {!user ? (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
                      <div className="text-sm font-semibold text-slate-900 dark:text-white">
                        Sign in to manage Multi-Factor Authentication
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Authenticator QR enrollment and single-use backup recovery codes require an authenticated SafariQuest session.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenAccountSecurity('security');
                        }}
                        className="px-4 py-2 rounded-lg text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 cursor-pointer"
                      >
                        Open Sign-In Window
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            2FA Status
                          </div>
                          <div className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                            {user.mfaEnabled
                              ? `Enabled (${user.mfaMethod.toUpperCase()})`
                              : 'Not enabled'}
                          </div>
                          {user.mfaEnabled && (
                            <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                              {user.backupCodesRemaining} recovery codes remaining
                            </div>
                          )}
                        </div>

                        {!user.mfaEnabled && !enrollmentData && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={handleStartMfaEnroll}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                          >
                            <QrCode className="w-4 h-4" />
                            <span>Enable Authenticator 2FA</span>
                          </button>
                        )}

                        {user.mfaEnabled && (
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={handleRegenerateCodes}
                              className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                            >
                              Rotate Recovery Codes
                            </button>
                            <button
                              type="button"
                              onClick={() => setShowDisableMfa((v) => !v)}
                              className="px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 hover:bg-rose-100 dark:hover:bg-rose-900/50 cursor-pointer"
                            >
                              Turn Off 2FA
                            </button>
                          </div>
                        )}
                      </div>

                      {enrollmentData && (
                        <form
                          onSubmit={handleConfirmMfaEnroll}
                          className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/20 p-4 space-y-4"
                        >
                          <div className="text-xs font-bold text-slate-900 dark:text-white">
                            Step 1: Scan QR Code in Google Authenticator or Authy
                          </div>
                          <div className="flex flex-col sm:flex-row gap-4 items-start">
                            <img
                              src={enrollmentData.qrDataUrl}
                              alt="2FA Authenticator QR Code"
                              className="w-36 h-36 rounded-lg border border-slate-200 dark:border-slate-700 bg-white p-1.5 shrink-0"
                            />
                            <div className="space-y-2 flex-1 min-w-0 text-xs">
                              <p className="text-slate-600 dark:text-slate-300">
                                Can&apos;t scan? Copy the manual secret key below into your authenticator app:
                              </p>
                              <div className="flex items-center gap-2">
                                <code className="px-2.5 py-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-[11px] text-slate-800 dark:text-slate-200 break-all">
                                  {enrollmentData.secret}
                                </code>
                                <button
                                  type="button"
                                  onClick={() => handleCopy('totp-secret', enrollmentData.secret)}
                                  className="p-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-emerald-600 cursor-pointer"
                                  title="Copy TOTP secret"
                                >
                                  {copiedKey === 'totp-secret' ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              </div>
                            </div>
                          </div>

                          <div className="space-y-2">
                            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                              Step 2: Enter 6-Digit Verification Code
                            </label>
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                inputMode="numeric"
                                maxLength={6}
                                value={enrollCode}
                                onChange={(e) => setEnrollCode(e.target.value.replace(/\D/g, ''))}
                                placeholder="123456"
                                required
                                className="w-40 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                              />
                              <button
                                type="submit"
                                disabled={busy || enrollCode.length < 6}
                                className="px-4 py-2 rounded-lg text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                              >
                                Activate 2FA
                              </button>
                              <button
                                type="button"
                                onClick={() => setEnrollmentData(null)}
                                className="px-3 py-2 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        </form>
                      )}

                      {recoveryCodes && recoveryCodes.length > 0 && (
                        <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/30 p-4 space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-amber-900 dark:text-amber-200">
                              Single-Use Backup Recovery Codes
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopy('recovery-codes', recoveryCodes.join('\n'))}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 cursor-pointer"
                            >
                              {copiedKey === 'recovery-codes' ? (
                                <Check className="w-3 h-3" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>Copy All</span>
                            </button>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            {recoveryCodes.map((code) => (
                              <code
                                key={code}
                                className="px-2 py-1.5 rounded bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 text-center font-mono text-xs tabular-nums text-slate-900 dark:text-slate-100"
                              >
                                {code}
                              </code>
                            ))}
                          </div>
                        </div>
                      )}

                      {showDisableMfa && user.mfaEnabled && (
                        <form
                          onSubmit={handleDisableMfa}
                          className="rounded-xl border border-rose-200 dark:border-rose-800 p-4 space-y-3"
                        >
                          <div className="text-xs font-bold text-rose-800 dark:text-rose-200">
                            Confirm Identity to Turn Off 2FA
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <input
                              type="text"
                              value={disableCode}
                              onChange={(e) => setDisableCode(e.target.value)}
                              placeholder="6-digit 2FA or backup code"
                              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500"
                            />
                            {user.hasPassword && (
                              <input
                                type="password"
                                value={disablePwd}
                                onChange={(e) => setDisablePwd(e.target.value)}
                                placeholder="Or enter account password"
                                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500"
                              />
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="submit"
                              disabled={busy}
                              className="px-3.5 py-2 rounded-lg text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
                            >
                              Confirm Disable 2FA
                            </button>
                            <button
                              type="button"
                              onClick={() => setShowDisableMfa(false)}
                              className="px-3 py-2 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* 3. PASSWORD SECTION */}
              {activeSection === 'password' && (
                <div className="space-y-5">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      Password &amp; Credential Policy
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Passwords are salted and hashed with scrypt on the backend. Minimum 8 characters recommended with mixed case, numbers, and symbols.
                    </p>
                  </div>

                  {!user ? (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
                      <div className="text-sm font-semibold text-slate-900 dark:text-white">
                        Sign in to update your password
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenAccountSecurity('security');
                        }}
                        className="px-4 py-2 rounded-lg text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 cursor-pointer"
                      >
                        Sign In / Create Account
                      </button>
                    </div>
                  ) : (
                    <form onSubmit={handlePasswordSubmit} className="space-y-4">
                      {user.hasPassword && (
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                            Current Password
                          </label>
                          <div className="relative">
                            <input
                              type={showCurrentPwd ? 'text' : 'password'}
                              value={currentPassword}
                              onChange={(e) => setCurrentPassword(e.target.value)}
                              required
                              autoComplete="current-password"
                              className="w-full px-3 py-2 pr-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                            />
                            <button
                              type="button"
                              onClick={() => setShowCurrentPwd((v) => !v)}
                              aria-label="Toggle current password visibility"
                              className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                            >
                              {showCurrentPwd ? (
                                <EyeOff className="w-4 h-4" />
                              ) : (
                                <Eye className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        </div>
                      )}

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                          {user.hasPassword ? 'New Password' : 'Set Account Password'}
                        </label>
                        <div className="relative">
                          <input
                            type={showNewPwd ? 'text' : 'password'}
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            required
                            minLength={8}
                            autoComplete="new-password"
                            className="w-full px-3 py-2 pr-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                          />
                          <button
                            type="button"
                            onClick={() => setShowNewPwd((v) => !v)}
                            aria-label="Toggle new password visibility"
                            className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                          >
                            {showNewPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>

                        {/* Honest strength bar */}
                        <div className="mt-2 space-y-1.5">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-slate-500 dark:text-slate-400">Strength</span>
                            <span className="font-semibold text-slate-700 dark:text-slate-200">
                              {passwordStrength.label}
                            </span>
                          </div>
                          <div className="grid grid-cols-4 gap-1.5 h-1.5">
                            {[1, 2, 3, 4].map((step) => (
                              <div
                                key={step}
                                className={`rounded-full transition-colors ${
                                  passwordStrength.score >= step
                                    ? passwordStrength.score <= 1
                                      ? 'bg-rose-500'
                                      : passwordStrength.score === 2
                                        ? 'bg-amber-500'
                                        : 'bg-emerald-600'
                                    : 'bg-slate-200 dark:bg-slate-800'
                                }`}
                              />
                            ))}
                          </div>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                          Confirm New Password
                        </label>
                        <input
                          type="password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          required
                          minLength={8}
                          autoComplete="new-password"
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={busy || newPassword.length < 8}
                        className="px-4 py-2 rounded-lg text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                      >
                        {busy ? 'Updating...' : user.hasPassword ? 'Update Password' : 'Save Password'}
                      </button>
                    </form>
                  )}
                </div>
              )}

              {/* 4. VERSION & UPDATE SECTION */}
              {activeSection === 'version' && (
                <div className="space-y-5">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      Version &amp; Application Updates
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Inspect active build version, choose update channel, verify offline cache, and read recent changelogs.
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800">
                    <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                      <div>
                        <div className="text-slate-500 dark:text-slate-400">Installed Version</div>
                        <div className="text-base font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                          v{systemVersion?.currentVersion || '2.4.0'}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                          Build {systemVersion?.buildId || 'SQ-2026.12.07-B240'}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500 dark:text-slate-400">Latest Check</div>
                        <div className="text-sm font-bold text-emerald-700 dark:text-emerald-400 mt-0.5 tabular-nums">
                          {systemVersion
                            ? systemVersion.updateAvailable
                              ? `v${systemVersion.latestVersion} available`
                              : `Up to date (v${systemVersion.latestVersion})`
                            : 'Ready to verify'}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                          {systemVersion?.checkedAt
                            ? `Checked ${new Date(systemVersion.checkedAt).toLocaleTimeString()}`
                            : 'Click Check for Updates'}
                        </div>
                      </div>
                    </div>

                    <div className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div>
                        <div className="font-semibold text-slate-800 dark:text-slate-100">
                          Release Channel
                        </div>
                        <div className="text-slate-500 dark:text-slate-400">
                          Stable receives verified production releases; Beta previews upcoming updates.
                        </div>
                      </div>
                      <div className="flex items-center border border-slate-200 dark:border-slate-700 rounded-lg p-0.5 bg-slate-50 dark:bg-slate-800 font-semibold">
                        {(['stable', 'beta'] as UpdateChannel[]).map((ch) => (
                          <button
                            key={ch}
                            type="button"
                            onClick={() => {
                              setDraft((prev) => ({
                                ...prev,
                                updates: { ...prev.updates, channel: ch },
                              }));
                              void handleCheckUpdates(ch);
                            }}
                            className={`px-3 py-1 rounded capitalize cursor-pointer ${
                              draft.updates.channel === ch
                                ? 'bg-white dark:bg-slate-700 text-emerald-800 dark:text-emerald-300 font-bold shadow-xs'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {ch}
                          </button>
                        ))}
                      </div>
                    </div>

                    <label className="p-4 flex items-center justify-between gap-3 text-xs cursor-pointer">
                      <div>
                        <div className="font-semibold text-slate-800 dark:text-slate-100">
                          Automatic Background Update Checks
                        </div>
                        <div className="text-slate-500 dark:text-slate-400">
                          Query release manifest automatically when launching SafariQuest.
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={draft.updates.autoCheck}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            updates: { ...prev.updates, autoCheck: e.target.checked },
                          }))
                        }
                        className="w-4 h-4 accent-emerald-600 rounded cursor-pointer"
                      />
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleCheckUpdates()}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                    >
                      <RotateCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                      <span>Check for Updates</span>
                    </button>
                    <button
                      type="button"
                      disabled={swRefreshing}
                      onClick={() => void handleRefreshAppShell()}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{swRefreshing ? 'Updating Cache...' : 'Sync Offline App Cache'}</span>
                    </button>
                  </div>

                  {/* Release Changelog */}
                  <div className="space-y-2.5">
                    <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      Recent Release Notes
                    </div>
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800">
                      {(systemVersion?.releaseNotes || []).map((rel) => (
                        <div key={rel.version} className="p-3.5 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-slate-900 dark:text-white tabular-nums">
                              v{rel.version} · {rel.title}
                            </span>
                            <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                              {rel.releasedAt}
                            </span>
                          </div>
                          <ul className="space-y-1 text-[11px] text-slate-600 dark:text-slate-300 list-disc pl-4">
                            {rel.highlights.map((h) => (
                              <li key={h}>{h}</li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* 5. VPN SECTION */}
              {activeSection === 'vpn' && (
                <div className="space-y-5">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      Use of VPN &amp; Leak Protection
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Configure VPN enforcement policy, tunnel protocol preferences, and client-side WebRTC / kill-switch safeguards.
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800">
                    <label className="p-4 flex items-center justify-between gap-3 cursor-pointer">
                      <div>
                        <div className="text-xs font-bold text-slate-900 dark:text-white">
                          Enable VPN Tunnel Routing Preference
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Apply preferred encrypted VPN profile when accessing SafariQuest sessions.
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={draft.vpn.enabled}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            vpn: { ...prev.vpn, enabled: e.target.checked },
                          }))
                        }
                        className="w-4 h-4 accent-emerald-600 rounded cursor-pointer"
                      />
                    </label>

                    <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                          Enforcement Policy
                        </label>
                        <select
                          value={draft.vpn.mode}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              vpn: { ...prev.vpn, mode: e.target.value as VpnPolicyMode },
                            }))
                          }
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        >
                          <option value="disabled">Optional (Allow Direct)</option>
                          <option value="recommended">Recommended for Public Wi-Fi</option>
                          <option value="required_for_admin">Require VPN for Admin Actions</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                          Tunnel Protocol
                        </label>
                        <select
                          value={draft.vpn.protocol}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              vpn: { ...prev.vpn, protocol: e.target.value as VpnProtocol },
                            }))
                          }
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        >
                          <option value="wireguard">WireGuard (ChaCha20-Poly1305)</option>
                          <option value="openvpn">OpenVPN (AES-256-GCM UDP)</option>
                          <option value="ikev2">IKEv2 / IPsec Mobile Roaming</option>
                        </select>
                      </div>
                    </div>

                    <div className="p-4">
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                        Preferred Exit Gateway Region
                      </label>
                      <select
                        value={draft.vpn.preferredGateway}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            vpn: { ...prev.vpn, preferredGateway: e.target.value },
                          }))
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      >
                        {GATEWAY_PRESETS.map((gw) => (
                          <option key={gw} value={gw}>
                            {gw}
                          </option>
                        ))}
                      </select>
                    </div>

                    <label className="p-4 flex items-center justify-between gap-3 cursor-pointer">
                      <div>
                        <div className="text-xs font-semibold text-slate-900 dark:text-white">
                          Kill-Switch Guard
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Block unencrypted session traffic if tunnel drops unexpectedly.
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={draft.vpn.killSwitch}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            vpn: { ...prev.vpn, killSwitch: e.target.checked },
                          }))
                        }
                        className="w-4 h-4 accent-emerald-600 rounded cursor-pointer"
                      />
                    </label>

                    <label className="p-4 flex items-center justify-between gap-3 cursor-pointer">
                      <div>
                        <div className="text-xs font-semibold text-slate-900 dark:text-white">
                          WebRTC IP Leak Protection
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Prevent browser peer-to-peer ICE candidates from revealing local interface IPs.
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={draft.vpn.webRtcLeakProtection}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            vpn: { ...prev.vpn, webRtcLeakProtection: e.target.checked },
                          }))
                        }
                        className="w-4 h-4 accent-emerald-600 rounded cursor-pointer"
                      />
                    </label>
                  </div>

                  {/* Observed connection telemetry */}
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="text-slate-500 dark:text-slate-400">
                        Observed Client IP &amp; Network Scope
                      </div>
                      <div className="font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                        {networkInspection
                          ? `${networkInspection.observedIp} (${networkInspection.ipClassification})`
                          : 'Click Inspect to detect'}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void inspectNetworkConnection()}
                      className="px-3 py-1.5 rounded-lg font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                    >
                      Refresh Connection Check
                    </button>
                  </div>
                </div>
              )}

              {/* 6. DNS SECTION */}
              {activeSection === 'dns' && (
                <div className="space-y-5">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      DNS Security &amp; Encrypted Resolvers
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Select an encrypted DNS-over-HTTPS (DoH) resolver profile and enforce DNSSEC signature validation.
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800">
                    <div className="p-4 space-y-2.5">
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                        DNS Resolver Provider
                      </label>
                      <select
                        value={draft.dns.provider}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            dns: { ...prev.dns, provider: e.target.value as DnsProvider },
                          }))
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      >
                        {Object.entries(DNS_PROVIDER_META).map(([key, meta]) => (
                          <option key={key} value={key}>
                            {meta.name} — {meta.address}
                          </option>
                        ))}
                      </select>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {DNS_PROVIDER_META[draft.dns.provider].note}
                      </p>
                    </div>

                    {draft.dns.provider === 'custom_doh' && (
                      <div className="p-4 space-y-1.5">
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                          Custom HTTPS DoH Endpoint URL
                        </label>
                        <input
                          type="url"
                          value={draft.dns.customDoHEndpoint}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              dns: { ...prev.dns, customDoHEndpoint: e.target.value },
                            }))
                          }
                          placeholder="https://dns.example.org/dns-query"
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Must use HTTPS with a public hostname (local or private network addresses are blocked).
                        </p>
                      </div>
                    )}

                    <label className="p-4 flex items-center justify-between gap-3 cursor-pointer">
                      <div>
                        <div className="text-xs font-semibold text-slate-900 dark:text-white">
                          Require DNS-over-HTTPS (DoH)
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Encrypt DNS queries over TLS 443 to prevent ISP eavesdropping or tampering.
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={draft.dns.dohEnabled}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            dns: { ...prev.dns, dohEnabled: e.target.checked },
                          }))
                        }
                        className="w-4 h-4 accent-emerald-600 rounded cursor-pointer"
                      />
                    </label>

                    <label className="p-4 flex items-center justify-between gap-3 cursor-pointer">
                      <div>
                        <div className="text-xs font-semibold text-slate-900 dark:text-white">
                          Enforce DNSSEC Validation
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Reject unsigned or forged DNS responses for Kenya-Quest-Safari.com domains.
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={draft.dns.dnssecRequired}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            dns: { ...prev.dns, dnssecRequired: e.target.checked },
                          }))
                        }
                        className="w-4 h-4 accent-emerald-600 rounded cursor-pointer"
                      />
                    </label>
                  </div>

                  {/* DNS Probe Result */}
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="text-slate-500 dark:text-slate-400">
                        Resolver Diagnostic ({networkInspection?.dnsResolverHealth.testedHost || 'Kenya-Quest-Safari.com'})
                      </div>
                      <div className="font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                        {networkInspection
                          ? networkInspection.dnsResolverHealth.resolved
                            ? `Resolved (${networkInspection.dnsResolverHealth.ipv4Count} records · ${networkInspection.dnsResolverHealth.latencyMs} ms)`
                            : `Local offline sandbox (${networkInspection.dnsResolverHealth.latencyMs} ms)`
                          : 'Not tested yet'}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void inspectNetworkConnection()}
                      className="px-3 py-1.5 rounded-lg font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                    >
                      Run DNS Probe
                    </button>
                  </div>
                </div>
              )}

              {/* 7. PROXY SECTION */}
              {activeSection === 'proxy' && (
                <div className="space-y-5">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      Proxy &amp; Forwarded Routing
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Define outbound proxy preferences, port validation, TLS verification, and domain bypass exclusions.
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800">
                    <label className="p-4 flex items-center justify-between gap-3 cursor-pointer">
                      <div>
                        <div className="text-xs font-bold text-slate-900 dark:text-white">
                          Enable Custom Proxy Routing
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Disable to connect directly without an intermediary proxy gateway.
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={draft.proxy.enabled}
                        onChange={(e) => {
                          const enabled = e.target.checked;
                          setDraft((prev) => ({
                            ...prev,
                            proxy: {
                              ...prev.proxy,
                              enabled,
                              type: enabled && prev.proxy.type === 'direct' ? 'https' : prev.proxy.type,
                            },
                          }));
                        }}
                        className="w-4 h-4 accent-emerald-600 rounded cursor-pointer"
                      />
                    </label>

                    <div className="p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                          Proxy Protocol
                        </label>
                        <select
                          value={draft.proxy.type}
                          onChange={(e) => {
                            const nextType = e.target.value as ProxyType;
                            setDraft((prev) => ({
                              ...prev,
                              proxy: {
                                ...prev.proxy,
                                type: nextType,
                                enabled: nextType !== 'direct',
                              },
                            }));
                          }}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        >
                          <option value="direct">Direct (No Proxy)</option>
                          <option value="http">HTTP Proxy</option>
                          <option value="https">HTTPS Tunnel</option>
                          <option value="socks5">SOCKS5</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                          Proxy Host / Domain
                        </label>
                        <input
                          type="text"
                          disabled={!draft.proxy.enabled || draft.proxy.type === 'direct'}
                          value={draft.proxy.host}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              proxy: { ...prev.proxy, host: e.target.value },
                            }))
                          }
                          placeholder="proxy.company.com"
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                          Port (1–65535)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={65535}
                          disabled={!draft.proxy.enabled || draft.proxy.type === 'direct'}
                          value={draft.proxy.port ?? ''}
                          onChange={(e) => {
                            const raw = e.target.value.trim();
                            setDraft((prev) => ({
                              ...prev,
                              proxy: {
                                ...prev.proxy,
                                port: raw === '' ? null : Number(raw),
                              },
                            }));
                          }}
                          placeholder="8080"
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs tabular-nums text-slate-900 dark:text-white disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>
                    </div>

                    <div className="p-4 space-y-1.5">
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                        Bypass Domains (comma-separated No-Proxy list)
                      </label>
                      <input
                        type="text"
                        value={bypassInput}
                        onChange={(e) => setBypassInput(e.target.value)}
                        placeholder="localhost, *.Kenya-Quest-Safari.com"
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>

                    <label className="p-4 flex items-center justify-between gap-3 cursor-pointer">
                      <div>
                        <div className="text-xs font-semibold text-slate-900 dark:text-white">
                          Strict Proxy TLS Certificate Verification
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Block proxies presenting untrusted or self-signed certificates.
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={draft.proxy.tlsVerify}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            proxy: { ...prev.proxy, tlsVerify: e.target.checked },
                          }))
                        }
                        className="w-4 h-4 accent-emerald-600 rounded cursor-pointer"
                      />
                    </label>
                  </div>

                  {/* Header inspection summary */}
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 text-xs space-y-1.5">
                    <div className="font-semibold text-slate-700 dark:text-slate-200">
                      Detected Request Forwarding Headers
                    </div>
                    <div className="text-slate-600 dark:text-slate-300">
                      {networkInspection && networkInspection.proxyHeadersDetected.length > 0
                        ? `Proxy headers present: ${networkInspection.proxyHeadersDetected.join(', ')}`
                        : 'Direct connection (no intermediate proxy forwarding headers observed).'}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Policy Save Bar for Version channel / VPN / DNS / Proxy */}
            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {user
                  ? hasUnsavedNetworkChanges
                    ? 'Unsaved VPN, DNS, Proxy, or Update policy changes'
                    : `Policy synced · Revision ${networkSettings.revision}`
                  : 'Sign in to persist VPN, DNS & Proxy settings to your account'}
              </div>
              <div className="flex items-center gap-2">
                {hasUnsavedNetworkChanges && (
                  <button
                    type="button"
                    onClick={handleResetDraft}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Reset
                  </button>
                )}
                {user ? (
                  <button
                    type="button"
                    disabled={busy || !hasUnsavedNetworkChanges}
                    onClick={() => void handleSaveNetworkPolicy()}
                    className="px-4 py-2 rounded-lg text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-45 transition-colors cursor-pointer"
                  >
                    {busy ? 'Saving...' : 'Save Settings'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAccountSecurity('security');
                    }}
                    className="px-4 py-2 rounded-lg text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 cursor-pointer"
                  >
                    Sign In to Save
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
};
