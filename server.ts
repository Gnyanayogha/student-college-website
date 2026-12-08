import express, { Request, Response } from 'express';
import path from 'path';
import cookieParser from 'cookie-parser';
import { createServer as createViteServer } from 'vite';
import { AuthService } from './server/authService.ts';
import { sendOtpEmail, getEmailServiceStatus } from './server/emailService.ts';

const app = express();
const PORT = 3000;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Helper to extract session token
function getBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.substring(7).trim();
  }
  if (req.cookies && req.cookies.kec_session) {
    return req.cookies.kec_session;
  }
  return null;
}

// ==========================================
// 1. HEALTH & EMAIL STATUS ENDPOINTS
// ==========================================
app.get('/api/health', (req: Request, res: Response) => {
  res.json({
    status: 'ok',
    institution: 'Kongu Engineering College',
    time: new Date().toISOString(),
  });
});

app.get('/api/auth/email-service-status', (req: Request, res: Response) => {
  const status = getEmailServiceStatus();
  res.json(status);
});

// ==========================================
// 2. SIGNUP - SEND OTP
// ==========================================
app.post('/api/auth/send-signup-otp', async (req: Request, res: Response): Promise<void> => {
  try {
    const { fullName, email, password, confirmPassword } = req.body;

    // 1. Validate Full Name
    if (!fullName || typeof fullName !== 'string' || fullName.trim().length < 2) {
      res.status(400).json({ success: false, message: 'Please provide your valid full name (minimum 2 characters).' });
      return;
    }

    // 2. Validate Email
    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    if (!email || typeof email !== 'string' || !emailRegex.test(email.trim())) {
      res.status(400).json({ success: false, message: 'Please enter a valid email address.' });
      return;
    }

    const cleanEmail = email.trim().toLowerCase();

    // 3. Validate Password
    if (!password || typeof password !== 'string' || password.length < 8) {
      res.status(400).json({ success: false, message: 'Password must be at least 8 characters long.' });
      return;
    }

    if (password !== confirmPassword) {
      res.status(400).json({ success: false, message: 'Password and Confirm Password do not match.' });
      return;
    }

    // 4. Check if account already exists
    const existingUser = AuthService.findUserByEmail(cleanEmail);
    if (existingUser && existingUser.emailVerified) {
      res.status(400).json({
        success: false,
        message: 'An account with this email address already exists. Please log in.',
      });
      return;
    }

    // 5. Check Resend Cooldown
    const cooldownCheck = AuthService.canResendOtp(cleanEmail);
    if (!cooldownCheck.allowed) {
      res.status(429).json({
        success: false,
        message: `Please wait ${cooldownCheck.waitSeconds} seconds before requesting another OTP.`,
      });
      return;
    }

    // 6. Securely Hash Password
    const passwordHash = AuthService.hashPassword(password);

    // 7. Generate Secure 6-Digit OTP and store pending registration
    const { otp } = AuthService.createSignupOtp(fullName, cleanEmail, passwordHash);

    // 8. Send Real Email via configured backend service
    const delivery = await sendOtpEmail({
      toEmail: cleanEmail,
      otp,
      purpose: 'signup',
      recipientName: fullName,
    });

    res.json({
      success: true,
      message: 'A 6-digit OTP has been dispatched to your email address.',
      email: cleanEmail,
      cooldownSeconds: 60,
      deliveryProvider: delivery.provider,
      deliveryDetails: delivery.details,
    });
  } catch (err: any) {
    console.error('[API] /send-signup-otp error:', err);
    res.status(500).json({ success: false, message: 'Internal server error while sending OTP.' });
  }
});

