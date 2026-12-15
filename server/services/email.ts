import { MailerSend, EmailParams, Sender, Recipient } from "mailersend";
import sgMail from "@sendgrid/mail";
import crypto from 'crypto';
import { db } from '../db';
import { emailVerificationTokens, users } from '@shared/schema';
import { and, eq } from 'drizzle-orm';
import { isEmailSuppressed } from './emailSuppressionService';

const MAILERSEND_API_KEY = process.env.MAILERSEND_API_KEY;
const SENDGRID_API_KEY = process.env.SENDGRID_API_KEY;
const FROM_EMAIL = process.env.FROM_EMAIL || process.env.SENDGRID_FROM_EMAIL || 'noreply@sabq.sa';
const FROM_NAME = 'صحيفة سبق الإلكترونية';

// Get frontend URL from environment or detect from Replit domains
function getFrontendUrl(): string {
  // 1. Use explicit FRONTEND_URL if provided
  if (process.env.FRONTEND_URL) {
    return process.env.FRONTEND_URL;
  }
  
  // 2. Use REPLIT_DOMAINS if available (production)
  if (process.env.REPLIT_DOMAINS) {
    const domains = process.env.REPLIT_DOMAINS.split(',');
    const primaryDomain = domains[0]?.trim();
    if (primaryDomain) {
      return `https://${primaryDomain}`;
    }
  }
  
  // 3. Fallback to localhost for local development
  return 'http://localhost:5000';
}

const FRONTEND_URL = getFrontendUrl();

// Initialize MailerSend
let mailerSend: MailerSend | null = null;

if (!MAILERSEND_API_KEY) {
  console.warn('⚠️  MAILERSEND_API_KEY not set. MailerSend email provider is disabled.');
} else {
  mailerSend = new MailerSend({
    apiKey: MAILERSEND_API_KEY,
  });
  console.log('✅ MailerSend email service initialized');
  console.log(`🔗 Frontend URL for email links: ${FRONTEND_URL}`);
  console.log(`📧 Sending from: ${FROM_EMAIL}`);
}

if (SENDGRID_API_KEY) {
  sgMail.setApiKey(SENDGRID_API_KEY);
  console.log('✅ SendGrid email fallback initialized');
} else if (!MAILERSEND_API_KEY) {
  console.warn('⚠️  No email provider configured. Set MAILERSEND_API_KEY or SENDGRID_API_KEY.');
}

function isTransactionalEmailConfigured(): boolean {
  return !!(MAILERSEND_API_KEY || SENDGRID_API_KEY);
}

export type EmailSendReceipt = { provider: "mailersend" | "sendgrid"; messageId: string | null };

