// Vercel Serverless Endpoint: 6-digit Email OTP Login -> Firebase Custom Token
// Supports Resend (RESEND_API_KEY) or Brevo (BREVO_API_KEY).
// Uses pure Node crypto + REST APIs (no firebase-admin dependency).

import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL =
  process.env.SUPABASE_URL ||
  process.env.PUBLIC_SUPABASE_URL ||
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  'https://aicgtlizgpcacdidoeut.supabase.co';

const OTP_TTL_MS = 10 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_VERIFY_ATTEMPTS = 5;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const ipBuckets = new Map();

function allowIp(ip, limit = 12, windowMs = 5 * 60 * 1000) {
  const now = Date.now();
  const entry = ipBuckets.get(ip);
  if (!entry || now - entry.start > windowMs) {
    ipBuckets.set(ip, { start: now, count: 1 });
    return true;
  }
  if (entry.count >= limit) return false;
  entry.count += 1;
  return true;
}

function b64url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function signJwtRs256(payload, privateKeyPem) {
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const body = b64url(JSON.stringify(payload));
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${header}.${body}`);
  signer.end();
  const sig = signer
    .sign(privateKeyPem)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  return `${header}.${body}.${sig}`;
}

function hashOtp(email, code, salt, secret) {
  return crypto
    .createHmac('sha256', secret)
    .update(`${email}:${salt}:${code}`)
    .digest('hex');
}

function safeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}

function parseServiceAccount() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw) throw new Error('Firebase service account is not configured.');
  const parsed = JSON.parse(raw);
  if (!parsed.client_email || !parsed.private_key || !parsed.project_id) {
    throw new Error('Firebase service account JSON is incomplete.');
  }
  parsed.private_key = String(parsed.private_key).replace(/\\n/g, '\n');
  return parsed;
}

function parseSender(rawFrom) {
  const trimmed = String(rawFrom || 'MANNEEDS <no-reply@manneeds.in>').trim();
  const m = trimmed.match(/^(.*?)<([^>]+)>$/);
  if (m) {
    return { name: m[1].trim().replace(/^"|"$/g, '') || 'MANNEEDS', email: m[2].trim() };
  }
  return { name: 'MANNEEDS', email: trimmed };
}

async function sendOtpEmail(email, code) {
  const from = process.env.EMAIL_FROM || 'MANNEEDS <no-reply@manneeds.in>';
  const subject = `${code} is your MANNEEDS sign-in code`;
  const text = [
    `Your MANNEEDS verification code is: ${code}`,
    '',
    'This code expires in 10 minutes. If you did not request this email, you can safely ignore it.',
    '',
    '— MANNEEDS Pure Indian Daily Essentials'
  ].join('\n');
  const html = `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:460px;margin:0 auto;padding:24px;border:1px solid #e5e7eb;border-radius:16px;background:#ffffff;color:#111827;">
      <p style="font-size:18px;font-weight:900;letter-spacing:-0.02em;margin:0 0 12px;">MAN<span style="color:#d96b27;">NEEDS.</span></p>
      <p style="font-size:14px;color:#374151;margin:0 0 16px;">Use this 6-digit code to sign in to your MANNEEDS account:</p>
      <div style="font-size:32px;font-weight:800;letter-spacing:8px;text-align:center;padding:16px 12px;background:#f3f9f3;border:1px solid #c6e8c7;border-radius:12px;color:#1e4620;margin:0 0 16px;">${code}</div>
      <p style="font-size:12.5px;color:#6b7280;margin:0;line-height:1.5;">Expires in 10 minutes. Never share this code with anyone. If you did not request it, you can ignore this email.</p>
    </div>
  `.trim();

  if (process.env.RESEND_API_KEY) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ from, to: [email], subject, text, html })
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Email delivery failed (${res.status}). ${errText.slice(0, 120)}`);
    }
    return;
  }

  if (process.env.BREVO_API_KEY) {
    const sender = parseSender(from);
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': process.env.BREVO_API_KEY,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        sender,
        to: [{ email }],
        subject,
        textContent: text,
        htmlContent: html
      })
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Email delivery failed (${res.status}). ${errText.slice(0, 120)}`);
    }
    return;
  }

  const err = new Error('Email OTP service is not configured yet. Please sign in with Google.');
  err.statusCode = 503;
  throw err;
}

async function getGoogleAccessToken(sa) {
  const now = Math.floor(Date.now() / 1000);
  const assertion = signJwtRs256(
    {
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/identitytoolkit',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600
    },
    sa.private_key
  );
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion
    })
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.access_token) {
    throw new Error('Could not authorize with Firebase Identity Toolkit.');
  }
  return data.access_token;
}

async function findOrCreateFirebaseUser(sa, email) {
  const accessToken = await getGoogleAccessToken(sa);
  const base = `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(sa.project_id)}`;
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json'
  };

  // Reuse existing account if user previously signed in with Google using the same email
  const lookupRes = await fetch(`${base}/accounts:lookup`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ email: [email] })
  });
  const lookup = await lookupRes.json().catch(() => null);
  const existing = Array.isArray(lookup?.users) ? lookup.users[0] : null;
  if (existing?.localId) {
    if (!existing.emailVerified) {
      await fetch(`${base}/accounts:update`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ localId: existing.localId, emailVerified: true })
      }).catch(() => {});
    }
    return existing.localId;
  }

  // Otherwise create a verified email account in Firebase Auth
  const createRes = await fetch(`${base}/accounts`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      email,
      emailVerified: true,
      password: crypto.randomBytes(24).toString('base64url')
    })
  });
  const created = await createRes.json().catch(() => null);
  if (!createRes.ok || !created?.localId) {
    throw new Error('Could not create user account for this email.');
  }
  return created.localId;
}

function createFirebaseCustomToken(sa, uid, email) {
  const now = Math.floor(Date.now() / 1000);
  return signJwtRs256(
    {
      iss: sa.client_email,
      sub: sa.client_email,
      aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit',
      iat: now,
      exp: now + 3600,
      uid,
      claims: { email, email_verified: true }
    },
    sa.private_key
  );
}

export default async function handler(req, res) {
  const origin = req.headers.origin || '';
  if (/^https:\/\/(www\.)?manneeds\.in$|^https:\/\/manneeds\.vercel\.app$|^http:\/\/localhost(:\d+)?$/.test(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket?.remoteAddress || 'unknown';
  if (!allowIp(ip)) {
    return res.status(429).json({ error: 'Too many requests. Please wait a few minutes and try again.' });
  }

  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
  if (!serviceKey) {
    return res.status(503).json({ error: 'Server configuration is incomplete.' });
  }
  const otpSecret = process.env.OTP_SECRET || serviceKey;

  let body = {};
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  } catch {
    return res.status(400).json({ error: 'Invalid JSON request body.' });
  }
  const action = String(body.action || '').trim().toLowerCase();
  const email = String(body.email || '').trim().toLowerCase();

  if (!EMAIL_RE.test(email) || email.length > 254) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }

  const db = createClient(SUPABASE_URL, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });

  try {
    if (action === 'send') {
      if (!process.env.RESEND_API_KEY && !process.env.BREVO_API_KEY) {
        return res.status(503).json({
          error: 'Email OTP is not configured yet. Please sign in with Google for now.'
        });
      }

      const { data: existing } = await db
        .from('email_otps')
        .select('last_sent_at')
        .eq('email', email)
        .maybeSingle();

      if (existing?.last_sent_at) {
        const elapsed = Date.now() - new Date(existing.last_sent_at).getTime();
        if (elapsed < RESEND_COOLDOWN_MS) {
          const wait = Math.ceil((RESEND_COOLDOWN_MS - elapsed) / 1000);
          return res.status(429).json({ error: `Please wait ${wait}s before requesting another code.` });
        }
      }

      const code = String(crypto.randomInt(100000, 1000000));
      const salt = crypto.randomBytes(16).toString('hex');
      const codeHash = hashOtp(email, code, salt, otpSecret);
      const nowIso = new Date().toISOString();
      const expiresIso = new Date(Date.now() + OTP_TTL_MS).toISOString();

      const { error: upsertErr } = await db.from('email_otps').upsert({
        email,
        code_hash: codeHash,
        salt,
        expires_at: expiresIso,
        attempts: 0,
        last_sent_at: nowIso
      });
      if (upsertErr) throw new Error('Could not save verification code.');

      await sendOtpEmail(email, code);
      return res.status(200).json({ ok: true, email, expires_in: 600 });
    }

    if (action === 'verify') {
      const code = String(body.code || '').replace(/\D/g, '');
      if (code.length !== 6) {
        return res.status(400).json({ error: 'Enter the 6-digit code sent to your email.' });
      }

      const { data: row } = await db
        .from('email_otps')
        .select('code_hash,salt,expires_at,attempts')
        .eq('email', email)
        .maybeSingle();

      if (!row) {
        return res.status(400).json({ error: 'No active code found for this email. Request a new code.' });
      }
      if (new Date(row.expires_at).getTime() < Date.now()) {
        await db.from('email_otps').delete().eq('email', email);
        return res.status(400).json({ error: 'This code has expired. Please request a new code.' });
      }
      if (Number(row.attempts || 0) >= MAX_VERIFY_ATTEMPTS) {
        await db.from('email_otps').delete().eq('email', email);
        return res.status(429).json({ error: 'Too many invalid attempts. Please request a new code.' });
      }

      const expected = hashOtp(email, code, row.salt, otpSecret);
      if (!safeEqualHex(expected, row.code_hash)) {
        const nextAttempts = Number(row.attempts || 0) + 1;
        if (nextAttempts >= MAX_VERIFY_ATTEMPTS) {
          await db.from('email_otps').delete().eq('email', email);
          return res.status(429).json({ error: 'Too many invalid attempts. Please request a new code.' });
        }
        await db.from('email_otps').update({ attempts: nextAttempts }).eq('email', email);
        return res.status(400).json({ error: 'Incorrect code. Please check your email and try again.' });
      }

      // Single-use: consume OTP before issuing token
      await db.from('email_otps').delete().eq('email', email);

      const sa = parseServiceAccount();
      const uid = await findOrCreateFirebaseUser(sa, email);
      const customToken = createFirebaseCustomToken(sa, uid, email);
      return res.status(200).json({ ok: true, custom_token: customToken, uid, email });
    }

    return res.status(400).json({ error: 'Invalid action. Expected "send" or "verify".' });
  } catch (err) {
    const status = err?.statusCode || 500;
    return res.status(status).json({ error: err?.message || 'Unable to process email verification.' });
  }
}