// ==========================================
// 3. VERIFY OTP (FOR SIGNUP OR FORGOT PASSWORD)
// ==========================================
app.post('/api/auth/verify-otp', (req: Request, res: Response): void => {
  try {
    const { email, otp, purpose } = req.body;

    if (!email || !otp) {
      res.status(400).json({ success: false, message: 'Email and 6-digit OTP code are required.' });
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanOtp = String(otp).trim();

    if (cleanOtp.length !== 6 || !/^\d{6}$/.test(cleanOtp)) {
      res.status(400).json({ success: false, message: 'Please enter all 6 numeric digits of your OTP.' });
      return;
    }

    const validPurpose = purpose === 'forgot_password' ? 'forgot_password' : 'signup';
    const result = AuthService.verifyOtp(cleanEmail, cleanOtp, validPurpose);

    if (!result.success) {
      res.status(400).json({
        success: false,
        message: result.message,
        attemptsLeft: result.attemptsLeft,
        expired: result.expired,
      });
      return;
    }

    // Success response
    res.json({
      success: true,
      message: result.message, // e.g. "Email verified successfully!"
      user: result.user
        ? {
            userId: result.user.userId,
            fullName: result.user.fullName,
            email: result.user.email,
          }
        : undefined,
      resetToken: result.resetToken,
    });
  } catch (err: any) {
    console.error('[API] /verify-otp error:', err);
    res.status(500).json({ success: false, message: 'Internal server error while verifying OTP.' });
  }
});

// ==========================================
// 4. RESEND OTP
// ==========================================
app.post('/api/auth/resend-otp', async (req: Request, res: Response): Promise<void> => {
  try {
    const { email, purpose } = req.body;
    if (!email) {
      res.status(400).json({ success: false, message: 'Email address is required.' });
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    const validPurpose = purpose === 'forgot_password' ? 'forgot_password' : 'signup';

    // 1. Check Resend Cooldown
    const cooldownCheck = AuthService.canResendOtp(cleanEmail);
    if (!cooldownCheck.allowed) {
      res.status(429).json({
        success: false,
        message: `Please wait ${cooldownCheck.waitSeconds} seconds before resending OTP.`,
      });
      return;
    }

    // 2. Fetch existing active record
    const record = AuthService.getOtpRecord(cleanEmail);
    if (!record) {
      res.status(400).json({
        success: false,
        message: 'No pending OTP session found. Please start the registration or reset process again.',
      });
      return;
    }

    let newOtp = '';
    if (validPurpose === 'signup' && record.tempUserData) {
      const refreshed = AuthService.createSignupOtp(
        record.tempUserData.fullName,
        cleanEmail,
        record.tempUserData.passwordHash
      );
      newOtp = refreshed.otp;
    } else {
      const refreshed = AuthService.createForgotPasswordOtp(cleanEmail);
      newOtp = refreshed.otp;
    }

    // 3. Dispatch fresh email
    const delivery = await sendOtpEmail({
      toEmail: cleanEmail,
      otp: newOtp,
      purpose: validPurpose,
      recipientName: record.tempUserData?.fullName,
    });
    if (!delivery.success) {
  res.status(502).json({
    success: false,
    message: 'Unable to resend OTP email. Please try again later.',
  });
  return;
}

    res.json({
      success: true,
      message: 'A fresh 6-digit verification code has been dispatched to your email.',
      cooldownSeconds: 60,
      deliveryProvider: delivery.provider,
    });
  } catch (err: any) {
    console.error('[API] /resend-otp error:', err);
    res.status(500).json({ success: false, message: 'Failed to resend OTP.' });
  }
});

// ==========================================
// 5. LOGIN
// ==========================================
app.post('/api/auth/login', (req: Request, res: Response): void => {
  try {
    const { email, password, rememberMe } = req.body;

    if (!email || !password) {
      res.status(400).json({ success: false, message: 'Email and password are required.' });
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    const result = AuthService.login(cleanEmail, password);

    if (!result.success) {
      res.status(401).json({ success: false, message: result.message });
      return;
    }

    // Set cookie if requested
    const maxAge = rememberMe ? 30 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
    res.cookie('kec_session', result.token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge,
    });
    if (!delivery.success) {
  res.status(502).json({
    success: false,
    message: 'Unable to resend OTP email. Please try again later.',
  });
  return;
}

    res.json({
      success: true,
      message: 'Login successful! Redirecting to student portal...',
      token: result.token,
      user: result.user,
    });
  } catch (err: any) {
    console.error('[API] /login error:', err);
    res.status(500).json({ success: false, message: 'Internal server error during login.' });
  }
});

// ==========================================
// 6. LOGOUT
// ==========================================
app.post('/api/auth/logout', (req: Request, res: Response): void => {
  const token = getBearerToken(req);
  if (token) {
    AuthService.destroySession(token);
  }
  res.clearCookie('kec_session');
  res.json({ success: true, message: 'Logged out successfully.' });
});

// ==========================================
// 7. GET CURRENT USER PROFILE (/me)
// ==========================================
app.get('/api/auth/me', (req: Request, res: Response): void => {
  const token = getBearerToken(req);
  if (!token) {
    res.status(401).json({ success: false, message: 'Not authenticated. Please log in.' });
    return;
  }

  const user = AuthService.validateSession(token);
  if (!user) {
    res.status(401).json({ success: false, message: 'Session expired. Please log in again.' });
    return;
  }

  res.json({
    success: true,
    user: {
      userId: user.userId,
      fullName: user.fullName,
      email: user.email,
      emailVerified: user.emailVerified,
      createdAt: user.createdAt,
    },
  });
});

// ==========================================
// 8. FORGOT PASSWORD - SEND RESET OTP
// ==========================================
app.post('/api/auth/send-reset-otp', async (req: Request, res: Response): Promise<void> => {
  try {
    const { email } = req.body;
    if (!email) {
      res.status(400).json({ success: false, message: 'Email address is required.' });
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    const user = AuthService.findUserByEmail(cleanEmail);

    if (!user) {
      // For security, don't leak user presence, or show clear feedback
      res.status(404).json({
        success: false,
        message: 'No registered account found with this email address.',
      });
      return;
    }

    // Check cooldown
    const cooldownCheck = AuthService.canResendOtp(cleanEmail);
    if (!cooldownCheck.allowed) {
      res.status(429).json({
        success: false,
        message: `Please wait ${cooldownCheck.waitSeconds} seconds before requesting another reset OTP.`,
      });
      return;
    }

    // Generate reset OTP
    const { otp } = AuthService.createForgotPasswordOtp(cleanEmail);

    // Send real email
   const delivery=await sendOtpEmail({toEmail:cleanEmail,
     otp,
     purpose:'forgot_password
     recipientName:user.fullName,                          
    });
    if (!delivery.success) {
  res.status(502).json({
    success: false,
    message: 'Unable to send password reset email. Please try again later.',
  });
  return;
}
    res.json({
      success: true,
      message: 'Password reset OTP has been dispatched to your email address.',
      email: cleanEmail,
      cooldownSeconds: 60,
      deliveryProvider: delivery.provider,
    });
  } catch (err: any) {
    console.error('[API] /send-reset-otp error:', err);
    res.status(500).json({ success: false, message: 'Failed to send reset OTP.' });
  }
});

// ==========================================
// 9. RESET PASSWORD - SET NEW PASSWORD
// ==========================================
app.post('/api/auth/reset-password', (req: Request, res: Response): void => {
  try {
    const { email, resetToken, newPassword, confirmPassword } = req.body;

    if (!email || !resetToken || !newPassword) {
      res.status(400).json({ success: false, message: 'Email, reset token, and new password are required.' });
      return;
    }

    if (newPassword.length < 8) {
      res.status(400).json({ success: false, message: 'New password must be at least 8 characters long.' });
      return;
    }

    if (newPassword !== confirmPassword) {
      res.status(400).json({ success: false, message: 'New password and confirm password do not match.' });
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    const result = AuthService.resetPassword(cleanEmail, resetToken, newPassword);

    if (!result.success) {
      res.status(400).json({ success: false, message: result.message });
      return;
    }

    res.json({
      success: true,
      message: 'Password updated successfully! You can now log in with your new password.',
    });
  } catch (err: any) {
    console.error('[API] /reset-password error:', err);
    res.status(500).json({ success: false, message: 'Failed to update password.' });
  }
});

// ==========================================
// 10. VITE MIDDLEWARE & STATIC SERVING
// ==========================================
async function start() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'mpa',
    });

    // Clean URL rewrites before Vite handles request
    app.get('/login', (req, res, next) => {
      req.url = '/login.html';
      next();
    });
    app.get('/signup', (req, res, next) => {
      req.url = '/signup.html';
      next();
    });
    app.get('/verify-otp', (req, res, next) => {
      req.url = '/verify-otp.html';
      next();
    });
    app.get('/forgot-password', (req, res, next) => {
      req.url = '/forgot-password.html';
      next();
    });
    app.get('/reset-password', (req, res, next) => {
      req.url = '/reset-password.html';
      next();
    });
    app.get('/dashboard', (req, res, next) => {
      req.url = '/dashboard.html';
      next();
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));

    app.get('/login', (req, res) => res.sendFile(path.join(distPath, 'login.html')));
    app.get('/signup', (req, res) => res.sendFile(path.join(distPath, 'signup.html')));
    app.get('/verify-otp', (req, res) => res.sendFile(path.join(distPath, 'verify-otp.html')));
    app.get('/forgot-password', (req, res) => res.sendFile(path.join(distPath, 'forgot-password.html')));
    app.get('/reset-password', (req, res) => res.sendFile(path.join(distPath, 'reset-password.html')));
    app.get('/dashboard', (req, res) => res.sendFile(path.join(distPath, 'dashboard.html')));

    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`====================================================`);
    console.log(` Kongu Engineering College Portal Server Running`);
    console.log(` Local: http://localhost:${PORT}`);
    console.log(` Port: ${PORT} | Host: 0.0.0.0`);
    console.log(`====================================================`);
  });
}

start();
