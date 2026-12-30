// Vercel Cron Endpoint: Automated Daily Fulfillment Batch (10:30 AM IST / 05:00 UTC)
// 1) Pushes all confirmed orders not yet synced to Shiprocket (single morning pickup queue).
// 2) Sends all pending WhatsApp invoices via the approved `manneeds_invoice` template.
// Protected: requires CRON_SECRET Bearer token OR valid staff Bearer token (store_staff_role).
import { timingSafeEqual } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import {
  buildNimbusOrderPayload,
  getDefaultNimbusWarehouseId,
  hasNimbusConfig,
  nimbusFetch
} from '../server/nimbuspost.js';
import { getShiprocketConfig, shiprocketFetch } from '../server/shiprocket.js';

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.PUBLIC_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://aicgtlizgpcacdidoeut.supabase.co';
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || process.env.PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || '';
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

function normalizeIndianPhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  if (digits.startsWith('0') && digits.length === 11) return `91${digits.slice(1)}`;
  return digits;
}

async function authorize(req) {
  const authHeader = String(req.headers?.authorization || '');
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) return false;

  if (process.env.CRON_SECRET) {
    const a = Buffer.from(token);
    const b = Buffer.from(process.env.CRON_SECRET);
    if (a.length === b.length && timingSafeEqual(a, b)) {
      return true;
    }
  }

  if (SUPABASE_ANON_KEY) {
    const staffClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const { data: role } = await staffClient.rpc('store_staff_role');
    if (role) return true;
  }
  return false;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const ok = await authorize(req);
  if (!ok) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  if (!SUPABASE_SERVICE_KEY) {
    return res.status(500).json({ error: 'SUPABASE_SERVICE_ROLE_KEY not configured' });
  }

  const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const siteUrl = (process.env.PUBLIC_SITE_URL || 'https://www.manneeds.in').replace(/\/+$/, '');
  const { pickupLocation } = getShiprocketConfig();

  const summary = {
    orders_checked: 0,
    orders_pushed: 0,
    orders_failed: 0,
    invoices_checked: 0,
    invoices_sent: 0,
    invoices_failed: 0,
    errors: []
  };

  // ── 1) Batch-push queued confirmed orders to NimbusPost v2 (or Shiprocket) ───
  const useNimbus = hasNimbusConfig();
  const hasShiprocket = Boolean(process.env.SHIPROCKET_EMAIL && process.env.SHIPROCKET_PASSWORD);
  if (useNimbus || hasShiprocket) {
    let defaultWarehouseId = '';
    if (useNimbus) {
      try {
        defaultWarehouseId = await getDefaultNimbusWarehouseId();
      } catch (whErr) {
        summary.errors.push(`nimbus_warehouse:${whErr?.message || 'missing'}`);
      }
    }
    const { data: queuedOrders, error: ordersErr } = await db
      .from('orders')
      .select('*')
      .in('status', ['confirmed', 'processing'])
      .is('shiprocket_order_id', null)
      .order('created_at', { ascending: true })
      .limit(50);

    if (ordersErr) {
      summary.errors.push(`orders_query:${ordersErr.message}`);
    } else if (useNimbus && !defaultWarehouseId) {
      summary.orders_checked = (queuedOrders || []).length;
    } else {
      summary.orders_checked = (queuedOrders || []).length;
      for (const o of queuedOrders || []) {
        try {
          if (!o.customer_name || !o.customer_phone || !o.pincode || !o.shipping_address) {
            await db.from('orders').update({
              shiprocket_status: 'missing_address',
              shiprocket_error: 'Missing name, phone, pincode, or address'
            }).eq('id', o.id);
            summary.orders_failed += 1;
            continue;
          }

          if (useNimbus) {
            const payload = buildNimbusOrderPayload(o, defaultWarehouseId);
            const npRes = await nimbusFetch('/v2/orders', {
              method: 'POST',
              body: JSON.stringify(payload)
            });
            const npJson = await npRes.json().catch(() => ({}));
            const d = npJson?.data || npJson;
            const npOrderId = d?.order_id || d?.id;
            if (npRes.ok && npJson?.success !== false && npOrderId) {
              await db.from('orders').update({
                shiprocket_order_id: String(npOrderId),
                shiprocket_shipment_id: String(npOrderId),
                shiprocket_status: 'pushed',
                awb_code: d.awb || null,
                courier_name: d.courier_name || d.courierName || null,
                shiprocket_synced_at: new Date().toISOString(),
                shiprocket_error: null
              }).eq('id', o.id);
              summary.orders_pushed += 1;
            } else {
              await db.from('orders').update({
                shiprocket_status: 'failed',
                shiprocket_error: String(npJson?.error?.message || npJson?.message || `HTTP ${npRes.status}`).slice(0, 200)
              }).eq('id', o.id);
              summary.orders_failed += 1;
            }
            continue;
          }

          const parts = String(o.customer_name).trim().split(/\s+/);
          const firstName = parts[0] || 'Customer';
          const lastName = parts.slice(1).join(' ') || '.';
          const rawItems = Array.isArray(o.items) ? o.items : [];
          const items = rawItems.length
            ? rawItems.map((it, idx) => ({
                name: String(it.name || it.product_name || 'MANNEEDS Item').slice(0, 100),
                sku: String(it.sku || `MN-${it.id || idx + 1}`).slice(0, 50),
                units: Math.max(1, Number(it.quantity || 1)),
                selling_price: Math.max(0, Number(String(it.unit_price ?? it.price ?? 0).replace(/[^\d.]/g, '')))
              }))
            : [{ name: 'MANNEEDS Order', sku: 'MN-ORDER', units: 1, selling_price: Number(o.total_amount || 0) }];

          const dt = new Date(o.created_at || Date.now());
          const orderDate = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')} ${String(dt.getUTCHours()).padStart(2, '0')}:${String(dt.getUTCMinutes()).padStart(2, '0')}`;

          const payload = {
            order_id: `MN-${String(o.id).slice(0, 8).toUpperCase()}`,
            order_date: orderDate,
            pickup_location: pickupLocation,
            billing_customer_name: firstName,
            billing_last_name: lastName,
            billing_address: String(o.shipping_address).slice(0, 200),
            billing_city: String(o.city || 'Kolkata').slice(0, 60),
            billing_pincode: String(o.pincode).replace(/\D/g, '').slice(0, 6),
            billing_state: String(o.state || 'West Bengal').slice(0, 60),
            billing_country: 'India',
            billing_email: String(o.customer_email || 'manneedsgroup@gmail.com'),
            billing_phone: String(o.customer_phone).replace(/\D/g, '').slice(-10),
            shipping_is_billing: true,
            order_items: items,
            payment_method: String(o.payment_method || '').toLowerCase() === 'cod' ? 'COD' : 'Prepaid',
            sub_total: Math.max(0, Number(o.total_amount || o.subtotal || 0)),
            length: 20,
            breadth: 15,
            height: 10,
            weight: 0.5
          };

          const srRes = await shiprocketFetch('/orders/create/adhoc', {
            method: 'POST',
            body: JSON.stringify(payload)
          });
          const srJson = await srRes.json().catch(() => ({}));
          if (srRes.ok && srJson.order_id) {
            await db.from('orders').update({
              shiprocket_order_id: String(srJson.order_id),
              shiprocket_shipment_id: srJson.shipment_id ? String(srJson.shipment_id) : null,
              shiprocket_status: 'pushed',
              awb_code: srJson.awb_code || null,
              courier_name: srJson.courier_name || null,
              shiprocket_synced_at: new Date().toISOString(),
              shiprocket_error: null
            }).eq('id', o.id);
            summary.orders_pushed += 1;
          } else {
            await db.from('orders').update({
              shiprocket_status: 'failed',
              shiprocket_error: String(srJson?.message || `HTTP ${srRes.status}`).slice(0, 200)
            }).eq('id', o.id);
            summary.orders_failed += 1;
          }
        } catch (err) {
          summary.orders_failed += 1;
          summary.errors.push(`order_${o.id}:${err?.message || 'err'}`);
        }
      }
    }
  }

  // ── 2) Auto-send pending WhatsApp invoices ───────────────────────────────────
  const hasWa = Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_ID);
  if (hasWa) {
    const { data: pendingInvs, error: invErr } = await db
      .from('erp_invoices')
      .select('*')
      .eq('whatsapp_status', 'pending')
      .not('customer_phone', 'is', null)
      .order('created_at', { ascending: true })
      .limit(50);

    if (invErr) {
      summary.errors.push(`invoices_query:${invErr.message}`);
    } else {
      summary.invoices_checked = (pendingInvs || []).length;
      const endpoint = `https://graph.facebook.com/v20.0/${process.env.WHATSAPP_PHONE_ID}/messages`;
      const tmplName = process.env.WHATSAPP_TEMPLATE_NAME || 'manneeds_invoice';
      const tmplLang = process.env.WHATSAPP_TEMPLATE_LANG || 'en';

      for (const inv of pendingInvs || []) {
        const phone = normalizeIndianPhone(inv.customer_phone);
        if (!phone) continue;
        try {
          const items = Array.isArray(inv.items) ? inv.items : [];
          const batchSummary = items.map((i) => i.batch_no).filter(Boolean).join(', ') || 'See invoice PDF';
          const invUrl = `${siteUrl}/invoice?no=${encodeURIComponent(inv.invoice_no)}`;
          const waRes = await fetch(endpoint, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              messaging_product: 'whatsapp',
              to: phone,
              type: 'template',
              template: {
                name: tmplName,
                language: { code: tmplLang },
                components: [{
                  type: 'body',
                  parameters: [
                    { type: 'text', text: String(inv.customer_name || 'Customer') },
                    { type: 'text', text: String(inv.invoice_no) },
                    { type: 'text', text: Number(inv.total_amount || 0).toFixed(2) },
                    { type: 'text', text: batchSummary },
                    { type: 'text', text: invUrl }
                  ]
                }]
              }
            })
          });
          if (waRes.ok) {
            await db.from('erp_invoices').update({
              whatsapp_status: 'sent',
              notification_note: 'Auto-sent by daily fulfillment cron',
              last_sent_at: new Date().toISOString()
            }).eq('id', inv.id);
            summary.invoices_sent += 1;
          } else {
            await db.from('erp_invoices').update({
              whatsapp_status: 'failed',
              notification_note: `Auto-send HTTP ${waRes.status}`,
              last_sent_at: new Date().toISOString()
            }).eq('id', inv.id);
            summary.invoices_failed += 1;
          }
        } catch (err) {
          summary.invoices_failed += 1;
          summary.errors.push(`inv_${inv.id}:${err?.message || 'err'}`);
        }
      }
    }
  }

  return res.status(200).json({ ok: true, ...summary });
}