/** معرف الرسالة من ترويسة الرد: كائن عادي (gaxios 6 / SendGrid) أو Headers (gaxios 7). */
export function readMessageIdHeader(headers: unknown): string | null {
  if (!headers || typeof headers !== "object") return null;
  const h = headers as { get?: (name: string) => unknown } & Record<string, unknown>;
  const raw =
    typeof h.get === "function"
      ? h.get("x-message-id")
      : h["x-message-id"] ?? h["X-Message-Id"] ?? h["X-Message-ID"];
  const value = Array.isArray(raw) ? raw[0] : raw;
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

async function sendTransactionalEmail(options: {
  to: string;
  subject: string;
  text?: string;
  html?: string;
}): Promise<EmailSendReceipt> {
  // Deliverability guard (F-05): never (re)send to an address that hard-bounced
  // or filed a spam complaint — that's how a sending domain's reputation rots.
  // Single chokepoint for every transactional send.
  if (await isEmailSuppressed(options.to)) {
    console.warn(`⚠️ Email skipped — recipient suppressed (${options.subject})`); // no PII
    throw new Error('EMAIL_SUPPRESSED');
  }

  if (mailerSend && MAILERSEND_API_KEY) {
    try {
      const sentFrom = new Sender(FROM_EMAIL, FROM_NAME);
      const recipients = [new Recipient(options.to)];

      const emailParams = new EmailParams()
        .setFrom(sentFrom)
        .setTo(recipients)
        .setSubject(options.subject)
        .setHtml(options.html || options.text || '')
        .setText(options.text || '');

      const response = await mailerSend.email.send(emailParams);
      return { provider: "mailersend", messageId: readMessageIdHeader(response?.headers) };
    } catch (error) {
      if (!SENDGRID_API_KEY) {
        throw error;
      }
      console.warn('⚠️ MailerSend failed; falling back to SendGrid:', error instanceof Error ? error.message : error);
    }
  }

  if (SENDGRID_API_KEY) {
    const [response] = await sgMail.send({
      to: options.to,
      from: { email: FROM_EMAIL, name: FROM_NAME },
      subject: options.subject,
      text: options.text || '',
      html: options.html || options.text || '',
    });
    return { provider: "sendgrid", messageId: readMessageIdHeader(response?.headers) };
  }

  throw new Error('No email provider configured. Set MAILERSEND_API_KEY or SENDGRID_API_KEY.');
}

/**
 * Generate a random verification token
 */
function generateToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

/**
 * Hash a verification token for storage at rest (F-13). The raw 256-bit token
 * is emailed in the link; only this SHA-256 digest is persisted, so a DB read
 * (backup/replica/log) can't hand out working verification links. Verification
 * recomputes the digest from the URL token to match.
 */
function hashVerificationToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/**
 * مثل sendEmailNotification لكنه يعيد نتيجة يمكن حفظها: المزوّد ومعرف الرسالة
 * عند القبول، أو سبب الفشل («suppressed» لعنوان محجوب بعد ارتداد/شكوى).
 * لا يرمي أبدًا. قبول المزوّد ليس إثبات وصول؛ الوصول يؤكده Webhook ‏MailerSend.
 */
export async function sendEmailWithReceipt(options: {
  to: string;
  subject: string;
  text?: string;
  html?: string;
}): Promise<
  | { ok: true; provider: EmailSendReceipt["provider"]; messageId: string | null }
  | { ok: false; suppressed: boolean; error: string }
> {
  try {
    const receipt = await sendTransactionalEmail(options);
    console.log(`✅ Email sent: ${options.subject}`);
    return { ok: true, ...receipt };
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : typeof (error as any)?.body?.message === "string"
          ? (error as any).body.message
          : "Failed to send email";
    console.error('❌ Error sending email:', message);
    // لا عناوين بريد في السبب المحفوظ (PII)
    const safe = message.replace(/[^\s@]+@[^\s@]+/g, '[email]').slice(0, 500);
    return { ok: false, suppressed: message === 'EMAIL_SUPPRESSED', error: safe };
  }
}

/**
 * Send a generic email notification
 */
export async function sendEmailNotification(options: {
  to: string;
  subject: string;
  text?: string;
  html?: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    await sendTransactionalEmail(options);
    // لا نسجل عنوان المستلم (PII) — الموضوع يكفي للتشخيص (F-18).
    console.log(`✅ Email sent: ${options.subject}`);
    return { success: true };
  } catch (error) {
    console.error('❌ Error sending email:', error);
    return { 
      success: false, 
      error: error instanceof Error ? error.message : 'Failed to send email' 
    };
  }
}

/**
 * Send email verification to user
 */
export async function sendVerificationEmail(userId: string, email: string): Promise<{ success: boolean; error?: string }> {
  try {
    if (!isTransactionalEmailConfigured()) {
      return { success: false, error: 'No email provider configured. Set MAILERSEND_API_KEY or SENDGRID_API_KEY.' };
    }

    // Generate token
    const token = generateToken();
    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + 24); // Token valid for 24 hours

    // Save token to database — hashed at rest; the raw token goes in the email
    // link only (F-13).
    await db.insert(emailVerificationTokens).values({
      userId,
      token: hashVerificationToken(token),
      expiresAt,
      used: false,
    });

    // Create verification link
    const verificationLink = `${FRONTEND_URL}/verify-email?token=${token}`;

    // Email content
    const htmlContent = `
      <!DOCTYPE html>
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <style>
          body { font-family: 'Tajawal', Arial, sans-serif; background-color: #f5f5f5; margin: 0; padding: 0; direction: rtl; }
          .container { max-width: 600px; margin: 40px auto; background: white; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px rgba(0,0,0,0.1); }
          .header { background: linear-gradient(135deg, #0066cc 0%, #0052a3 100%); padding: 40px 20px; text-align: center; }
          .header h1 { color: white; font-size: 28px; margin: 0; font-weight: bold; }
          .content { padding: 40px 30px; text-align: right; }
          .content h2 { color: #333; font-size: 22px; margin-bottom: 16px; }
          .content p { color: #666; font-size: 16px; line-height: 1.8; margin-bottom: 16px; }
          .button { display: inline-block; background: #0066cc; color: white !important; text-decoration: none; padding: 16px 40px; border-radius: 8px; font-size: 18px; font-weight: bold; margin: 20px 0; transition: background 0.3s; }
          .button:hover { background: #0052a3; }
          .footer { background: #f9f9f9; padding: 24px 30px; text-align: center; color: #999; font-size: 14px; border-top: 1px solid #eee; }
          .divider { border: 0; height: 1px; background: #eee; margin: 24px 0; }
          .en-section { direction: ltr; text-align: left; margin-top: 24px; padding-top: 24px; border-top: 2px solid #eee; }
          .en-section h2 { font-size: 20px; color: #333; margin-bottom: 12px; }
          .en-section p { color: #666; font-size: 15px; line-height: 1.6; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1>🧠 صحيفة سبق الإلكترونية</h1>
          </div>
          
          <div class="content">
            <h2>مرحباً بك في سبق!</h2>
            <p>شكراً لتسجيلك في صحيفة سبق الإلكترونية. لتفعيل حسابك والاستمتاع بجميع المزايا، يرجى تأكيد بريدك الإلكتروني.</p>
            
            <p style="text-align: center;">
              <a href="${verificationLink}" class="button" data-testid="verify-button">
                ✓ تفعيل الحساب
              </a>
            </p>
            
            <p style="color: #999; font-size: 14px;">
              أو انسخ الرابط التالي والصقه في المتصفح:<br>
              <span style="color: #0066cc; word-break: break-all;">${verificationLink}</span>
            </p>
            
            <p style="font-size: 14px; color: #999; margin-top: 24px;">
              ⏰ هذا الرابط صالح لمدة 24 ساعة فقط
            </p>

            <div class="en-section">
              <h2>Welcome to Sabq!</h2>
              <p>Thank you for registering with Sabq News. To activate your account and enjoy all features, please confirm your email address.</p>
              <p style="color: #999; font-size: 13px;">
                Or copy and paste this link into your browser:<br>
                <span style="color: #0066cc; word-break: break-all;">${verificationLink}</span>
              </p>
              <p style="font-size: 13px; color: #999; margin-top: 16px;">
                ⏰ This link is valid for 24 hours only
              </p>
            </div>
          </div>
          
          <div class="footer">
            <p>© ${new Date().getFullYear()} صحيفة سبق الإلكترونية - Sabq News</p>
            <p style="font-size: 12px; margin-top: 8px;">إذا لم تقم بالتسجيل، يرجى تجاهل هذه الرسالة</p>
            <p style="font-size: 12px; margin-top: 4px;">If you didn't sign up, please ignore this email</p>
          </div>
        </div>
      </body>
      </html>
    `;

    const textContent = `
مرحباً بك في صحيفة سبق!

لتفعيل حسابك، يرجى النقر على الرابط التالي:
${verificationLink}

هذا الرابط صالح لمدة 24 ساعة فقط.

إذا لم تقم بالتسجيل، يرجى تجاهل هذه الرسالة.

---
Welcome to Sabq News!

To activate your account, please click the following link:
${verificationLink}

This link is valid for 24 hours only.

If you didn't sign up, please ignore this email.
    `.trim();

    await sendTransactionalEmail({
      to: email,
      subject: 'تفعيل حسابك في صحيفة سبق - Activate Your Sabq Account',
      html: htmlContent,
      text: textContent,
    });
    console.log(`✅ Verification email sent`); // لا نسجل العنوان (PII) — F-18
    
    return { success: true };
  } catch (error) {
    console.error('❌ Failed to send verification email:', error);
    return { 
      success: false, 
      error: error instanceof Error ? error.message : 'Failed to send email' 
    };
  }
}

