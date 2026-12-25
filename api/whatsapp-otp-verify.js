import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL =
  process.env.SUPABASE_URL ||
  process.env.PUBLIC_SUPABASE_URL ||
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  'https://aicgtlizgpcacdidoeut.supabase.co';
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

function hashCode(phone, code) {
  return crypto.createHash('sha256').update(`${phone}:${code}`).digest('hex');
}

function base64url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function createFirebaseCustomToken(uid, claims, serviceAccount) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64url(
    JSON.stringify({
      iss: serviceAccount.client_email,
      sub: serviceAccount.client_email,
      aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit',
      iat: now,
      exp: now + 3600,
      uid,
      claims,
    }),
  );
  const data = `${header}.${payload}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(data);
  signer.end();
  const privateKey = String(serviceAccount.private_key || '').replace(/\\n/g, '\n');
  const signature = signer
    .sign(privateKey, 'base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  return `${data}.${signature}`;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const rawSa = process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '';
    if (!SUPABASE_SERVICE_KEY || !rawSa) {
      return res.status(503).json({
        error: 'FIREBASE_SERVICE_ACCOUNT_JSON is not configured on Vercel yet.',
      });
    }

    let serviceAccount;
    try {
      serviceAccount = JSON.parse(rawSa);
    } catch {
      return res.status(500).json({ error: 'Invalid FIREBASE_SERVICE_ACCOUNT_JSON configuration.' });
    }

    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const phone = String(body.phone || '').replace(/\D/g, '').slice(-10);
    const code = String(body.code || '').replace(/\D/g, '');
    if (!/^[6-9]\d{9}$/.test(phone) || !/^\d{6}$/.test(code)) {
      return res.status(400).json({ error: 'Enter a valid 10-digit mobile number and 6-digit code.' });
    }

    const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: row, error: readErr } = await admin
      .from('whatsapp_otps')
      .select('code_hash, attempts, expires_at')
      .eq('phone', phone)
      .maybeSingle();

    if (readErr || !row) {
      return res.status(400).json({ error: 'No active code found. Please request a new WhatsApp code.' });
    }
    if (Date.parse(row.expires_at) < Date.now()) {
      await admin.from('whatsapp_otps').delete().eq('phone', phone);
      return res.status(400).json({ error: 'Code expired. Please request a new WhatsApp code.' });
    }
    if ((row.attempts || 0) >= 5) {
      await admin.from('whatsapp_otps').delete().eq('phone', phone);
      return res.status(429).json({ error: 'Too many invalid attempts. Request a new code.' });
    }

    const expected = Buffer.from(row.code_hash, 'hex');
    const actual = Buffer.from(hashCode(phone, code), 'hex');
    const match =
      expected.length === actual.length && crypto.timingSafeEqual(expected, actual);

    if (!match) {
      await admin
        .from('whatsapp_otps')
        .update({ attempts: (row.attempts || 0) + 1 })
        .eq('phone', phone);
      return res.status(400).json({ error: 'Invalid verification code.' });
    }

    // Consume OTP immediately so it cannot be reused
    await admin.from('whatsapp_otps').delete().eq('phone', phone);

    const e164 = `+91${phone}`;
    const uid = `wa_${phone}`;
    const customToken = createFirebaseCustomToken(
      uid,
      { phone_number: e164, auth_provider: 'whatsapp' },
      serviceAccount,
    );

    return res.status(200).json({
      ok: true,
      custom_token: customToken,
      uid,
      phone_number: e164,
    });
  } catch (err) {
    console.error('whatsapp-otp-verify error', err?.message || err);
    return res.status(500).json({ error: 'Could not verify WhatsApp code.' });
  }
}
