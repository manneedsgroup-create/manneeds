// Vercel Serverless Endpoint: Auto-send MANNEEDS Invoice via WhatsApp / SMS
// Protected: requires a valid staff Bearer token verified via Supabase store_staff_role().
// Supports:
//   1) Meta WhatsApp Cloud API (WHATSAPP_TOKEN + WHATSAPP_PHONE_ID)
//   2) Twilio WhatsApp / SMS (TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN + TWILIO_FROM_WHATSAPP / TWILIO_FROM_SMS)
//   3) Fast2SMS India SMS (FAST2SMS_API_KEY)
//   4) Zero-config fallback: returns a pre-filled wa.me link so staff can send in 1 click.

import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.PUBLIC_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://aicgtlizgpcacdidoeut.supabase.co';
const SUPABASE_KEY = process.env.PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_Yu2qHXqF6kH2n2QpOdFqHg_ceIjFQje';

function normalizeIndianPhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  if (digits.startsWith('0') && digits.length === 11) return `91${digits.slice(1)}`;
  return digits;
}

function buildInvoiceMessage(inv, siteUrl) {
  const items = Array.isArray(inv.items) ? inv.items : [];
  const itemLines = items.map((i) => {
    const name = i.product_name || i.name || 'Product';
    const qty = i.quantity || 1;
    const pack = i.variant_weight || i.weight || '';
    const batch = i.batch_no ? ` [Batch: ${i.batch_no}]` : '';
    return `• ${name} ${pack} × ${qty}${batch}`;
  }).join('\n');

  const invUrl = `${siteUrl}/invoice?no=${encodeURIComponent(inv.invoice_no)}`;
  return [
    `Hello ${inv.customer_name || 'Customer'},`,
    `Thank you for ordering from MANNEEDS!`,
    ``,
    `Invoice: ${inv.invoice_no}`,
    `Total: ₹${Number(inv.total_amount || 0).toFixed(2)}`,
    itemLines ? `\nItems & Batch Numbers:\n${itemLines}` : '',
    ``,
    `View / Print PDF Invoice:`,
    invUrl
  ].filter((l) => l !== undefined).join('\n');
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    // Require authenticated MANNEEDS staff token before sending any WhatsApp / SMS message
    const authHeader = String(req.headers?.authorization || '');
    const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!bearerToken) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    const staffClient = createClient(SUPABASE_URL, SUPABASE_KEY, {
      global: { headers: { Authorization: `Bearer ${bearerToken}` } },
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const { data: staffRole, error: roleError } = await staffClient.rpc('store_staff_role');
    if (roleError || !staffRole) {
      return res.status(403).json({ error: 'Staff access required' });
    }

    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const invoice = body.invoice || {};
    const channel = body.channel === 'sms' ? 'sms' : (body.channel === 'auto' ? 'auto' : 'whatsapp');
    const tryWhatsApp = channel === 'whatsapp' || channel === 'auto';
    const trySms = channel === 'sms' || channel === 'auto';
    const phone = normalizeIndianPhone(body.phone || invoice.customer_phone);
    const siteUrl = (process.env.PUBLIC_SITE_URL || 'https://manneeds.vercel.app').replace(/\/+$/, '');

    if (!invoice.invoice_no) {
      return res.status(400).json({ error: 'Invoice object with invoice_no is required' });
    }

    const message = buildInvoiceMessage(invoice, siteUrl);
    const waLink = phone
      ? `https://wa.me/${phone}?text=${encodeURIComponent(message)}`
      : `https://wa.me/?text=${encodeURIComponent(message)}`;

    if (!phone) {
      return res.status(200).json({
        sent: false,
        provider: 'none',
        whatsappUrl: waLink,
        reason: 'Missing customer phone number'
      });
    }

    // 1) Meta WhatsApp Cloud API (silent backend send via approved Utility Template `manneeds_invoice` or text)
    if (tryWhatsApp && process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_ID) {
      const items = Array.isArray(invoice.items) ? invoice.items : [];
      const batchSummary = items.map((i) => i.batch_no).filter(Boolean).join(', ') || 'See invoice PDF';
      const invUrl = `${siteUrl}/invoice?no=${encodeURIComponent(invoice.invoice_no)}`;
      const templateName = process.env.WHATSAPP_TEMPLATE_NAME || 'manneeds_invoice';
      const templateLang = process.env.WHATSAPP_TEMPLATE_LANG || 'en';

      const waEndpoint = `https://graph.facebook.com/v20.0/${process.env.WHATSAPP_PHONE_ID}/messages`;
      const waHeaders = {
        Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`,
        'Content-Type': 'application/json'
      };

      // First try the approved Utility Template (works for ANY customer, even outside the 24h window)
      const tmplRes = await fetch(waEndpoint, {
        method: 'POST',
        headers: waHeaders,
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: phone,
          type: 'template',
          template: {
            name: templateName,
            language: { code: templateLang },
            components: [
              {
                type: 'body',
                parameters: [
                  { type: 'text', text: String(invoice.customer_name || 'Customer') },
                  { type: 'text', text: String(invoice.invoice_no) },
                  { type: 'text', text: Number(invoice.total_amount || 0).toFixed(2) },
                  { type: 'text', text: batchSummary },
                  { type: 'text', text: invUrl }
                ]
              }
            ]
          }
        })
      });
      if (tmplRes.ok) {
        return res.status(200).json({ sent: true, channel: 'whatsapp', provider: 'meta_whatsapp_template', whatsappUrl: waLink });
      }

      // Fallback to free-form text (works if customer messaged in the last 24h)
      const waRes = await fetch(waEndpoint, {
        method: 'POST',
        headers: waHeaders,
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: phone,
          type: 'text',
          text: { body: message, preview_url: true }
        })
      });
      if (waRes.ok) {
        return res.status(200).json({ sent: true, channel: 'whatsapp', provider: 'meta_whatsapp', whatsappUrl: waLink });
      }
      const errText = await waRes.text();
      if (channel !== 'auto') {
        console.error('WhatsApp API error', waRes.status, errText.slice(0, 200));
        return res.status(200).json({ sent: false, channel: 'whatsapp', provider: 'meta_whatsapp', whatsappUrl: waLink, reason: `WhatsApp delivery failed (HTTP ${waRes.status}).` });
      }
    }

    // 2) Twilio WhatsApp or SMS (silent backend send)
    if (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN) {
      const attempts = [];
      if (tryWhatsApp && process.env.TWILIO_FROM_WHATSAPP) attempts.push({ ch: 'whatsapp', from: process.env.TWILIO_FROM_WHATSAPP });
      if (trySms && process.env.TWILIO_FROM_SMS) attempts.push({ ch: 'sms', from: process.env.TWILIO_FROM_SMS });

      for (const att of attempts) {
        const toAddr = att.ch === 'whatsapp' ? `whatsapp:+${phone}` : `+${phone}`;
        const params = new URLSearchParams({ From: att.from, To: toAddr, Body: message });
        const auth = Buffer.from(`${process.env.TWILIO_ACCOUNT_SID}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64');
        const twRes = await fetch(
          `https://api.twilio.com/2010-04-01/Accounts/${process.env.TWILIO_ACCOUNT_SID}/Messages.json`,
          {
            method: 'POST',
            headers: {
              Authorization: `Basic ${auth}`,
              'Content-Type': 'application/x-www-form-urlencoded'
            },
            body: params.toString()
          }
        );
        if (twRes.ok) {
          return res.status(200).json({ sent: true, channel: att.ch, provider: `twilio_${att.ch}`, whatsappUrl: waLink });
        }
      }
    }

    // 3) Fast2SMS India SMS (silent backend send)
    if (trySms && process.env.FAST2SMS_API_KEY) {
      const num10 = phone.slice(-10);
      const smsRes = await fetch('https://www.fast2sms.com/dev/bulkV2', {
        method: 'POST',
        headers: {
          authorization: process.env.FAST2SMS_API_KEY,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          route: 'q',
          message,
          language: 'english',
          numbers: num10
        })
      });
      if (smsRes.ok) {
        return res.status(200).json({ sent: true, channel: 'sms', provider: 'fast2sms', whatsappUrl: waLink });
      }
      return res.status(200).json({ sent: false, channel: 'sms', provider: 'fast2sms', whatsappUrl: waLink, reason: `Fast2SMS HTTP ${smsRes.status}` });
    }

    // 4) No credentials configured yet
    return res.status(200).json({
      sent: false,
      provider: 'not_configured',
      whatsappUrl: waLink,
      reason: 'Add WHATSAPP_TOKEN + WHATSAPP_PHONE_ID (or FAST2SMS_API_KEY / TWILIO_*) in Vercel Environment Variables to enable silent sending.'
    });
  } catch (err) {
    console.error('send-invoice error', err?.message || err);
    return res.status(500).json({ error: 'Invoice send failed' });
  }
}