/**
 * Verify email token
 */
export async function verifyEmailToken(token: string): Promise<{ success: boolean; userId?: string; error?: string }> {
  try {
    // Tokens are stored hashed (F-13) — compare the digest of the URL token.
    const tokenHash = hashVerificationToken(token);

    // Find token in database
    const [verificationToken] = await db
      .select()
      .from(emailVerificationTokens)
      .where(eq(emailVerificationTokens.token, tokenHash))
      .limit(1);

    if (!verificationToken) {
      return { success: false, error: 'Invalid verification token' };
    }

    // Check if token is expired
    if (new Date() > verificationToken.expiresAt) {
      return { success: false, error: 'Verification token expired' };
    }

    // Mark token as used — conditional on still-unused so two concurrent
    // requests can't both consume it (atomic single-use, F-13). Zero rows
    // updated ⇒ it was already used.
    const consumed = await db
      .update(emailVerificationTokens)
      .set({ used: true })
      .where(and(eq(emailVerificationTokens.token, tokenHash), eq(emailVerificationTokens.used, false)))
      .returning({ id: emailVerificationTokens.id });

    if (consumed.length === 0) {
      return { success: false, error: 'Verification token already used' };
    }

    // Update user email verification status AND flip pending → active.
    //
    // Prior to 2026-05-20 this only flipped `emailVerified`, leaving
    // `status` stuck at "pending". The web pre-auth flow worked fine
    // (it doesn't check `status`), but iOS Mobile API explicitly
    // gates login on `status === 'pending'` and produced the
    // "الحساب غير مفعل" error for users who HAD verified via the web.
    // Six accounts were stuck in this state when the bug was found —
    // see the matching backfill in scripts/backfill-verified-pending.ts.
    //
    // Only promote `pending → active`; never touch banned/suspended/
    // deleted statuses (so verification-after-suspension can't be
    // used as a status-reset trick).
    await db
      .update(users)
      .set({ emailVerified: true, status: "active" })
      .where(
        and(
          eq(users.id, verificationToken.userId),
          eq(users.status, "pending"),
        ),
      );

    // If the row wasn't pending (already active, or in a non-promotable
    // state), still mark the email as verified — admins may pre-activate
    // accounts and we don't want this to silently no-op.
    await db
      .update(users)
      .set({ emailVerified: true })
      .where(eq(users.id, verificationToken.userId));

    console.log(`✅ Email verified for user ${verificationToken.userId}`);

    // One-time +20 loyalty bonus for verifying email. Fire-and-forget —
    // we don't want a loyalty service hiccup to fail the verify response.
    // Self-deduplicates via PROFILE_COMPLETE/EMAIL_VERIFIED's cap-of-1.
    import("./loyalty")
      .then((m) => m.awardEmailVerificationBonus(verificationToken.userId))
      .catch((err) => console.warn("[verifyEmailToken] bonus skipped:", err?.message));

    return { success: true, userId: verificationToken.userId };
  } catch (error) {
    console.error('❌ Failed to verify email token:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to verify email'
    };
  }
}

/**
 * Resend verification email
 */
