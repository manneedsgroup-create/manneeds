// Shared NimbusPost Partner API v2 client
// Auth uses x-api-key + x-api-secret headers directly (no login/token caching needed).
const NIMBUS_BASE = 'https://api-v2.nimbuspost.com';

let _warehouseCache = { id: '', expiresAt: 0 };

export function getNimbusConfig() {
  return {
    apiKey: process.env.NIMBUSPOST_API_KEY || '',
    apiSecret: process.env.NIMBUSPOST_API_SECRET || '',
    pickupPincode: String(
      process.env.NIMBUSPOST_PICKUP_PINCODE ||
      process.env.SHIPROCKET_PICKUP_PINCODE ||
      '700112'
    ).replace(/\D/g, ''),
    warehouseId: process.env.NIMBUSPOST_WAREHOUSE_ID || ''
  };
}

export function hasNimbusConfig() {
  const { apiKey, apiSecret } = getNimbusConfig();
  return Boolean(apiKey && apiSecret);
}

export async function nimbusFetch(path, options = {}) {
  const { apiKey, apiSecret } = getNimbusConfig();
  if (!apiKey || !apiSecret) {
    throw new Error('NimbusPost credentials are not configured');
  }
  return fetch(`${NIMBUS_BASE}${path}`, {
    ...options,
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'x-api-secret': apiSecret,
      ...(options.headers || {})
    }
  });
}

export async function getDefaultNimbusWarehouseId() {
  const { warehouseId } = getNimbusConfig();
  if (warehouseId) return warehouseId;
  if (_warehouseCache.id && Date.now() < _warehouseCache.expiresAt) {
    return _warehouseCache.id;
  }

  const res = await nimbusFetch('/v2/warehouses', { method: 'GET' });
  if (!res.ok) {
    throw new Error(`Could not fetch NimbusPost warehouses (${res.status})`);
  }
  const json = await res.json().catch(() => ({}));
  const list = Array.isArray(json?.data) ? json.data : [];
  const chosen = list.find((w) => w.is_default || w.isDefault) || list[0];
  const resolvedId = String(chosen?.warehouse_id || chosen?.warehouseId || chosen?.id || '').trim();
  if (!resolvedId) {
    throw new Error('No pickup warehouse found in NimbusPost. Add one under Settings → Pickup Warehouses.');
  }
  _warehouseCache = { id: resolvedId, expiresAt: Date.now() + 10 * 60 * 1000 };
  return resolvedId;
}

export function buildNimbusOrderPayload(order, warehouseId) {
  const rawItems = Array.isArray(order.items) ? order.items : [];
  const items = rawItems.length
    ? rawItems.map((it, idx) => ({
        name: String(it.name || it.product_name || 'MANNEEDS Item').slice(0, 100),
        sku: String(it.sku || `MN-${it.id || idx + 1}`).slice(0, 50),
        qty: Math.max(1, Number(it.quantity || it.units || it.qty || 1)),
        price: Math.max(0, Number(String(it.unit_price ?? it.price ?? 0).replace(/[^\d.]/g, '')))
      }))
    : [{
        name: 'MANNEEDS Order',
        sku: 'MN-ORDER',
        qty: 1,
        price: Math.max(0, Number(order.total_amount || order.sub_total || 0))
      }];

  const paymentMode = String(order.payment_method || '').toLowerCase() === 'cod' ? 'cod' : 'prepaid';
  const totalAmount = Math.max(0, Number(order.sub_total ?? order.total_amount ?? 0));
  const phoneNum = Number(String(order.customer_phone || '').replace(/\D/g, '').slice(-10));
  const pincodeNum = Number(String(order.pincode || '').replace(/\D/g, '').slice(0, 6));

  return {
    order_number: String(order.order_number || order.order_id || `MN-${String(order.id || '').slice(0, 8).toUpperCase()}`).slice(0, 50),
    order_type: 'b2c',
    payment_mode: paymentMode,
    order_collectable_amount: paymentMode === 'cod' ? totalAmount : 0,
    warehouse_id: warehouseId,
    shipping_address: {
      name: String(order.customer_name || 'Customer').slice(0, 100),
      phone: phoneNum,
      email: String(order.customer_email || 'manneedsgroup@gmail.com').slice(0, 120),
      address: String(order.address || order.shipping_address || '').slice(0, 200),
      city: String(order.city || 'Kolkata').slice(0, 60),
      state: String(order.state || 'West Bengal').slice(0, 60),
      pincode: pincodeNum
    },
    items,
    package: {
      weight: Math.max(0.1, Number(order.weight_kg || 0.5)),
      length: Math.max(1, Number(order.length_cm || 20)),
      width: Math.max(1, Number(order.breadth_cm || order.width_cm || 15)),
      height: Math.max(1, Number(order.height_cm || 10))
    }
  };
}
