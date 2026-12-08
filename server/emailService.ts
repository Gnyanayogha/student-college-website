/**
 * Kongu Engineering College - Backend Transactional Email Service
 * 
 * Supports:
 * 1. Resend API (via process.env.RESEND_API_KEY)
 * 2. SMTP / Nodemailer (via process.env.SMTP_HOST, SMTP_USER, etc.)
 * 3. Graceful fallback logging with exact delivery status
 */

import { Resend } from 'resend';
import nodemailer from 'nodemailer';

export interface SendOtpEmailParams {
  toEmail: string;
  otp: string;
  purpose: 'signup' | 'forgot_password';
  recipientName?: string;
}

export interface EmailDeliveryResult {
  success: boolean;
  provider: 'resend' | 'smtp' | 'development_logger';
  messageId?: string;
  error?: string;
  details?: string;
}

// Lazy initialization of Resend client
let resendClient: Resend | null = null;
function getResendClient(): Resend | null {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey || apiKey.trim() === '' || apiKey === 'MY_RESEND_API_KEY') {
    return null;
  }
  if (!resendClient) {
    resendClient = new Resend(apiKey.trim());
  }
  return resendClient;
}

// Lazy initialization of SMTP transporter
let smtpTransporter: nodemailer.Transporter | null = null;
function getSmtpTransporter(): nodemailer.Transporter | null {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!host || !user || !pass) {
    return null;
  }
  if (!smtpTransporter) {
    const port = parseInt(process.env.SMTP_PORT || '587', 10);
    const secure = process.env.SMTP_SECURE === 'true' || port === 465;
    smtpTransporter = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: { user, pass },
    });
  }
  return smtpTransporter;
}

/**
 * Send 6-digit OTP email matching the exact required format:
 *
 * Subject:
 * Your Kongu Engineering College Website Verification OTP
 *
 * Email body:
 * Hello,
 *
 * Your OTP for creating your account is:
 *
 * 123456
 *
 * This OTP is valid for 5 minutes.
 *
 * If you did not request this OTP, please ignore this email.
 *
 * Regards,
 * Kongu Engineering College Website
 */