export async function resendVerificationEmail(userId: string): Promise<{ success: boolean; error?: string }> {
  try {
    // Get user
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!user) {
      return { success: false, error: 'User not found' };
    }

    if (user.emailVerified) {
      return { success: false, error: 'Email already verified' };
    }

    if (!user.email) {
      // حسابات الجوال بلا بريد — لا شيء نتحقق منه.
      return { success: false, error: 'No email on account' };
    }

    // Send new verification email
    return await sendVerificationEmail(userId, user.email);
  } catch (error) {
    console.error('❌ Failed to resend verification email:', error);
    return { 
      success: false, 
      error: error instanceof Error ? error.message : 'Failed to resend email' 
    };
  }
}

/**
 * Send password reset email
 */
export async function sendPasswordResetEmail(email: string, resetToken: string): Promise<{ success: boolean; error?: string }> {
  try {
    // Create reset link
    const resetLink = `${FRONTEND_URL}/reset-password?token=${resetToken}`;

    // Email content
    const htmlContent = `
      <!DOCTYPE html>
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <style>
          body { font-family: 'Tajawal', Arial, sans-serif; background-color: #f5f5f5; margin: 0; padding: 0; direction: rtl; }
          .container { max-width: 600px; margin: 40px auto; background: white; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px rgba(0,0,0,0.1); }
          .header { background: linear-gradient(135deg, #dc2626 0%, #b91c1c 100%); padding: 40px 20px; text-align: center; }
          .header h1 { color: white; font-size: 28px; margin: 0; font-weight: bold; }
          .content { padding: 40px 30px; text-align: right; }
          .content h2 { color: #333; font-size: 22px; margin-bottom: 16px; }
          .content p { color: #666; font-size: 16px; line-height: 1.8; margin-bottom: 16px; }
          .button { display: inline-block; background: #dc2626; color: white !important; text-decoration: none; padding: 16px 40px; border-radius: 8px; font-size: 18px; font-weight: bold; margin: 20px 0; transition: background 0.3s; }
          .button:hover { background: #b91c1c; }
          .footer { background: #f9f9f9; padding: 24px 30px; text-align: center; color: #999; font-size: 14px; border-top: 1px solid #eee; }
          .warning { background: #fef3c7; border: 1px solid #f59e0b; border-radius: 8px; padding: 16px; margin: 20px 0; color: #92400e; }
          .en-section { direction: ltr; text-align: left; margin-top: 24px; padding-top: 24px; border-top: 2px solid #eee; }
          .en-section h2 { font-size: 20px; color: #333; margin-bottom: 12px; }
          .en-section p { color: #666; font-size: 15px; line-height: 1.6; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1>🔐 إعادة تعيين كلمة المرور</h1>
          </div>
          
          <div class="content">
            <h2>طلب إعادة تعيين كلمة المرور</h2>
            <p>تلقينا طلباً لإعادة تعيين كلمة المرور لحسابك في صحيفة سبق الإلكترونية.</p>
            
            <p style="text-align: center;">
              <a href="${resetLink}" class="button" data-testid="reset-password-button">
                🔑 إعادة تعيين كلمة المرور
              </a>
            </p>
            
            <p style="color: #999; font-size: 14px;">
              أو انسخ الرابط التالي والصقه في المتصفح:<br>
              <span style="color: #dc2626; word-break: break-all;">${resetLink}</span>
            </p>
            
            <div class="warning">
              ⚠️ هذا الرابط صالح لمدة ساعة واحدة فقط. إذا لم تطلب إعادة تعيين كلمة المرور، يرجى تجاهل هذه الرسالة.
            </div>

            <div class="en-section">
              <h2>Password Reset Request</h2>
              <p>We received a request to reset the password for your Sabq News account.</p>
              <p style="color: #999; font-size: 13px;">
                Or copy and paste this link into your browser:<br>
                <span style="color: #dc2626; word-break: break-all;">${resetLink}</span>
              </p>
              <p style="font-size: 13px; color: #92400e; background: #fef3c7; padding: 12px; border-radius: 6px; margin-top: 16px;">
                ⚠️ This link is valid for 1 hour only. If you didn't request a password reset, please ignore this email.
              </p>
            </div>
          </div>
          
          <div class="footer">
            <p>© ${new Date().getFullYear()} صحيفة سبق الإلكترونية - Sabq News</p>
            <p style="font-size: 12px; margin-top: 8px;">لأسباب أمنية، لا نشارك كلمات المرور عبر البريد الإلكتروني</p>
            <p style="font-size: 12px; margin-top: 4px;">For security reasons, we never share passwords via email</p>
          </div>
        </div>
      </body>
      </html>
    `;

    const textContent = `
إعادة تعيين كلمة المرور - صحيفة سبق

تلقينا طلباً لإعادة تعيين كلمة المرور لحسابك.

لإعادة تعيين كلمة المرور، انقر على الرابط التالي:
${resetLink}

⚠️ هذا الرابط صالح لمدة ساعة واحدة فقط.

إذا لم تطلب إعادة تعيين كلمة المرور، يرجى تجاهل هذه الرسالة.

---
Password Reset - Sabq News

We received a request to reset your password.

To reset your password, click the following link:
${resetLink}

⚠️ This link is valid for 1 hour only.

If you didn't request a password reset, please ignore this email.
    `.trim();

    await sendTransactionalEmail({
      to: email,
      subject: 'إعادة تعيين كلمة المرور - Password Reset | سبق',
      html: htmlContent,
      text: textContent,
    });
    console.log(`✅ Password reset email sent`); // لا نسجل العنوان (PII) — F-18
    
    return { success: true };
  } catch (error) {
    console.error('❌ Failed to send password reset email:', error);
    return { 
      success: false, 
      error: error instanceof Error ? error.message : 'Failed to send email' 
    };
  }
}

