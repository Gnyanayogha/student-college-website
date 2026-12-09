/**
 * Kongu Engineering College - Authentication & User Persistence Service
 * 
 * Features:
 * - Bcrypt password hashing (Never store plain-text passwords)
 * - Cryptographically secure 6-digit OTP generation
 * - 5-minute OTP expiry
 * - Resend cooldown (60 seconds)
 * - Maximum attempts protection (5 attempts max)
 * - Atomic JSON file persistence (data/users.json)
 * - Secure session management
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';

export interface User {
  userId: string;
  fullName: string;
  email: string;
  passwordHash: string;
  emailVerified: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PendingOtpRecord {
  email: string;
  otp: string;
  purpose: 'signup' | 'forgot_password';
  expiresAt: number; // timestamp in ms
  attempts: number;
  maxAttempts: number;
  resendCooldownUntil: number; // timestamp in ms
  createdAt: number;
  tempUserData?: {
    fullName: string;
    passwordHash: string;
  };
  verified?: boolean;
  resetToken?: string;
  resetTokenExpiresAt?: number;
}

export interface SessionRecord {
  token: string;
  userId: string;
  email: string;
  fullName: string;
  expiresAt: number;
  createdAt: number;
}

const DATA_DIR = path.join(process.cwd(), 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');

// In-memory caches for high performance
let usersCache: Map<string, User> = new Map(); // key: email.toLowerCase()
const otpStore: Map<string, PendingOtpRecord> = new Map(); // key: email.toLowerCase()
const sessionStore: Map<string, SessionRecord> = new Map(); // key: sessionToken

// Ensure data directory exists and load existing users
function initStorage() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(USERS_FILE)) {
      const raw = fs.readFileSync(USERS_FILE, 'utf-8');
      const list: User[] = JSON.parse(raw);
      usersCache.clear();
      for (const u of list) {
        usersCache.set(u.email.toLowerCase(), u);
      }
      console.log(`[AUTH SERVICE] Loaded ${usersCache.size} registered users from ${USERS_FILE}`);
    } else {
      saveUsersToDisk([]);
    }
  } catch (err) {
    console.error('[AUTH SERVICE] Error initializing users storage:', err);
  }
}

// Atomic save to disk
function saveUsersToDisk(users: User[]) {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tempFile = `${USERS_FILE}.tmp.${Date.now()}`;
    fs.writeFileSync(tempFile, JSON.stringify(users, null, 2), 'utf-8');
    fs.renameSync(tempFile, USERS_FILE);
  } catch (err) {
    console.error('[AUTH SERVICE] Failed to write users to disk:', err);
  }
}

// Initialize on startup
initStorage();

export const AuthService = {
  /**
   * Find a user by email address
   */
  findUserByEmail(email: string): User | null {
    if (!email) return null;
    return usersCache.get(email.toLowerCase().trim()) || null;
  },

  /**
   * Find a user by userId
   */
  findUserById(userId: string): User | null {
    if (!userId) return null;
    for (const u of usersCache.values()) {
      if (u.userId === userId) return u;
    }
    return null;
  },

  /**
   * Securely hash password using bcrypt
   */
  hashPassword(password: string): string {
    const saltRounds = 10;
    return bcrypt.hashSync(password, saltRounds);
  },

  /**
   * Compare plain-text password with bcrypt hash
   */
  verifyPassword(password: string, hash: string): boolean {
    return bcrypt.compareSync(password, hash);
  },

  /**
   * Generate cryptographically secure 6-digit OTP
   */
  generateSecureOtp(): string {
    const num = crypto.randomInt(100000, 1000000);
    return num.toString();
  },

  /**
   * Create an OTP record for Signup
   * Valid for 5 minutes (300,000ms), 60s resend cooldown, 5 max attempts
   */
  createSignupOtp(fullName: string, email: string, passwordHash: string): { otp: string; record: PendingOtpRecord } {
    const normalizedEmail = email.toLowerCase().trim();
    const otp = this.generateSecureOtp();
    const now = Date.now();

    const record: PendingOtpRecord = {
      email: normalizedEmail,
      otp,
      purpose: 'signup',
      expiresAt: now + 5 * 60 * 1000, // 5 minutes
      attempts: 0,
      maxAttempts: 5,
      resendCooldownUntil: now + 60 * 1000, // 60 seconds
      createdAt: now,
      tempUserData: {
        fullName: fullName.trim(),
        passwordHash,
      },
    };

    otpStore.set(normalizedEmail, record);
    return { otp, record };
  },

  /**
   * Create an OTP record for Forgot Password
   */
  createForgotPasswordOtp(email: string): { otp: string; record: PendingOtpRecord } {
    const normalizedEmail = email.toLowerCase().trim();
    const otp = this.generateSecureOtp();
    const now = Date.now();

    const record: PendingOtpRecord = {
      email: normalizedEmail,
      otp,
      purpose: 'forgot_password',
      expiresAt: now + 5 * 60 * 1000, // 5 minutes
      attempts: 0,
      maxAttempts: 5,
      resendCooldownUntil: now + 60 * 1000, // 60 seconds
      createdAt: now,
    };

    otpStore.set(normalizedEmail, record);
    return { otp, record };
  },

  /**
   * Check if a resend is allowed (enforcing cooldown)
   */
  canResendOtp(email: string): { allowed: boolean; waitSeconds?: number } {
    const normalizedEmail = email.toLowerCase().trim();
    const record = otpStore.get(normalizedEmail);
    if (!record) {
      return { allowed: true };
    }
    const now = Date.now();
    if (now < record.resendCooldownUntil) {
      const waitSeconds = Math.ceil((record.resendCooldownUntil - now) / 1000);
      return { allowed: false, waitSeconds };
    }
    return { allowed: true };
  },

  /**
   * Retrieve active OTP record for inspection
   */
  getOtpRecord(email: string): PendingOtpRecord | null {
    return otpStore.get(email.toLowerCase().trim()) || null;
  },

  /**
   * Verify an OTP code entered by the user
   */
  verifyOtp(email: string, enteredOtp: string, expectedPurpose: 'signup' | 'forgot_password'): {
    success: boolean;
    message: string;
    user?: User;
    resetToken?: string;
    attemptsLeft?: number;
    expired?: boolean;
  } {
    const normalizedEmail = email.toLowerCase().trim();
    const record = otpStore.get(normalizedEmail);

    if (!record || record.purpose !== expectedPurpose) {
      return {
        success: false,
        message: 'No active OTP request found for this email. Please request a new OTP.',
      };
    }

    const now = Date.now();

    // Check expiration
    if (now > record.expiresAt) {
      otpStore.delete(normalizedEmail);
      return {
        success: false,
        expired: true,
        message: 'The OTP has expired. Please request a new OTP.',
      };
    }

    // Check maximum attempts limit
    if (record.attempts >= record.maxAttempts) {
      otpStore.delete(normalizedEmail);
      return {
        success: false,
        message: 'Maximum OTP attempts exceeded. Please request a new OTP for security reasons.',
      };
    }

    // Verify digits
    const cleanedEnteredOtp = enteredOtp.replace(/\D/g, '');
    if (cleanedEnteredOtp !== record.otp) {
      record.attempts += 1;
      const attemptsLeft = Math.max(0, record.maxAttempts - record.attempts);

      if (attemptsLeft === 0) {
        otpStore.delete(normalizedEmail);
        return {
          success: false,
          attemptsLeft: 0,
          message: 'Incorrect OTP. Maximum attempts exceeded. This OTP has been invalidated.',
        };
      }

      return {
        success: false,
        attemptsLeft,
        message: `Invalid OTP code. You have ${attemptsLeft} attempt${attemptsLeft === 1 ? '' : 's'} remaining.`,
      };
    }

    // OTP IS VALID!
    if (expectedPurpose === 'signup') {
      if (!record.tempUserData) {
        return { success: false, message: 'Signup data corrupted. Please sign up again.' };
      }

      // Create permanent user account
      const newUser: User = {
        userId: `KEC-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
        fullName: record.tempUserData.fullName,
        email: normalizedEmail,
        passwordHash: record.tempUserData.passwordHash,
        emailVerified: true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      usersCache.set(normalizedEmail, newUser);
      saveUsersToDisk(Array.from(usersCache.values()));
      otpStore.delete(normalizedEmail);

      console.log(`[AUTH SERVICE] New user verified and created: ${newUser.email} (${newUser.userId})`);

      return {
        success: true,
        message: 'Email verified successfully!',
        user: newUser,
      };
    }

    if (expectedPurpose === 'forgot_password') {
      // Mark verified and generate single-use password reset token (valid for 10 minutes)
      const resetToken = crypto.randomBytes(32).toString('hex');
      record.verified = true;
      record.resetToken = resetToken;
      record.resetTokenExpiresAt = now + 10 * 60 * 1000;

      return {
        success: true,
        message: 'OTP verified successfully.',
        resetToken,
      };
    }

    return { success: false, message: 'Unknown purpose.' };
  },

  /**
   * Reset user password using verified resetToken
   */
  resetPassword(email: string, resetToken: string, newPassword: string): { success: boolean; message: string } {
    const normalizedEmail = email.toLowerCase().trim();
    const record = otpStore.get(normalizedEmail);

    if (!record || !record.verified || record.resetToken !== resetToken) {
      return { success: false, message: 'Invalid or expired password reset session. Please request a new OTP.' };
    }

    const now = Date.now();
    if (record.resetTokenExpiresAt && now > record.resetTokenExpiresAt) {
      otpStore.delete(normalizedEmail);
      return { success: false, message: 'Password reset session expired. Please request a new OTP.' };
    }

    const user = usersCache.get(normalizedEmail);
    if (!user) {
      return { success: false, message: 'User account not found.' };
    }

    // Hash and update password
    user.passwordHash = this.hashPassword(newPassword);
    user.updatedAt = new Date().toISOString();
    usersCache.set(normalizedEmail, user);
    saveUsersToDisk(Array.from(usersCache.values()));

    // Invalidate OTP/resetToken
    otpStore.delete(normalizedEmail);

    console.log(`[AUTH SERVICE] Password successfully reset for: ${normalizedEmail}`);
    return { success: true, message: 'Password updated successfully!' };
  },

  /**
   * Authenticate user login
   */
  login(email: string, password: string,rememberMe: boolean=false):{
    success: boolean;
    message: string;
    token?: string;
    user?: {
      userId: string;
      fullName: string;
      email: string;
      emailVerified: boolean;
      createdAt: string;
    };
  } {
    const normalizedEmail = email.toLowerCase().trim();
    const user = usersCache.get(normalizedEmail);

    if (!user) {
      return { success: false, message: 'Invalid email address or password.' };
    }

    const isMatch = this.verifyPassword(password, user.passwordHash);
    if (!isMatch) {
      return { success: false, message: 'Invalid email address or password.' };
    }

    if (!user.emailVerified) {
      return { success: false, message: 'Your email address is not verified yet. Please verify first.' };
    }

    // Create session token based on Remember Me
const token = crypto.randomBytes(36).toString('hex');
const sessionDuration = rememberMe
  ? 30 * 24 * 60 * 60 * 1000
  : 24 * 60 * 60 * 1000;
const expiresAt = Date.now() + sessionDuration;

    sessionStore.set(token, {
      token,
      userId: user.userId,
      email: user.email,
      fullName: user.fullName,
      expiresAt,
      createdAt: Date.now(),
    });

    return {
      success: true,
      message: 'Login successful!',
      token,
      user: {
        userId: user.userId,
        fullName: user.fullName,
        email: user.email,
        emailVerified: user.emailVerified,
        createdAt: user.createdAt,
      },
    };
  },

  /**
   * Validate session token
   */
  validateSession(token: string): User | null {
    if (!token) return null;
    const session = sessionStore.get(token);
    if (!session) return null;

    if (Date.now() > session.expiresAt) {
      sessionStore.delete(token);
      return null;
    }

    return this.findUserById(session.userId);
  },

  /**
   * Destroy session
   */
  destroySession(token: string): boolean {
    if (!token) return false;
    return sessionStore.delete(token);
  },
};
