// Vercel Serverless Endpoint: Push confirmed order to NimbusPost v2 (or Shiprocket fallback)
// Protected: requires a valid staff Bearer token verified via Supabase store_staff_role().
import { createClient } from '@supabase/supabase-js';
import {
  buildNimbusOrderPayload,
  getDefaultNimbusWarehouseId,
  hasNimbusConfig,
  nimbusFetch
} from '../server/nimbuspost.js';
import { getShiprocketConfig, shiprocketFetch } from '../server/shiprocket.js';

const SUPABASE_URL = process.env.PUBLIC_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://aicgtlizgpcacdidoeut.supabase.co';
const SUPABASE_KEY = process.env.PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_Yu2qHXqF6kH2n2QpOdFqHg_ceIjFQje';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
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

    let body = {};
    try {
      body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    } catch {
      return res.status(400).json({ error: 'Invalid JSON request body' });
    }
    const o = body.order || body;
    if (!o.order_id || !o.customer_name || !o.customer_phone || !o.pincode || !o.address) {
      return res.status(400).json({ error: 'Missing required order fields (order_id, customer_name, customer_phone, pincode, address)' });
    }

    // ── Primary: NimbusPost Partner API v2 ───────────────────────────────────
    if (hasNimbusConfig()) {
      const warehouseId = o.warehouse_id || await getDefaultNimbusWarehouseId();
      const payload = buildNimbusOrderPayload(o, warehouseId);
      const endpoint = body.book_now ? '/v2/shipments' : '/v2/orders';
      const npRes = await nimbusFetch(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      const npJson = await npRes.json().catch(() => ({}));
      if (!npRes.ok || npJson?.success === false) {
        console.error('NimbusPost create order error', npRes.status, JSON.stringify(npJson).slice(0, 300));
        return res.status(npRes.status === 400 || npRes.status === 422 ? 400 : 502).json({
          error: npJson?.error?.message || npJson?.message || 'Could not create NimbusPost shipment'
        });
      }
      const d = npJson?.data || npJson;
      const orderId = d?.order_id || d?.order?.order_id || d?.id || null;
      const awb = d?.awb || d?.shipment?.awb || null;
      const courier = d?.courier_name || d?.courierName || d?.shipment?.courier_name || null;
      return res.status(200).json({
        ok: true,
        provider: 'nimbuspost',
        order_id: orderId,
        shipment_id: orderId,
        status: d?.order_status || d?.status || (awb ? 'booked' : 'created'),
        awb_code: awb,
        courier_name: courier
      });
    }

    // ── Fallback: Shiprocket ─────────────────────────────────────────────────
    const { pickupLocation } = getShiprocketConfig();
    const nameParts = String(o.customer_name).trim().split(/\s+/);
    const firstName = nameParts[0] || 'Customer';
    const lastName = nameParts.slice(1).join(' ') || '.';
    const items = Array.isArray(o.items) && o.items.length
      ? o.items.map((item, idx) => ({
          name: String(item.name || item.product_name || 'MANNEEDS Item').slice(0, 100),
          sku: String(item.sku || `MN-${item.id || idx + 1}`).slice(0, 50),
          units: Math.max(1, Number(item.quantity || item.units || 1)),
          selling_price: Math.max(0, Number(String(item.unit_price ?? item.price ?? 0).replace(/[^\d.]/g, '')))
        }))
      : [{ name: 'MANNEEDS Order', sku: 'MN-ORDER', units: 1, selling_price: Number(o.total_amount || 0) }];

    const now = new Date();
    const orderDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    const payload = {
      order_id: String(o.order_id).slice(0, 50),
      order_date: o.order_date || orderDate,
      pickup_location: o.pickup_location || pickupLocation,
      billing_customer_name: firstName,
      billing_last_name: lastName,
      billing_address: String(o.address).slice(0, 200),
      billing_city: String(o.city || '').slice(0, 60),
      billing_pincode: String(o.pincode).replace(/\D/g, '').slice(0, 6),
      billing_state: String(o.state || '').slice(0, 60),
      billing_country: 'India',
      billing_email: String(o.customer_email || 'manneedsgroup@gmail.com'),
      billing_phone: String(o.customer_phone).replace(/\D/g, '').slice(-10),
      shipping_is_billing: true,
      order_items: items,
      payment_method: String(o.payment_method || '').toLowerCase() === 'cod' ? 'COD' : 'Prepaid',
      sub_total: Math.max(0, Number(o.sub_total ?? o.total_amount ?? 0)),
      length: Math.max(1, Number(o.length_cm || 20)),
      breadth: Math.max(1, Number(o.breadth_cm || 15)),
      height: Math.max(1, Number(o.height_cm || 10)),
      weight: Math.max(0.1, Number(o.weight_kg || 0.5))
    };

    const srRes = await shiprocketFetch('/orders/create/adhoc', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    const srJson = await srRes.json().catch(() => ({}));
    if (!srRes.ok) {
      console.error('Shiprocket create order error', srRes.status, JSON.stringify(srJson).slice(0, 300));
      return res.status(srRes.status === 422 ? 400 : 502).json({
        error: srJson?.message || 'Could not create Shiprocket shipment'
      });
    }

    return res.status(200).json({
      ok: true,
      provider: 'shiprocket',
      order_id: srJson.order_id,
      shipment_id: srJson.shipment_id,
      status: srJson.status,
      awb_code: srJson.awb_code || null,
      courier_name: srJson.courier_name || null
    });
  } catch (err) {
    console.error('create-shipment error', err?.message || err);
    return res.status(500).json({ error: err?.message || 'Shipment creation failed' });
  }
}