/**
 * Send welcome email when user subscribes to newsletter
 */
export async function sendNewsletterWelcomeEmail(options: {
  to: string;
  firstName?: string;
  language?: 'ar' | 'en' | 'ur';
  interests?: string[];
}): Promise<{ success: boolean; error?: string }> {
  try {
    const { to, firstName, language = 'ar', interests = [] } = options;
    const greeting = firstName ? `مرحباً ${firstName}` : 'مرحباً بك';
    const interestsList = interests.length > 0 ? interests.join('، ') : 'جميع الأخبار';

    const htmlContent = `
      <!DOCTYPE html>
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <style>
          body { font-family: 'Tajawal', Arial, sans-serif; background-color: #f5f5f5; margin: 0; padding: 0; direction: rtl; }
          .container { max-width: 600px; margin: 40px auto; background: white; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px rgba(0,0,0,0.1); }
          .header { background: linear-gradient(135deg, #10b981, #059669); padding: 40px 20px; text-align: center; }
          .header h1 { color: white; font-size: 28px; margin: 0; font-weight: bold; }
          .content { padding: 40px 30px; text-align: right; }
          .content h2 { color: #1f2937; font-size: 22px; margin-bottom: 16px; }
          .content p { color: #4b5563; font-size: 16px; line-height: 1.8; margin-bottom: 16px; }
          .highlight-box { background: #f0fdf4; border: 1px solid #86efac; border-radius: 8px; padding: 20px; margin: 20px 0; }
          .highlight-box h3 { color: #166534; margin: 0 0 12px 0; font-size: 16px; }
          .highlight-box p { color: #15803d; margin: 0; font-size: 14px; }
          .schedule-item { display: flex; align-items: center; margin-bottom: 12px; padding: 12px; background: #f9fafb; border-radius: 8px; }
          .schedule-icon { font-size: 24px; margin-left: 12px; }
          .schedule-text { flex: 1; }
          .schedule-text strong { color: #1f2937; display: block; }
          .schedule-text span { color: #6b7280; font-size: 14px; }
          .footer { background: #f9f9f9; padding: 24px 30px; text-align: center; color: #999; font-size: 14px; border-top: 1px solid #eee; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <p style="font-size: 48px; margin-bottom: 8px;">✅</p>
            <h1>تم الاشتراك بنجاح!</h1>
          </div>
          
          <div class="content">
            <h2>${greeting} في النشرة الذكية!</h2>
            <p>شكراً لاشتراكك في النشرة الإخبارية الذكية من صحيفة سبق. ستصلك أهم الأخبار والتحليلات مباشرة إلى بريدك الإلكتروني.</p>
            
            <div class="highlight-box">
              <h3>📌 اهتماماتك المختارة:</h3>
              <p>${interestsList}</p>
            </div>
            
            <h3 style="color: #1f2937; margin-bottom: 16px;">📅 مواعيد النشرات:</h3>
            
            <div class="schedule-item">
              <span class="schedule-icon">☀️</span>
              <div class="schedule-text">
                <strong>النشرة الصباحية</strong>
                <span>كل يوم الساعة 6:00 صباحاً</span>
              </div>
            </div>
            
            <div class="schedule-item">
              <span class="schedule-icon">🌙</span>
              <div class="schedule-text">
                <strong>النشرة المسائية</strong>
                <span>كل يوم الساعة 8:00 مساءً</span>
              </div>
            </div>
            
            <div class="schedule-item">
              <span class="schedule-icon">📊</span>
              <div class="schedule-text">
                <strong>النشرة الأسبوعية</strong>
                <span>كل أحد الساعة 10:00 صباحاً</span>
              </div>
            </div>
            
            <p style="text-align: center; margin-top: 30px;">
              <a href="${FRONTEND_URL}" style="background: #10b981; color: white !important; text-decoration: none; padding: 14px 32px; border-radius: 8px; font-size: 16px; display: inline-block;">
                تصفح آخر الأخبار
              </a>
            </p>
          </div>
          
          <div class="footer">
            <p>© ${new Date().getFullYear()} صحيفة سبق الإلكترونية</p>
            <p style="margin-top: 8px; font-size: 12px; color: #9ca3af;">
              يمكنك إلغاء الاشتراك في أي وقت من خلال الرابط في أسفل كل نشرة
            </p>
          </div>
        </div>
      </body>
      </html>
    `;

    const textContent = `
${greeting} في النشرة الذكية!

شكراً لاشتراكك في النشرة الإخبارية الذكية من صحيفة سبق.

اهتماماتك المختارة: ${interestsList}

مواعيد النشرات:
- النشرة الصباحية: كل يوم الساعة 6:00 صباحاً
- النشرة المسائية: كل يوم الساعة 8:00 مساءً
- النشرة الأسبوعية: كل أحد الساعة 10:00 صباحاً

تصفح آخر الأخبار: ${FRONTEND_URL}

---
© ${new Date().getFullYear()} صحيفة سبق الإلكترونية
    `.trim();

    await sendTransactionalEmail({
      to,
      subject: '✅ تم اشتراكك في النشرة الذكية | سبق',
      html: htmlContent,
      text: textContent,
    });
    console.log('✅ Newsletter welcome email sent');
    
    return { success: true };
  } catch (error) {
    console.error('❌ Failed to send newsletter welcome email');
    return { 
      success: false, 
      error: error instanceof Error ? error.message : 'Failed to send email' 
    };
  }
}

