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

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    if (!SUPABASE_SERVICE_KEY || !WHATSAPP_TOKEN || !WHATSAPP_PHONE_ID) {
      return res.status(503).json({
        error: 'WhatsApp OTP is not configured on the server yet.',
      });
    }

    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const phone = String(body.phone || '').replace(/\D/g, '').slice(-10);
    if (!/^[6-9]\d{9}$/.test(phone)) {
      return res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number.' });
    }

    const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // 30-second cooldown per number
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
  } catch (err) {
    console.error('whatsapp-otp-send error', err?.message || err);
    return res.status(500).json({ error: 'Failed to send WhatsApp verification code.' });
  }
}
