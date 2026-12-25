import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL =
  process.env.SUPABASE_URL ||
  process.env.PUBLIC_SUPABASE_URL ||
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  'https://aicgtlizgpcacdidoeut.supabase.co';
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN || '';
const WHATSAPP_PHONE_ID = process.env.WHATSAPP_PHONE_ID || '';
const WHATSAPP_OTP_TEMPLATE = process.env.WHATSAPP_OTP_TEMPLATE || 'manneeds_otp';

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
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const action = String(body.action || 'send').toLowerCase();
    const phone = String(body.phone || '').replace(/\D/g, '').slice(-10);

    if (!/^[6-9]\d{9}$/.test(phone)) {
      return res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number.' });
    }
    if (!SUPABASE_SERVICE_KEY) {
      return res.status(503).json({ error: 'Server database key is not configured.' });
    }

    const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    if (action === 'send') {
      if (!WHATSAPP_TOKEN || !WHATSAPP_PHONE_ID) {
        return res.status(503).json({ error: 'WhatsApp OTP is not configured on the server yet.' });
      }

      const { data: existing } = await admin
        .from('whatsapp_otps')
        .select('created_at')
        .eq('phone', phone)
        .maybeSingle();

      if (existing?.created_at && Date.now() - Date.parse(existing.created_at) < 30_000) {
        return res.status(429).json({ error: 'Please wait 30 seconds before requesting another code.' });
      }

      const code = String(crypto.randomInt(100000, 1000000));
      const expiresAt = new Date(Date.now() + 5 * 60_000).toISOString();

      const { error: upsertErr } = await admin.from('whatsapp_otps').upsert(
        {
          phone,
          code_hash: hashCode(phone, code),
          attempts: 0,
          expires_at: expiresAt,
          created_at: new Date().toISOString(),
        },
        { onConflict: 'phone' },
      );
      if (upsertErr) {
        console.error('whatsapp_otps upsert error', upsertErr.message);
        return res.status(500).json({ error: 'Could not generate verification code.' });
      }

      const waRes = await fetch(
        `https://graph.facebook.com/v21.0/${WHATSAPP_PHONE_ID}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${WHATSAPP_TOKEN}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: `91${phone}`,
            type: 'template',
            template: {
              name: WHATSAPP_OTP_TEMPLATE,
              language: { code: 'en_US' },
              components: [
                {
                  type: 'body',
                  parameters: [{ type: 'text', text: code }],
                },
                {
                  type: 'button',
                  sub_type: 'url',
                  index: '0',
                  parameters: [{ type: 'text', text: code }],
                },
              ],
            },
          }),
        },
      );

      if (!waRes.ok) {
        const errBody = await waRes.json().catch(() => ({}));
        console.error('WhatsApp OTP send failed', waRes.status, errBody?.error?.message || '');
        return res.status(502).json({
          error:
            errBody?.error?.message ||
            `Could not send WhatsApp code. Ensure Meta template "${WHATSAPP_OTP_TEMPLATE}" is approved.`,
        });
      }

      return res.status(200).json({ ok: true, phone: `+91${phone}` });
    }

    if (action === 'verify') {
      const rawSa = process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '';
      if (!rawSa) {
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

      const code = String(body.code || '').replace(/\D/g, '');
      if (!/^\d{6}$/.test(code)) {
        return res.status(400).json({ error: 'Enter a valid 6-digit code.' });
      }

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
    }

    return res.status(400).json({ error: 'Unknown action. Use "send" or "verify".' });
  } catch (err) {
    console.error('whatsapp-otp error', err?.message || err);
    return res.status(500).json({ error: 'WhatsApp verification failed.' });
  }
}