/**
 * Send the explicit confirmation email required before a newsletter address
 * can become active. The raw token only appears in this link; the database
 * stores its SHA-256 digest.
 */
export async function sendNewsletterConfirmationEmail(options: {
  to: string;
  confirmationUrl: string;
  language?: 'ar';
}): Promise<{ success: boolean; error?: string }> {
  try {
    const htmlContent = `
      <!DOCTYPE html>
      <html dir="rtl" lang="ar">
      <head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
      <body style="font-family:Arial,sans-serif;direction:rtl;line-height:1.8">
        <h2>تأكيد اشتراكك في نشرات سبق</h2>
        <p>اضغط على الزر أدناه لتأكيد رغبتك في استلام النشرة اليومية أو الأسبوعية.</p>
        <p><a href="${options.confirmationUrl}" style="display:inline-block;background:#0066cc;color:#fff;padding:12px 22px;border-radius:8px;text-decoration:none">تأكيد الاشتراك</a></p>
        <p style="color:#666;font-size:13px">صلاحية الرابط 24 ساعة. إذا لم تطلب الاشتراك فتجاهل الرسالة.</p>
      </body>
      </html>
    `.trim();
    const textContent = `تأكيد اشتراكك في نشرات سبق\n\nلتأكيد الاشتراك افتح الرابط:\n${options.confirmationUrl}\n\nصلاحية الرابط 24 ساعة.`;
    await sendTransactionalEmail({
      to: options.to,
      subject: 'تأكيد اشتراكك في نشرات سبق',
      html: htmlContent,
      text: textContent,
    });
    return { success: true };
  } catch (error) {
    console.error('❌ Newsletter confirmation email delivery failed');
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to send email',
    };
  }
}

/**
 * Send newsletter email to a subscriber
 */