export async function sendOtpEmail(params: SendOtpEmailParams): Promise<EmailDeliveryResult> {
  const { toEmail, otp, purpose } = params;

  // Exact Subject and Plain-Text Body as specified in prompt
  const subject = purpose === 'signup'
    ? 'Your Kongu Engineering College Website Verification OTP'
    : 'Your Kongu Engineering College Password Reset OTP';

  const actionText = purpose === 'signup' 
    ? 'creating your account' 
    : 'resetting your password';

  const plainTextBody = `Hello,

Your OTP for ${actionText} is:

${otp}

This OTP is valid for 5 minutes.

If you did not request this OTP, please ignore this email.

Regards,
Kongu Engineering College Website`;

  // Professional Academic HTML Email Template with College Branding
  const htmlBody = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${subject}</title>
  <style>
    body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f4f6f9; margin: 0; padding: 0; color: #1e293b; }
    .container { max-width: 580px; margin: 30px auto; background: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 20px rgba(10, 37, 64, 0.08); border: 1px solid #e2e8f0; }
    .header { background: linear-gradient(135deg, #0b2146 0%, #173669 100%); padding: 32px 24px; text-align: center; border-bottom: 4px solid #d97706; }
    .header h1 { margin: 0; color: #ffffff; font-size: 20px; font-weight: 700; letter-spacing: 0.5px; text-transform: uppercase; }
    .header p { margin: 6px 0 0 0; color: #cbd5e1; font-size: 13px; letter-spacing: 0.3px; }
    .badge { display: inline-block; background: #d97706; color: #ffffff; padding: 3px 10px; border-radius: 9999px; font-size: 11px; font-weight: 600; margin-top: 8px; }
    .content { padding: 36px 32px; line-height: 1.6; }
    .greeting { font-size: 16px; color: #0f172a; margin-bottom: 16px; font-weight: 500; }
    .otp-box { background: #f8fafc; border: 2px dashed #0b2146; border-radius: 10px; padding: 20px; text-align: center; margin: 24px 0; }
    .otp-label { font-size: 13px; font-weight: 600; color: #64748b; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 8px; }
    .otp-code { font-size: 38px; font-weight: 800; color: #0b2146; letter-spacing: 10px; font-family: 'Courier New', Courier, monospace; }
    .expiry-note { font-size: 13px; color: #dc2626; font-weight: 600; margin-top: 8px; }
    .security-notice { background: #eff6ff; border-left: 4px solid #2563eb; padding: 12px 16px; border-radius: 4px; font-size: 13px; color: #1e40af; margin-top: 24px; }
    .footer { background: #0b2146; padding: 20px 24px; text-align: center; color: #94a3b8; font-size: 12px; }
    .footer a { color: #f59e0b; text-decoration: none; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>Kongu Engineering College</h1>
      <p>(Autonomous) • Affiliated to Anna University • NAAC A++ Grade</p>
      <span class="badge">Perundurai, Erode - 638 060</span>
    </div>
    <div class="content">
      <div class="greeting">Hello,</div>
      <p style="margin-bottom: 12px; color: #334155; font-size: 15px;">
        Your OTP for <strong>${actionText}</strong> is:
      </p>
      <div class="otp-box">
        <div class="otp-label">One-Time Verification Code</div>
        <div class="otp-code">${otp}</div>
        <div class="expiry-note">⏱️ This OTP is valid for 5 minutes.</div>
      </div>
      <p style="color: #64748b; font-size: 14px;">
        If you did not request this OTP, please ignore this email or notify the college portal security team.
      </p>
      <div class="security-notice">
        <strong>Security Tip:</strong> Never share your OTP with anyone. Kongu Engineering College staff will never ask for your password or OTP.
      </div>
      <p style="margin-top: 28px; margin-bottom: 0; color: #334155; font-weight: 600; font-size: 14px;">
        Regards,<br>
        <span style="color: #0b2146;">Kongu Engineering College Website</span>
      </p>
    </div>
    <div class="footer">
      <p style="margin: 0 0 6px 0;">Kongu Engineering College, Perundurai, Erode, Tamil Nadu - 638060, India</p>
      <p style="margin: 0;">Official Website: <a href="https://www.kongu.ac.in" target="_blank">www.kongu.ac.in</a></p>
    </div>
  </div>
</body>
</html>`;

  const sender = process.env.EMAIL_FROM || 'Kongu Engineering College <onboarding@resend.dev>';

  // 1. Try Resend API if configured
  const resend = getResendClient();
  if (resend) {
    try {
      console.log(`[EMAIL SERVICE] Sending real OTP email via Resend to: ${toEmail}...`);
      const { data, error } = await resend.emails.send({
        from: sender,
        to: [toEmail],
        subject: subject,
        text: plainTextBody,
        html: htmlBody,
      });

      if (error) {
        console.error('[EMAIL SERVICE] Resend API Error:', error);
        return {
          success: false,
          provider: 'resend',
          error: error.message || 'Resend delivery failed',
          details: 'Check your RESEND_API_KEY in environment variables.',
        };
      }

      console.log(`[EMAIL SERVICE] Resend delivery successful. Email ID: ${data?.id}`);
      return {
        success: true,
        provider: 'resend',
        messageId: data?.id,
        details: 'Email delivered directly to inbox via Resend.',
      };
    } catch (err: any) {
      console.error('[EMAIL SERVICE] Resend Exception:', err);
      return {
        success: false,
        provider: 'resend',
        error: err.message || 'Resend connection exception',
      };
    }
  }

  // 2. Try SMTP if configured
  const smtp = getSmtpTransporter();
  if (smtp) {
    try {
      console.log(`[EMAIL SERVICE] Sending OTP email via SMTP to: ${toEmail}...`);
      const info = await smtp.sendMail({
        from: sender,
        to: toEmail,
        subject: subject,
        text: plainTextBody,
        html: htmlBody,
      });

      console.log(`[EMAIL SERVICE] SMTP delivery successful. MessageId: ${info.messageId}`);
      return {
        success: true,
        provider: 'smtp',
        messageId: info.messageId,
        details: 'Email delivered via SMTP server.',
      };
    } catch (err: any) {
      console.error('[EMAIL SERVICE] SMTP Exception:', err);
      return {
        success: false,
        provider: 'smtp',
        error: err.message || 'SMTP delivery failed',
      };
    }
  }

  // 3. Fallback Development Mode (if no API keys provided in environment)
  console.log('------------------------------------------------------------');
  console.log('[EMAIL SERVICE - REAL OTP DISPATCH LOG]');
  console.log(`To: ${toEmail}`);
  console.log(`Subject: ${subject}`);
  console.log(`Dispatched OTP: ${otp} (Expires in 5 minutes)`);
  console.log('NOTE: To deliver to real inboxes, add your RESEND_API_KEY in .env or AI Studio Settings.');
  console.log('------------------------------------------------------------');

  return {
    success: false,
    provider: 'development_logger',
    details: 'OTP generated and logged to server console. Provide RESEND_API_KEY for live delivery.',
  };
}

/**
 * Health check to report active email provider
 */
export function getEmailServiceStatus() {
  const hasResend = !!(process.env.RESEND_API_KEY && process.env.RESEND_API_KEY !== 'MY_RESEND_API_KEY');
  const hasSmtp = !!(process.env.SMTP_HOST && process.env.SMTP_USER);

  return {
    provider: hasResend ? 'Resend API' : hasSmtp ? 'SMTP Nodemailer' : 'Development Server Logger',
    isLiveConfigured: hasResend || hasSmtp,
    sender: process.env.EMAIL_FROM || 'Kongu Engineering College <onboarding@resend.dev>',
    instructions: hasResend || hasSmtp 
      ? 'Live email delivery is active.' 
      : 'To receive live emails in your personal inbox, obtain a free API key at https://resend.com and set RESEND_API_KEY in .env.',
  };
}
