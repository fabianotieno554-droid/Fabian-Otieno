import type { Express, Request, Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import QRCode from 'qrcode';
import {
  appendAuditLog,
  BackendUserRecord,
  findUserByEmail,
  findUserById,
  generateTravelerCode,
  getDb,
  persistDb,
  resolveRoleForEmail,
  sanitizeUser,
  ServerBookingRecord,
  TourPackageOverrideRecord,
} from './backendStore';
import {
  broadcastPackageOverrideUpdate,
  dispatchNotificationEvent,
} from './notificationRoutes';
import {
  AuthTokenPayload,
  buildOtpAuthUri,
  checkRateLimit,
  generateRecoveryCodes,
  generateSixDigitOtp,
  generateTotpSecret,
  hashPassword,
  hashSensitiveToken,
  maskEmail,
  parseCookieValue,
  signAuthToken,
  verifyAuthToken,
  verifyPassword,
  verifyTotpCode,
} from './security';

const SESSION_COOKIE_NAME = 'safariquest_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days
const CHALLENGE_TTL_SECONDS = 60 * 5; // 5 minutes

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

function getFirebaseApiKey(): string | null {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) return null;
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    return typeof raw.apiKey === 'string' ? raw.apiKey : null;
  } catch {
    return null;
  }
}

function setSessionCookie(res: Response, token: string): void {
  const isHttps = process.env.NODE_ENV === 'production';
  const cookieParts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${SESSION_TTL_SECONDS}`,
  ];
  if (isHttps) {
    cookieParts.push('Secure');
  }
  res.setHeader('Set-Cookie', cookieParts.join('; '));
}

function clearSessionCookie(res: Response): void {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
  );
}

function extractBearerOrCookieToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return parseCookieValue(req.headers.cookie, SESSION_COOKIE_NAME);
}

function getAuthenticatedSession(
  req: Request
): { user: BackendUserRecord; token: AuthTokenPayload } | null {
  const rawToken = extractBearerOrCookieToken(req);
  if (!rawToken) return null;
  const payload = verifyAuthToken(rawToken);
  if (!payload || payload.scope !== 'session') return null;
  const user = findUserById(payload.sub);
  if (!user) return null;
  return { user, token: payload };
}

function issueFullSession(res: Response, user: BackendUserRecord, mfaVerified = true): string {
  const token = signAuthToken(
    {
      sub: user.id,
      email: user.email,
      role: user.role,
      scope: 'session',
      mfaVerified,
    },
    SESSION_TTL_SECONDS
  );
  setSessionCookie(res, token);
  return token;
}

export function registerBackendRoutes(app: Express): void {
  // 1. Register new traveler/admin account with salted scrypt password hashing
  app.post('/api/auth/register', async (req, res) => {
    try {
      const ip = getClientIp(req);
      if (!checkRateLimit(`register:${ip}`, 10, 5 * 60 * 1000)) {
        return res.status(429).json({ error: 'Too many registration attempts. Please wait a few minutes.' });
      }

      const { fullName, email, password, phone } = req.body || {};
      const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
      const cleanName = typeof fullName === 'string' ? fullName.trim() : '';
      const cleanPhone = typeof phone === 'string' ? phone.trim() : '0752632206';

      if (!cleanName || cleanName.length < 2 || cleanName.length > 100) {
        return res.status(400).json({ error: 'Full name must be between 2 and 100 characters.' });
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || cleanEmail.length > 160) {
        return res.status(400).json({ error: 'Please provide a valid email address.' });
      }
      if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
        return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
      }

      if (findUserByEmail(cleanEmail)) {
        return res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
      }

      const now = new Date().toISOString();
      const userId = `usr_${crypto.randomBytes(8).toString('hex')}`;
      const user: BackendUserRecord = {
        id: userId,
        email: cleanEmail,
        fullName: cleanName,
        phone: cleanPhone || '0752632206',
        role: resolveRoleForEmail(cleanEmail),
        travelerId: generateTravelerCode(),
        passwordHash: hashPassword(password),
        preferredCurrency: 'KES',
        preferredLanguage: 'en',
        mfaEnabled: false,
        mfaMethod: 'none',
        backupCodeHashes: [],
        createdAt: now,
        updatedAt: now,
        lastLoginAt: now,
      };

      const db = getDb();
      db.users[userId] = user;
      appendAuditLog({
        userId,
        email: cleanEmail,
        action: 'USER_REGISTERED',
        detail: `Account registered (${user.role})`,
        ip,
      });
      await persistDb();

      const sessionToken = issueFullSession(res, user, true);
      return res.status(201).json({
        user: sanitizeUser(user),
        sessionToken,
        mfaRequired: false,
      });
    } catch (err) {
      console.error('Register error:', err);
      return res.status(500).json({ error: 'Registration failed on server.' });
    }
  });

  // 2. Password sign-in (with MFA second-factor enforcement)
  app.post('/api/auth/login', async (req, res) => {
    try {
      const ip = getClientIp(req);
      if (!checkRateLimit(`login:${ip}`, 15, 5 * 60 * 1000)) {
        return res.status(429).json({ error: 'Too many login attempts. Please wait 5 minutes.' });
      }

      const { email, password } = req.body || {};
      const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
      if (!cleanEmail || typeof password !== 'string') {
        return res.status(400).json({ error: 'Email and password are required.' });
      }

      const user = findUserByEmail(cleanEmail);
      if (!user || !user.passwordHash || !verifyPassword(password, user.passwordHash)) {
        appendAuditLog({
          email: cleanEmail,
          action: 'LOGIN_FAILED',
          detail: 'Invalid email or password attempt',
          ip,
        });
        await persistDb();
        return res.status(401).json({ error: 'Invalid email or password.' });
      }

      // Sync bootstrapped admin role if needed
      user.role = resolveRoleForEmail(user.email, user.role);

      if (user.mfaEnabled) {
        const challengeToken = signAuthToken(
          {
            sub: user.id,
            email: user.email,
            role: user.role,
            scope: 'mfa_challenge',
            mfaVerified: false,
          },
          CHALLENGE_TTL_SECONDS
        );
        appendAuditLog({
          userId: user.id,
          email: user.email,
          action: 'MFA_CHALLENGE_ISSUED',
          detail: `Factor 1 verified; awaiting ${user.mfaMethod.toUpperCase()} challenge`,
          ip,
        });
        await persistDb();

        return res.json({
          mfaRequired: true,
          challengeToken,
          mfaMethod: user.mfaMethod,
          maskedEmail: maskEmail(user.email),
        });
      }

      user.lastLoginAt = new Date().toISOString();
      user.updatedAt = user.lastLoginAt;
      appendAuditLog({
        userId: user.id,
        email: user.email,
        action: 'LOGIN_SUCCESS',
        detail: 'Authenticated with password (single-factor)',
        ip,
      });
      await persistDb();

      const sessionToken = issueFullSession(res, user, true);
      return res.json({
        mfaRequired: false,
        user: sanitizeUser(user),
        sessionToken,
      });
    } catch (err) {
      console.error('Login error:', err);
      return res.status(500).json({ error: 'Authentication failed.' });
    }
  });

  // 3. Exchange verified Firebase Google Sign-In ID Token for SafariQuest session + MFA check
  app.post('/api/auth/firebase-exchange', async (req, res) => {
    try {
      const ip = getClientIp(req);
      const { idToken } = req.body || {};
      if (!idToken || typeof idToken !== 'string') {
        return res.status(400).json({ error: 'Firebase idToken is required.' });
      }

      const apiKey = getFirebaseApiKey();
      if (!apiKey) {
        return res.status(503).json({ error: 'Firebase configuration missing on server.' });
      }

      const verifyRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
        }
      );

      if (!verifyRes.ok) {
        return res.status(401).json({ error: 'Invalid or expired Google sign-in token.' });
      }

      const verifyData = await verifyRes.json();
      const fbUser = verifyData?.users?.[0];
      if (!fbUser || !fbUser.email || !fbUser.emailVerified) {
        return res.status(401).json({ error: 'Verified Google email address is required.' });
      }

      const cleanEmail = String(fbUser.email).trim().toLowerCase();
      const displayName = String(fbUser.displayName || cleanEmail.split('@')[0]).slice(0, 100);
      const googleUid = String(fbUser.localId || '');
      const now = new Date().toISOString();
      const db = getDb();

      let user = findUserByEmail(cleanEmail);
      if (!user) {
        const userId = `usr_${crypto.randomBytes(8).toString('hex')}`;
        user = {
          id: userId,
          email: cleanEmail,
          fullName: displayName,
          phone: '0752632206',
          role: resolveRoleForEmail(cleanEmail),
          travelerId: generateTravelerCode(),
          googleUid,
          preferredCurrency: 'KES',
          preferredLanguage: 'en',
          mfaEnabled: false,
          mfaMethod: 'none',
          backupCodeHashes: [],
          createdAt: now,
          updatedAt: now,
          lastLoginAt: now,
        };
        db.users[userId] = user;
        appendAuditLog({
          userId,
          email: cleanEmail,
          action: 'GOOGLE_ACCOUNT_LINKED',
          detail: `Created SafariQuest backend profile via Google Auth (${user.role})`,
          ip,
        });
      } else {
        user.googleUid = googleUid;
        user.role = resolveRoleForEmail(cleanEmail, user.role);
        user.updatedAt = now;
      }

      if (user.mfaEnabled) {
        const challengeToken = signAuthToken(
          {
            sub: user.id,
            email: user.email,
            role: user.role,
            scope: 'mfa_challenge',
            mfaVerified: false,
          },
          CHALLENGE_TTL_SECONDS
        );
        appendAuditLog({
          userId: user.id,
          email: user.email,
          action: 'MFA_CHALLENGE_ISSUED',
          detail: 'Google Sign-In verified; awaiting 2nd factor verification',
          ip,
        });
        await persistDb();

        return res.json({
          mfaRequired: true,
          challengeToken,
          mfaMethod: user.mfaMethod,
          maskedEmail: maskEmail(user.email),
        });
      }

      user.lastLoginAt = now;
      appendAuditLog({
        userId: user.id,
        email: user.email,
        action: 'LOGIN_GOOGLE_SUCCESS',
        detail: 'Authenticated via Google OAuth (Firebase)',
        ip,
      });
      await persistDb();

      const sessionToken = issueFullSession(res, user, true);
      return res.json({
        mfaRequired: false,
        user: sanitizeUser(user),
        sessionToken,
      });
    } catch (err) {
      console.error('Firebase exchange error:', err);
      return res.status(500).json({ error: 'Unable to verify Google authentication.' });
    }
  });

  // 4. Send a 6-digit One-Time Verification Code (Factor 2 fallback or OTP challenge)
  app.post('/api/auth/mfa/send-otp', async (req, res) => {
    try {
      const ip = getClientIp(req);
      if (!checkRateLimit(`otp:${ip}`, 8, 5 * 60 * 1000)) {
        return res.status(429).json({ error: 'Too many OTP requests. Please wait a few minutes.' });
      }

      const { challengeToken } = req.body || {};
      let targetUser: BackendUserRecord | undefined;

      if (typeof challengeToken === 'string' && challengeToken.length > 0) {
        const parsed = verifyAuthToken(challengeToken);
        if (!parsed || parsed.scope !== 'mfa_challenge') {
          return res.status(401).json({ error: 'MFA challenge session expired. Please sign in again.' });
        }
        targetUser = findUserById(parsed.sub);
      } else {
        const authSession = getAuthenticatedSession(req);
        if (authSession) {
          targetUser = authSession.user;
        }
      }

      if (!targetUser) {
        return res.status(401).json({ error: 'Authentication or active MFA challenge required.' });
      }

      const otpCode = generateSixDigitOtp();
      targetUser.activeOtp = {
        codeHash: hashSensitiveToken(otpCode),
        expiresAt: Date.now() + 5 * 60 * 1000,
        attempts: 0,
      };
      appendAuditLog({
        userId: targetUser.id,
        email: targetUser.email,
        action: 'MFA_OTP_DISPATCHED',
        detail: `6-digit security verification code generated for ${maskEmail(targetUser.email)}`,
        ip,
      });
      await persistDb();

      return res.json({
        sent: true,
        maskedEmail: maskEmail(targetUser.email),
        expiresInSeconds: 300,
        // Surface preview verification code cleanly when external SMTP relay is not configured
        verificationPreviewCode: process.env.SMTP_HOST ? undefined : otpCode,
      });
    } catch (err) {
      console.error('Send OTP error:', err);
      return res.status(500).json({ error: 'Failed to generate security verification code.' });
    }
  });

  // 5. Verify Multi-Factor Authentication challenge (TOTP, 6-digit OTP, or Backup Recovery Code)
  app.post('/api/auth/mfa/challenge/verify', async (req, res) => {
    try {
      const ip = getClientIp(req);
      if (!checkRateLimit(`mfa-verify:${ip}`, 12, 5 * 60 * 1000)) {
        return res.status(429).json({ error: 'Too many verification attempts. Please wait 5 minutes.' });
      }

      const { challengeToken, code } = req.body || {};
      if (typeof challengeToken !== 'string' || typeof code !== 'string') {
        return res.status(400).json({ error: 'Challenge token and verification code are required.' });
      }

      const parsed = verifyAuthToken(challengeToken);
      if (!parsed || parsed.scope !== 'mfa_challenge') {
        return res.status(401).json({ error: 'MFA challenge expired. Please sign in again.' });
      }

      const user = findUserById(parsed.sub);
      if (!user) {
        return res.status(401).json({ error: 'User account not found.' });
      }

      const cleanCode = code.trim();
      let verifiedMethod: 'totp' | 'otp' | 'backup' | null = null;

      // Try 1: RFC 6238 TOTP Authenticator App
      if (user.totpSecret && /^\d{6}$/.test(cleanCode.replace(/\s+/g, ''))) {
        const totpResult = verifyTotpCode(user.totpSecret, cleanCode, user.lastTotpStep);
        if (totpResult.valid) {
          user.lastTotpStep = totpResult.matchedStep;
          verifiedMethod = 'totp';
        }
      }

      // Try 2: Active 6-digit Email/SMS OTP
      if (!verifiedMethod && user.activeOtp) {
        if (Date.now() > user.activeOtp.expiresAt) {
          user.activeOtp = undefined;
        } else if (user.activeOtp.attempts >= 5) {
          user.activeOtp = undefined;
        } else if (hashSensitiveToken(cleanCode) === user.activeOtp.codeHash) {
          user.activeOtp = undefined;
          verifiedMethod = 'otp';
        } else {
          user.activeOtp.attempts += 1;
        }
      }

      // Try 3: Single-Use Backup Recovery Code
      if (!verifiedMethod && user.backupCodeHashes.length > 0) {
        const candidateHash = hashSensitiveToken(cleanCode);
        const matchIdx = user.backupCodeHashes.findIndex((h) => h === candidateHash);
        if (matchIdx !== -1) {
          user.backupCodeHashes.splice(matchIdx, 1);
          verifiedMethod = 'backup';
        }
      }

      if (!verifiedMethod) {
        appendAuditLog({
          userId: user.id,
          email: user.email,
          action: 'MFA_CHALLENGE_FAILED',
          detail: 'Invalid TOTP / OTP / recovery code submitted',
          ip,
        });
        await persistDb();
        return res.status(401).json({ error: 'Invalid or expired verification code.' });
      }

      user.lastLoginAt = new Date().toISOString();
      user.updatedAt = user.lastLoginAt;
      appendAuditLog({
        userId: user.id,
        email: user.email,
        action: 'MFA_CHALLENGE_PASSED',
        detail: `2FA verified via ${verifiedMethod.toUpperCase()}`,
        ip,
      });
      await persistDb();

      const sessionToken = issueFullSession(res, user, true);
      return res.json({
        verified: true,
        method: verifiedMethod,
        user: sanitizeUser(user),
        sessionToken,
      });
    } catch (err) {
      console.error('MFA verify error:', err);
      return res.status(500).json({ error: 'MFA verification error.' });
    }
  });

  // 6. Start TOTP Authenticator App Enrollment (returns QR DataURL & secret)
  app.post('/api/auth/mfa/enroll', async (req, res) => {
    try {
      const session = getAuthenticatedSession(req);
      if (!session) {
        return res.status(401).json({ error: 'Sign in first to configure Multi-Factor Authentication.' });
      }

      const secret = generateTotpSecret();
      const otpAuthUri = buildOtpAuthUri(secret, session.user.email, 'SafariQuest');
      const qrDataUrl = await QRCode.toDataURL(otpAuthUri, {
        width: 240,
        margin: 2,
        color: { dark: '#064e3b', light: '#ffffff' },
      });

      session.user.pendingTotpSecret = secret;
      session.user.updatedAt = new Date().toISOString();
      await persistDb();

      return res.json({ secret, otpAuthUri, qrDataUrl });
    } catch (err) {
      console.error('MFA enroll error:', err);
      return res.status(500).json({ error: 'Unable to initiate TOTP setup.' });
    }
  });

  // 7. Confirm TOTP Enrollment & Issue 8 Single-Use Backup Recovery Codes
  app.post('/api/auth/mfa/confirm-enroll', async (req, res) => {
    try {
      const ip = getClientIp(req);
      const session = getAuthenticatedSession(req);
      if (!session) {
        return res.status(401).json({ error: 'Sign in required.' });
      }

      const { code } = req.body || {};
      const pending = session.user.pendingTotpSecret;
      if (!pending) {
        return res.status(400).json({ error: 'No pending MFA enrollment found. Generate a new QR code first.' });
      }
      if (typeof code !== 'string') {
        return res.status(400).json({ error: '6-digit verification code is required.' });
      }

      const result = verifyTotpCode(pending, code);
      if (!result.valid) {
        return res.status(401).json({ error: 'Code does not match Authenticator secret. Check device clock & try again.' });
      }

      const { plain, hashes } = generateRecoveryCodes(8);
      session.user.totpSecret = pending;
      session.user.pendingTotpSecret = undefined;
      session.user.lastTotpStep = result.matchedStep;
      session.user.mfaEnabled = true;
      session.user.mfaMethod = 'totp';
      session.user.backupCodeHashes = hashes;
      session.user.updatedAt = new Date().toISOString();

      appendAuditLog({
        userId: session.user.id,
        email: session.user.email,
        action: 'MFA_ENROLLED',
        detail: 'TOTP Authenticator App + 8 backup recovery codes activated',
        ip,
      });
      await persistDb();

      const sessionToken = issueFullSession(res, session.user, true);
      return res.json({
        mfaEnabled: true,
        recoveryCodes: plain,
        user: sanitizeUser(session.user),
        sessionToken,
      });
    } catch (err) {
      console.error('MFA confirm enroll error:', err);
      return res.status(500).json({ error: 'Failed to activate Multi-Factor Authentication.' });
    }
  });

  // 8. Regenerate Single-Use Backup Recovery Codes
  app.post('/api/auth/mfa/regenerate-codes', async (req, res) => {
    try {
      const ip = getClientIp(req);
      const session = getAuthenticatedSession(req);
      if (!session || !session.token.mfaVerified) {
        return res.status(401).json({ error: 'Verified authenticated session required.' });
      }
      if (!session.user.mfaEnabled) {
        return res.status(400).json({ error: 'Enable MFA first before regenerating recovery codes.' });
      }

      const { plain, hashes } = generateRecoveryCodes(8);
      session.user.backupCodeHashes = hashes;
      session.user.updatedAt = new Date().toISOString();

      appendAuditLog({
        userId: session.user.id,
        email: session.user.email,
        action: 'MFA_RECOVERY_CODES_ROTATED',
        detail: 'Generated 8 fresh single-use backup recovery codes',
        ip,
      });
      await persistDb();

      return res.json({
        recoveryCodes: plain,
        user: sanitizeUser(session.user),
      });
    } catch (err) {
      console.error('Regenerate codes error:', err);
      return res.status(500).json({ error: 'Failed to regenerate backup codes.' });
    }
  });

  // 9. Disable MFA securely (requires current TOTP code or password check)
  app.post('/api/auth/mfa/disable', async (req, res) => {
    try {
      const ip = getClientIp(req);
      const session = getAuthenticatedSession(req);
      if (!session || !session.token.mfaVerified) {
        return res.status(401).json({ error: 'Verified authenticated session required.' });
      }

      const { code, password } = req.body || {};
      let authorized = false;

      if (typeof code === 'string' && session.user.totpSecret) {
        const resTotp = verifyTotpCode(session.user.totpSecret, code, session.user.lastTotpStep);
        if (resTotp.valid) {
          authorized = true;
        }
      }
      if (!authorized && typeof password === 'string' && session.user.passwordHash) {
        if (verifyPassword(password, session.user.passwordHash)) {
          authorized = true;
        }
      }

      if (!authorized) {
        return res.status(401).json({
          error: 'Enter your current 6-digit Authenticator code (or account password) to disable MFA.',
        });
      }

      session.user.mfaEnabled = false;
      session.user.mfaMethod = 'none';
      session.user.totpSecret = undefined;
      session.user.pendingTotpSecret = undefined;
      session.user.backupCodeHashes = [];
      session.user.updatedAt = new Date().toISOString();

      appendAuditLog({
        userId: session.user.id,
        email: session.user.email,
        action: 'MFA_DISABLED',
        detail: 'Multi-factor authentication disabled by account owner',
        ip,
      });
      await persistDb();

      return res.json({ user: sanitizeUser(session.user) });
    } catch (err) {
      console.error('Disable MFA error:', err);
      return res.status(500).json({ error: 'Unable to disable MFA.' });
    }
  });

  // 10. Current Session & Audit Log Feed
  app.get('/api/auth/me', (req, res) => {
    const session = getAuthenticatedSession(req);
    if (!session) {
      return res.json({ user: null, mfaVerified: false });
    }
    return res.json({
      user: sanitizeUser(session.user),
      mfaVerified: session.token.mfaVerified,
    });
  });

  app.post('/api/auth/logout', async (req, res) => {
    const session = getAuthenticatedSession(req);
    if (session) {
      appendAuditLog({
        userId: session.user.id,
        email: session.user.email,
        action: 'LOGOUT',
        detail: 'User signed out',
        ip: getClientIp(req),
      });
      await persistDb();
    }
    clearSessionCookie(res);
    return res.json({ ok: true });
  });

  app.get('/api/auth/audit-log', (req, res) => {
    const session = getAuthenticatedSession(req);
    if (!session) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    const db = getDb();
    const isAdminOrAgent = session.user.role === 'admin' || session.user.role === 'agent';
    const logs = isAdminOrAgent
      ? db.auditLogs.slice(0, 50)
      : db.auditLogs.filter((l) => l.userId === session.user.id || l.email === session.user.email).slice(0, 30);
    return res.json({ logs });
  });

  // 11. Update User Profile (Account Update Feature)
  app.patch('/api/auth/profile', async (req, res) => {
    try {
      const ip = getClientIp(req);
      const session = getAuthenticatedSession(req);
      if (!session) {
        return res.status(401).json({ error: 'Authentication required to update profile.' });
      }
      if (session.user.mfaEnabled && !session.token.mfaVerified) {
        return res.status(403).json({ error: 'Complete MFA verification first.' });
      }

      const { fullName, phone, preferredCurrency, preferredLanguage } = req.body || {};
      const updatedFields: string[] = [];

      if (typeof fullName === 'string' && fullName.trim().length >= 2 && fullName.trim().length <= 100) {
        session.user.fullName = fullName.trim();
        updatedFields.push('fullName');
      }
      if (typeof phone === 'string' && phone.trim().length >= 5 && phone.trim().length <= 32) {
        session.user.phone = phone.trim();
        updatedFields.push('phone');
      }
      if (preferredCurrency === 'KES' || preferredCurrency === 'USD' || preferredCurrency === 'EUR') {
        session.user.preferredCurrency = preferredCurrency;
        updatedFields.push('preferredCurrency');
      }
      if (preferredLanguage === 'en' || preferredLanguage === 'sw' || preferredLanguage === 'fr') {
        session.user.preferredLanguage = preferredLanguage;
        updatedFields.push('preferredLanguage');
      }

      if (updatedFields.length === 0) {
        return res.status(400).json({ error: 'No valid profile fields provided to update.' });
      }

      session.user.updatedAt = new Date().toISOString();
      appendAuditLog({
        userId: session.user.id,
        email: session.user.email,
        action: 'PROFILE_UPDATED',
        detail: `Updated fields: ${updatedFields.join(', ')}`,
        ip,
      });
      await persistDb();

      return res.json({ user: sanitizeUser(session.user) });
    } catch (err) {
      console.error('Profile update error:', err);
      return res.status(500).json({ error: 'Failed to update profile.' });
    }
  });

  // 12. Update / Change Account Password
  app.post('/api/auth/password', async (req, res) => {
    try {
      const ip = getClientIp(req);
      const session = getAuthenticatedSession(req);
      if (!session) {
        return res.status(401).json({ error: 'Authentication required.' });
      }
      if (session.user.mfaEnabled && !session.token.mfaVerified) {
        return res.status(403).json({ error: 'MFA verification required before updating password.' });
      }

      const { currentPassword, newPassword } = req.body || {};
      if (session.user.passwordHash) {
        if (typeof currentPassword !== 'string' || !verifyPassword(currentPassword, session.user.passwordHash)) {
          return res.status(401).json({ error: 'Current password is incorrect.' });
        }
      }
      if (typeof newPassword !== 'string' || newPassword.length < 8 || newPassword.length > 128) {
        return res.status(400).json({ error: 'New password must be at least 8 characters.' });
      }

      session.user.passwordHash = hashPassword(newPassword);
      session.user.updatedAt = new Date().toISOString();
      appendAuditLog({
        userId: session.user.id,
        email: session.user.email,
        action: 'PASSWORD_UPDATED',
        detail: 'Account password updated securely',
        ip,
      });
      await persistDb();

      return res.json({ updated: true, user: sanitizeUser(session.user) });
    } catch (err) {
      console.error('Password update error:', err);
      return res.status(500).json({ error: 'Failed to update password.' });
    }
  });

  // =========================================================================
  // BOOKINGS PERSISTENCE & LIVE UPDATE FEATURES
  // =========================================================================

  app.get('/api/bookings', (req, res) => {
    const session = getAuthenticatedSession(req);
    if (!session) {
      return res.status(401).json({ error: 'Sign in to view and manage your server bookings.' });
    }
    const db = getDb();
    const isStaff = session.user.role === 'admin' || session.user.role === 'agent';
    const records = Object.values(db.bookings)
      .filter(
        (b) =>
          isStaff ||
          b.ownerId === session.user.id ||
          b.email.toLowerCase() === session.user.email.toLowerCase()
      )
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    return res.json({ bookings: records });
  });

  app.post('/api/bookings', async (req, res) => {
    try {
      const ip = getClientIp(req);
      const session = getAuthenticatedSession(req);
      const body = req.body || {};

      const id =
        typeof body.id === 'string' && /^[a-zA-Z0-9_-]{3,64}$/.test(body.id)
          ? body.id
          : `SQ-${crypto.randomInt(100000, 999999)}`;

      const now = new Date().toISOString();
      const totalAmountKES = Math.max(0, Math.round(Number(body.totalAmountKES) || 0));
      const depositAmountKES = Math.max(0, Math.round(Number(body.depositAmountKES) || Math.round(totalAmountKES * 0.3)));
      const guestsCount = Math.min(100, Math.max(1, Math.round(Number(body.guestsCount) || 1)));
      const paymentType = body.paymentType === 'full' ? 'full' : 'deposit';
      const mpesaCode = typeof body.mpesaCode === 'string' && body.mpesaCode.trim()
        ? body.mpesaCode.trim().toUpperCase().slice(0, 32)
        : undefined;

      const record: ServerBookingRecord = {
        id,
        ownerId: session?.user.id || 'guest',
        fullName: String(body.fullName || session?.user.fullName || 'Traveler').slice(0, 120),
        email: String(body.email || session?.user.email || 'guest@traveler.com').slice(0, 160),
        phone: String(body.phone || session?.user.phone || '0752632206').slice(0, 32),
        cityId: String(body.cityId || 'nairobi').slice(0, 64),
        packageId: String(body.packageId || 'pkg-nbo-day').slice(0, 64),
        packageName: String(body.packageName || 'SafariQuest Tour Package').slice(0, 200),
        travelDate: String(body.travelDate || now.split('T')[0]).slice(0, 32),
        guestsCount,
        travelerBreakdown: typeof body.travelerBreakdown === 'string' ? body.travelerBreakdown.slice(0, 200) : undefined,
        totalAmountKES,
        depositAmountKES,
        paymentType,
        mpesaCode,
        status: mpesaCode ? 'confirmed' : 'pending_verification',
        notes: typeof body.notes === 'string' ? body.notes.slice(0, 500) : undefined,
        revisionCount: 1,
        changeHistory: [
          {
            revision: 1,
            updatedAt: now,
            updatedBy: session?.user.email || String(body.email || 'guest'),
            summary: 'Initial reservation created',
            fields: ['created'],
          },
        ],
        createdAt: typeof body.createdAt === 'string' ? body.createdAt : now,
        updatedAt: now,
      };

      const db = getDb();
      db.bookings[id] = record;
      appendAuditLog({
        userId: session?.user.id,
        email: record.email,
        action: 'BOOKING_CREATED',
        detail: `Reservation ${id} (${record.packageName}) stored on backend`,
        ip,
      });
      await persistDb();

      return res.status(201).json({ booking: record });
    } catch (err) {
      console.error('Create booking error:', err);
      return res.status(500).json({ error: 'Unable to save booking on server.' });
    }
  });

  app.patch('/api/bookings/:id', async (req, res) => {
    try {
      const ip = getClientIp(req);
      const session = getAuthenticatedSession(req);
      if (!session) {
        return res.status(401).json({ error: 'Sign in required to modify a booking.' });
      }
      if (session.user.mfaEnabled && !session.token.mfaVerified) {
        return res.status(403).json({ error: 'MFA verification required before updating bookings.' });
      }

      const bookingId = req.params.id;
      const db = getDb();
      const booking = db.bookings[bookingId];
      if (!booking) {
        return res.status(404).json({ error: 'Booking not found.' });
      }

      const isStaff = session.user.role === 'admin' || session.user.role === 'agent';
      const isOwner =
        booking.ownerId === session.user.id ||
        booking.email.toLowerCase() === session.user.email.toLowerCase();

      if (!isStaff && !isOwner) {
        return res.status(403).json({ error: 'You do not have permission to update this booking.' });
      }

      if (booking.status === 'cancelled' && !isStaff) {
        return res.status(400).json({ error: 'Cancelled bookings are locked. Contact SafariQuest support.' });
      }

      const { travelDate, guestsCount, paymentType, mpesaCode, notes, status } = req.body || {};
      const changedFields: string[] = [];
      const summaryParts: string[] = [];

      if (typeof travelDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(travelDate) && travelDate !== booking.travelDate) {
        summaryParts.push(`Date: ${booking.travelDate} → ${travelDate}`);
        booking.travelDate = travelDate;
        changedFields.push('travelDate');
      }

      if (guestsCount !== undefined) {
        const nextGuests = Math.min(50, Math.max(1, Math.round(Number(guestsCount))));
        if (Number.isFinite(nextGuests) && nextGuests !== booking.guestsCount) {
          const perGuestKES = booking.guestsCount > 0 ? booking.totalAmountKES / booking.guestsCount : booking.totalAmountKES;
          booking.totalAmountKES = Math.round(perGuestKES * nextGuests);
          booking.depositAmountKES = Math.round(booking.totalAmountKES * 0.3);
          summaryParts.push(`Guests: ${booking.guestsCount} → ${nextGuests}`);
          booking.guestsCount = nextGuests;
          changedFields.push('guestsCount', 'totalAmountKES', 'depositAmountKES');
        }
      }

      if ((paymentType === 'full' || paymentType === 'deposit') && paymentType !== booking.paymentType) {
        summaryParts.push(`Payment plan: ${booking.paymentType} → ${paymentType}`);
        booking.paymentType = paymentType;
        changedFields.push('paymentType');
      }

      if (typeof mpesaCode === 'string') {
        const cleanCode = mpesaCode.trim().toUpperCase().slice(0, 32);
        if (cleanCode && cleanCode !== booking.mpesaCode) {
          booking.mpesaCode = cleanCode;
          booking.status = 'confirmed';
          summaryParts.push(`M-Pesa Ref verified: ${cleanCode}`);
          changedFields.push('mpesaCode', 'status');
        }
      }

      if (typeof notes === 'string' && notes.trim().slice(0, 500) !== (booking.notes || '')) {
        booking.notes = notes.trim().slice(0, 500);
        summaryParts.push('Traveler notes updated');
        changedFields.push('notes');
      }

      if (status === 'cancelled' || (isStaff && (status === 'confirmed' || status === 'pending_verification'))) {
        if (status !== booking.status) {
          summaryParts.push(`Status: ${booking.status} → ${status}`);
          booking.status = status;
          changedFields.push('status');
        }
      }

      if (changedFields.length === 0) {
        return res.status(400).json({ error: 'No changes detected in update request.' });
      }

      const now = new Date().toISOString();
      booking.revisionCount += 1;
      booking.updatedAt = now;
      booking.changeHistory.unshift({
        revision: booking.revisionCount,
        updatedAt: now,
        updatedBy: session.user.email,
        summary: summaryParts.join(' · '),
        fields: changedFields,
      });

      appendAuditLog({
        userId: session.user.id,
        email: session.user.email,
        action: 'BOOKING_UPDATED',
        detail: `${booking.id} Rev #${booking.revisionCount}: ${summaryParts.join(' · ')}`,
        ip,
      });
      await persistDb();

      return res.json({ booking });
    } catch (err) {
      console.error('Update booking error:', err);
      return res.status(500).json({ error: 'Failed to update booking.' });
    }
  });

  // =========================================================================
  // TOUR PACKAGE CATALOG LIVE UPDATES (ADMIN / AGENT)
  // =========================================================================

  app.get('/api/packages', (_req, res) => {
    const db = getDb();
    return res.json({ overrides: db.packageUpdates });
  });

  app.patch('/api/packages/:id', async (req, res) => {
    try {
      const ip = getClientIp(req);
      const session = getAuthenticatedSession(req);
      if (!session) {
        return res.status(401).json({ error: 'Authentication required to update packages.' });
      }
      if (session.user.role !== 'admin' && session.user.role !== 'agent') {
        return res.status(403).json({ error: 'Admin or Agent authorization required to update catalog packages.' });
      }
      if (session.user.mfaEnabled && !session.token.mfaVerified) {
        return res.status(403).json({ error: 'MFA verification required for catalog updates.' });
      }

      const packageId = req.params.id;
      if (!/^[a-zA-Z0-9_-]{2,64}$/.test(packageId)) {
        return res.status(400).json({ error: 'Invalid package ID format.' });
      }

      const db = getDb();
      const prevOverride = db.packageUpdates[packageId];
      const existing: TourPackageOverrideRecord = prevOverride
        ? { ...prevOverride }
        : {
            id: packageId,
            updatedBy: session.user.email,
            updatedAt: new Date().toISOString(),
          };
      const prevKes = prevOverride?.pricePerPersonKES;
      const prevUsd = prevOverride?.fixedUsdPrice;
      const prevEur = prevOverride?.fixedEurPrice;

      const body = req.body || {};
      const updatedFields: string[] = [];

      if (typeof body.title === 'string' && body.title.trim().length >= 2) {
        existing.title = body.title.trim().slice(0, 160);
        updatedFields.push('title');
      }
      if (body.pricePerPersonKES !== undefined) {
        const kes = Number(body.pricePerPersonKES);
        if (Number.isFinite(kes) && kes >= 1000 && kes <= 50000000) {
          existing.pricePerPersonKES = Math.round(kes);
          updatedFields.push('pricePerPersonKES');
        }
      }
      if (body.fixedUsdPrice !== undefined) {
        if (body.fixedUsdPrice === null || body.fixedUsdPrice === '') {
          delete existing.fixedUsdPrice;
          updatedFields.push('fixedUsdPrice');
        } else {
          const usd = Number(body.fixedUsdPrice);
          if (Number.isFinite(usd) && usd >= 1 && usd <= 500000) {
            existing.fixedUsdPrice = Number(usd.toFixed(2));
            updatedFields.push('fixedUsdPrice');
          }
        }
      }
      if (body.fixedEurPrice !== undefined) {
        if (body.fixedEurPrice === null || body.fixedEurPrice === '') {
          delete existing.fixedEurPrice;
          updatedFields.push('fixedEurPrice');
        } else {
          const eur = Number(body.fixedEurPrice);
          if (Number.isFinite(eur) && eur >= 1 && eur <= 500000) {
            existing.fixedEurPrice = Number(eur.toFixed(2));
            updatedFields.push('fixedEurPrice');
          }
        }
      }
      if (body.durationDays !== undefined) {
        const days = Math.round(Number(body.durationDays));
        if (Number.isFinite(days) && days >= 1 && days <= 60) {
          existing.durationDays = days;
          updatedFields.push('durationDays');
        }
      }
      if (body.nightsCount !== undefined) {
        const nights = Math.round(Number(body.nightsCount));
        if (Number.isFinite(nights) && nights >= 0 && nights <= 60) {
          existing.nightsCount = nights;
          updatedFields.push('nightsCount');
        }
      }
      if (typeof body.mealPlan === 'string') {
        existing.mealPlan = body.mealPlan.trim().slice(0, 100) || undefined;
        updatedFields.push('mealPlan');
      }
      if (typeof body.badge === 'string') {
        existing.badge = body.badge.trim().slice(0, 64) || undefined;
        updatedFields.push('badge');
      }
      if (typeof body.description === 'string' && body.description.trim().length >= 10) {
        existing.description = body.description.trim().slice(0, 800);
        updatedFields.push('description');
      }
      if (typeof body.featured === 'boolean') {
        existing.featured = body.featured;
        updatedFields.push('featured');
      }

      if (updatedFields.length === 0) {
        return res.status(400).json({ error: 'No valid package updates provided.' });
      }

      existing.updatedBy = session.user.email;
      existing.updatedAt = new Date().toISOString();
      db.packageUpdates[packageId] = existing;

      appendAuditLog({
        userId: session.user.id,
        email: session.user.email,
        action: 'PACKAGE_UPDATED',
        detail: `Updated ${packageId}: ${updatedFields.join(', ')}`,
        ip,
      });
      await persistDb();

      // Sync catalog overrides in real time & push notifications for price drops / offers / status
      broadcastPackageOverrideUpdate(packageId, db.packageUpdates);

      const pkgDisplayTitle = existing.title || packageId;
      const droppedUsd =
        typeof prevUsd === 'number' &&
        typeof existing.fixedUsdPrice === 'number' &&
        existing.fixedUsdPrice < prevUsd;
      const droppedEur =
        typeof prevEur === 'number' &&
        typeof existing.fixedEurPrice === 'number' &&
        existing.fixedEurPrice < prevEur;
      const droppedKes =
        typeof prevKes === 'number' &&
        typeof existing.pricePerPersonKES === 'number' &&
        existing.pricePerPersonKES < prevKes;

      const isOfferBadge =
        typeof existing.badge === 'string' &&
        /offer|deal|save|promo|discount|flash|special|limited/i.test(existing.badge);

      if (droppedUsd || droppedEur || droppedKes) {
        const oldPriceLabel = droppedUsd
          ? `$${prevUsd!.toLocaleString()} USD`
          : droppedEur
          ? `€${prevEur!.toLocaleString()} EUR`
          : `KES ${prevKes!.toLocaleString()}`;
        const newPriceLabel = droppedUsd
          ? `$${existing.fixedUsdPrice!.toLocaleString()} USD`
          : droppedEur
          ? `€${existing.fixedEurPrice!.toLocaleString()} EUR`
          : `KES ${existing.pricePerPersonKES!.toLocaleString()}`;

        void dispatchNotificationEvent({
          category: 'price_drop',
          title: `Price Drop: ${pkgDisplayTitle}`,
          body: `Now reduced from ${oldPriceLabel} to ${newPriceLabel} per person. Book with a 30% M-Pesa deposit.`,
          packageId,
          badge: existing.badge || 'Price Drop',
          oldPriceLabel,
          newPriceLabel,
          createdBy: session.user.fullName,
        });
      } else if (isOfferBadge || (updatedFields.includes('featured') && existing.featured)) {
        void dispatchNotificationEvent({
          category: 'special_offer',
          title: `Special Offer: ${pkgDisplayTitle}`,
          body: `${existing.badge ? `[${existing.badge}] ` : ''}${existing.description || 'Limited-time curated rate now live on SafariQuest.'}`.slice(0, 260),
          packageId,
          badge: existing.badge || 'Special Offer',
          newPriceLabel: existing.fixedUsdPrice
            ? `$${existing.fixedUsdPrice.toLocaleString()} USD`
            : existing.fixedEurPrice
            ? `€${existing.fixedEurPrice.toLocaleString()} EUR`
            : existing.pricePerPersonKES
            ? `KES ${existing.pricePerPersonKES.toLocaleString()}`
            : undefined,
          createdBy: session.user.fullName,
        });
      } else {
        void dispatchNotificationEvent({
          category: 'package_status',
          title: `Package Status Updated: ${pkgDisplayTitle}`,
          body: `${existing.badge ? `Status: ${existing.badge}. ` : ''}Rates or departure details updated (${updatedFields.join(', ')}).`.slice(0, 260),
          packageId,
          badge: existing.badge || 'Updated',
          newPriceLabel: existing.fixedUsdPrice
            ? `$${existing.fixedUsdPrice.toLocaleString()} USD`
            : existing.fixedEurPrice
            ? `€${existing.fixedEurPrice.toLocaleString()} EUR`
            : existing.pricePerPersonKES
            ? `KES ${existing.pricePerPersonKES.toLocaleString()}`
            : undefined,
          createdBy: session.user.fullName,
        });
      }

      return res.json({ override: existing, overrides: db.packageUpdates });
    } catch (err) {
      console.error('Update package error:', err);
      return res.status(500).json({ error: 'Failed to update package.' });
    }
  });

  app.post('/api/packages/:id/reset', async (req, res) => {
    try {
      const ip = getClientIp(req);
      const session = getAuthenticatedSession(req);
      if (!session || (session.user.role !== 'admin' && session.user.role !== 'agent')) {
        return res.status(403).json({ error: 'Admin or Agent authorization required.' });
      }
      if (session.user.mfaEnabled && !session.token.mfaVerified) {
        return res.status(403).json({ error: 'MFA verification required.' });
      }

      const packageId = req.params.id;
      const db = getDb();
      delete db.packageUpdates[packageId];

      appendAuditLog({
        userId: session.user.id,
        email: session.user.email,
        action: 'PACKAGE_RESET',
        detail: `Restored ${packageId} to default catalog specification`,
        ip,
      });
      await persistDb();

      broadcastPackageOverrideUpdate(packageId, db.packageUpdates);

      return res.json({ overrides: db.packageUpdates });
    } catch (err) {
      console.error('Reset package error:', err);
      return res.status(500).json({ error: 'Failed to reset package override.' });
    }
  });
}