export async function sendNewsletterEmail(options: {
  to: string;
  newsletterTitle: string;
  newsletterDescription: string;
  audioUrl?: string;
  articleSummaries?: { 
    title: string; 
    excerpt: string; 
    url?: string;
    curiosityHook?: string;
    keyTakeaway?: string;
    engagementScore?: number;
  }[];
  newsletterType: 'morning_brief' | 'evening_digest' | 'weekly_roundup';
  unsubscribeToken?: string;
  personalizedIntro?: string;
  dailyQuestion?: {
    question: string;
    options?: string[];
    context?: string;
    engagementType?: 'poll' | 'opinion' | 'quiz' | 'discussion';
  };
  aiSubject?: string;
  aiPreheader?: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const { to, newsletterTitle, newsletterDescription, audioUrl, articleSummaries, newsletterType, unsubscribeToken, personalizedIntro, dailyQuestion, aiSubject, aiPreheader } = options;

    // Type-specific styling
    const typeStyles = {
      morning_brief: { gradient: '#f97316, #ea580c', icon: '☀️', label: 'النشرة الصباحية' },
      evening_digest: { gradient: '#8b5cf6, #7c3aed', icon: '🌙', label: 'النشرة المسائية' },
      weekly_roundup: { gradient: '#0ea5e9, #0284c7', icon: '📊', label: 'النشرة الأسبوعية' }
    };
    
    const style = typeStyles[newsletterType];
    const unsubscribeUrl = unsubscribeToken 
      ? `${FRONTEND_URL}/unsubscribe?token=${unsubscribeToken}`
      : `${FRONTEND_URL}/unsubscribe`;

    // Build article list HTML with enhanced content
    const articlesHtml = articleSummaries?.map((article, index) => `
      <div style="background: #f9fafb; border-radius: 8px; padding: 16px; margin-bottom: 12px;">
        <h3 style="margin: 0 0 8px 0; font-size: 16px; color: #1f2937;">${index + 1}. ${article.title}</h3>
        ${article.curiosityHook ? `<p style="margin: 0 0 8px 0; color: #0066cc; font-size: 14px; font-weight: 500;">${article.curiosityHook}</p>` : ''}
        <p style="margin: 0; color: #6b7280; font-size: 14px; line-height: 1.6;">${article.excerpt}</p>
        ${article.keyTakeaway ? `<p style="margin: 8px 0 0 0; color: #059669; font-size: 13px; font-style: italic;">💡 ${article.keyTakeaway}</p>` : ''}
        ${article.url ? `<a href="${article.url}" style="color: #0066cc; font-size: 13px; text-decoration: none; display: inline-block; margin-top: 8px;">اقرأ المزيد ←</a>` : ''}
      </div>
    `).join('') || '';

    // Build daily question HTML
    const dailyQuestionHtml = dailyQuestion ? `
      <div style="background: linear-gradient(135deg, #fef3c7, #fcd34d); border-radius: 12px; padding: 20px; margin: 24px 0; border-right: 4px solid #f59e0b;">
        <h3 style="margin: 0 0 12px 0; color: #92400e; font-size: 16px;">❓ سؤال اليوم</h3>
        <p style="margin: 0 0 12px 0; color: #78350f; font-size: 15px; font-weight: 500;">${dailyQuestion.question}</p>
        ${dailyQuestion.options ? `
          <div style="display: flex; flex-wrap: wrap; gap: 8px;">
            ${dailyQuestion.options.map(option => `
              <span style="background: white; color: #92400e; padding: 6px 12px; border-radius: 20px; font-size: 13px; display: inline-block;">${option}</span>
            `).join('')}
          </div>
        ` : ''}
        <p style="margin: 12px 0 0 0; color: #92400e; font-size: 12px;">شاركنا رأيك على وسائل التواصل الاجتماعي!</p>
      </div>
    ` : '';

    const htmlContent = `
      <!DOCTYPE html>
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <style>
          body { font-family: 'Tajawal', Arial, sans-serif; background-color: #f5f5f5; margin: 0; padding: 0; direction: rtl; }
          .container { max-width: 600px; margin: 40px auto; background: white; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px rgba(0,0,0,0.1); }
          .header { background: linear-gradient(135deg, ${style.gradient}); padding: 40px 20px; text-align: center; }
          .header h1 { color: white; font-size: 24px; margin: 0 0 8px 0; font-weight: bold; }
          .header p { color: rgba(255,255,255,0.9); font-size: 14px; margin: 0; }
          .content { padding: 30px; text-align: right; }
          .audio-section { background: linear-gradient(135deg, #1e293b, #334155); border-radius: 12px; padding: 24px; margin-bottom: 24px; text-align: center; }
          .audio-section h3 { color: white; margin: 0 0 12px 0; font-size: 18px; }
          .audio-button { display: inline-block; background: white; color: #1e293b !important; text-decoration: none; padding: 14px 32px; border-radius: 50px; font-size: 16px; font-weight: bold; }
          .articles-section h2 { font-size: 18px; color: #1f2937; margin-bottom: 16px; border-bottom: 2px solid #e5e7eb; padding-bottom: 8px; }
          .footer { background: #f9f9f9; padding: 20px 30px; text-align: center; color: #999; font-size: 12px; border-top: 1px solid #eee; }
          .footer a { color: #6b7280; text-decoration: underline; }
        </style>
      </head>
      <body>
        ${aiPreheader ? `<div style="display:none;font-size:1px;color:#f5f5f5;line-height:1px;max-height:0px;max-width:0px;opacity:0;overflow:hidden;">${aiPreheader}</div>` : ''}
        <div class="container">
          <div class="header">
            <p style="font-size: 28px; margin-bottom: 8px;">${style.icon}</p>
            <h1>${newsletterTitle}</h1>
            <p>${newsletterDescription}</p>
          </div>
          
          <div class="content">
            ${personalizedIntro ? `
              <div style="background: linear-gradient(135deg, #f0fdf4, #dcfce7); border-radius: 12px; padding: 20px; margin-bottom: 24px; border-right: 4px solid #22c55e;">
                <p style="margin: 0; color: #166534; font-size: 16px; line-height: 1.8;">${personalizedIntro}</p>
              </div>
            ` : ''}
            
            ${audioUrl ? `
              <div class="audio-section">
                <h3>🎧 استمع للنشرة الصوتية</h3>
                <p style="color: rgba(255,255,255,0.7); font-size: 13px; margin-bottom: 16px;">استمع أثناء تنقلك أو عملك</p>
                <a href="${audioUrl}" class="audio-button">▶ تشغيل النشرة</a>
              </div>
            ` : ''}
            
            ${articlesHtml ? `
              <div class="articles-section">
                <h2>📰 أبرز الأخبار</h2>
                ${articlesHtml}
              </div>
            ` : ''}
            
            ${dailyQuestionHtml}
            
            <p style="text-align: center; margin-top: 24px;">
              <a href="${FRONTEND_URL}" style="background: #0066cc; color: white !important; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-size: 14px; display: inline-block;">
                زيارة سبق للمزيد
              </a>
            </p>
          </div>
          
          <div class="footer">
            <p>© ${new Date().getFullYear()} صحيفة سبق الإلكترونية</p>
            <p style="margin-top: 8px;">
              <a href="${unsubscribeUrl}">إلغاء الاشتراك</a> | 
              <a href="${FRONTEND_URL}/newsletter/preferences">تعديل التفضيلات</a>
            </p>
          </div>
        </div>
      </body>
      </html>
    `;

    const textContent = `
${style.label} - ${newsletterTitle}

${newsletterDescription}

${personalizedIntro ? `${personalizedIntro}\n\n` : ''}${audioUrl ? `🎧 استمع للنشرة: ${audioUrl}\n` : ''}
${articleSummaries?.map((a, i) => `${i + 1}. ${a.title}${a.curiosityHook ? `\n${a.curiosityHook}` : ''}\n${a.excerpt}${a.keyTakeaway ? `\n💡 ${a.keyTakeaway}` : ''}${a.url ? `\n${a.url}` : ''}`).join('\n\n') || ''}

${dailyQuestion ? `❓ سؤال اليوم: ${dailyQuestion.question}${dailyQuestion.options ? `\n${dailyQuestion.options.join(' | ')}` : ''}` : ''}

---
زيارة سبق: ${FRONTEND_URL}
إلغاء الاشتراك: ${unsubscribeUrl}
    `.trim();

    // Use AI-generated subject if provided, otherwise fall back to default
    const emailSubject = aiSubject || `${style.icon} ${newsletterTitle}`;

    await sendTransactionalEmail({
      to,
      subject: emailSubject,
      html: htmlContent,
      text: textContent,
    });
    // لا نسجل البريد (PII) ولا سطرًا لكل مستلم؛ الـ worker يسجل ملخص كل دفعة.
    
    return { success: true };
  } catch (error) {
    // Provider messages may echo the recipient address; keep operational logs PII-free.
    console.error("❌ Newsletter email delivery failed");
    return { 
      success: false, 
      error: error instanceof Error ? error.message : 'Failed to send email' 
    };
  }
}

/**
 * Send unsubscribe confirmation email
 */
export async function sendNewsletterUnsubscribeEmail(options: {
  to: string;
  firstName?: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const { to, firstName } = options;
    const greeting = firstName ? `${firstName} العزيز` : 'عزيزي المشترك';

    const htmlContent = `
      <!DOCTYPE html>
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <style>
          body { font-family: 'Tajawal', Arial, sans-serif; background-color: #f5f5f5; margin: 0; padding: 0; direction: rtl; }
          .container { max-width: 600px; margin: 40px auto; background: white; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px rgba(0,0,0,0.1); }
          .header { background: linear-gradient(135deg, #6b7280, #4b5563); padding: 40px 20px; text-align: center; }
          .header h1 { color: white; font-size: 24px; margin: 0; font-weight: bold; }
          .content { padding: 40px 30px; text-align: right; }
          .content h2 { color: #1f2937; font-size: 20px; margin-bottom: 16px; }
          .content p { color: #4b5563; font-size: 16px; line-height: 1.8; margin-bottom: 16px; }
          .info-box { background: #fef3c7; border: 1px solid #fcd34d; border-radius: 8px; padding: 16px; margin: 20px 0; }
          .info-box p { color: #92400e; margin: 0; font-size: 14px; }
          .resubscribe-button { display: inline-block; background: #10b981; color: white !important; text-decoration: none; padding: 14px 32px; border-radius: 8px; font-size: 16px; font-weight: bold; margin-top: 20px; }
          .footer { background: #f9f9f9; padding: 24px 30px; text-align: center; color: #999; font-size: 14px; border-top: 1px solid #eee; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <p style="font-size: 48px; margin-bottom: 8px;">👋</p>
            <h1>تم إلغاء اشتراكك</h1>
          </div>
          
          <div class="content">
            <h2>${greeting}،</h2>
            <p>نؤكد لك أنه تم إلغاء اشتراكك من النشرة الإخبارية الذكية لصحيفة سبق بنجاح.</p>
            <p>لن تتلقى أي رسائل إخبارية منا بعد الآن.</p>
            
            <div class="info-box">
              <p>💡 نأسف لرؤيتك تذهب! إذا ألغيت الاشتراك بالخطأ أو غيرت رأيك، يمكنك إعادة الاشتراك في أي وقت.</p>
            </div>
            
            <p style="text-align: center;">
              <a href="${FRONTEND_URL}/newsletter" class="resubscribe-button">
                إعادة الاشتراك
              </a>
            </p>
            
            <p style="color: #9ca3af; font-size: 14px; margin-top: 30px;">
              إذا كان لديك أي ملاحظات حول سبب إلغاء اشتراكك، نرحب بتواصلك معنا لتحسين خدماتنا.
            </p>
          </div>
          
          <div class="footer">
            <p>© ${new Date().getFullYear()} صحيفة سبق الإلكترونية</p>
            <p style="margin-top: 8px;">
              <a href="${FRONTEND_URL}" style="color: #6b7280;">زيارة الموقع</a>
            </p>
          </div>
        </div>
      </body>
      </html>
    `;

    const textContent = `
${greeting}،

نؤكد لك أنه تم إلغاء اشتراكك من النشرة الإخبارية الذكية لصحيفة سبق بنجاح.

لن تتلقى أي رسائل إخبارية منا بعد الآن.

إذا ألغيت الاشتراك بالخطأ أو غيرت رأيك، يمكنك إعادة الاشتراك من هنا:
${FRONTEND_URL}/newsletter

---
© ${new Date().getFullYear()} صحيفة سبق الإلكترونية
    `.trim();

    await sendTransactionalEmail({
      to,
      subject: '👋 تم إلغاء اشتراكك | سبق',
      html: htmlContent,
      text: textContent,
    });
    console.log('✅ Unsubscribe confirmation email sent');
    
    return { success: true };
  } catch (error) {
    console.error(`❌ Failed to send unsubscribe email to ${options.to}:`, error);
    return { 
      success: false, 
      error: error instanceof Error ? error.message : 'Failed to send email' 
    };
  }
}
