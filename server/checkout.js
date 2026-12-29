import { createHmac, timingSafeEqual } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

export class CheckoutError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function database(key = process.env.SUPABASE_SERVICE_ROLE_KEY, accessToken) {
  const url = process.env.SUPABASE_URL || process.env.PUBLIC_SUPABASE_URL;
  if (!url || !key) throw new CheckoutError(503, 'Checkout is temporarily unavailable.');
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    ...(accessToken && { accessToken: async () => accessToken })
  });
}

export async function getIdentity(req) {
  const authorization = req.headers.authorization;
  if (!authorization) return null;
  const token = /^Bearer (\S+)$/i.exec(authorization)?.[1];
  if (!token) throw new CheckoutError(401, 'Please sign in again.');
  const key = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.PUBLIC_SUPABASE_ANON_KEY;
  const { data, error } = await database(key || '', token).rpc('checkout_identity');
  if (error || !data?.issuer || !data?.subject) throw new CheckoutError(401, 'Please sign in again.');
  return data;
}

export async function checkRateLimit(db, req, action) {
  const proxyIp = process.env.VERCEL ? req.headers['x-vercel-forwarded-for'] : undefined;
  const address = (typeof proxyIp === 'string' && proxyIp.split(',')[0].trim()) || req.socket?.remoteAddress || 'unknown';
  const clientHash = createHmac('sha256', process.env.SUPABASE_SERVICE_ROLE_KEY).update(address).digest('hex');
  const { data, error } = await db.rpc('allow_checkout_request', { p_action: action, p_client_hash: clientHash });
  if (error) throw error;
  if (!data) throw new CheckoutError(429, 'Too many checkout requests. Wait a minute and try again.');
}

export function getBody(req) {
  const encoding = req.headers['content-type'] || '';
  if (!/^application\/json(?:;|$)/i.test(encoding)) throw new CheckoutError(415, 'Send JSON.');
  let body;
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
  } catch {
    throw new CheckoutError(400, 'Invalid checkout data.');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new CheckoutError(400, 'Invalid checkout data.');
  return body;
}

export function uuid(value) {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
    throw new CheckoutError(400, 'Invalid checkout reference.');
  }
  return value;
}

function field(value, max, required = false) {
  if (typeof value !== 'string' && value != null) throw new CheckoutError(400, 'Invalid delivery details.');
  const clean = value?.trim() || '';
  if (clean.length > max || (required && !clean)) throw new CheckoutError(400, 'Check the required delivery details.');
  return clean || null;
}

export function checkoutRequest(body, identity) {
  const { items, payment_method: method, membership_plan: membershipPlan, expected_total: expectedTotal } = body;
  if (!Array.isArray(items) || items.length > 50 || method !== 'online_upi'
      || !Number.isFinite(expectedTotal) || expectedTotal < 0 || expectedTotal > 1000000) {
    throw new CheckoutError(400, 'Invalid cart or payment method. Prepaid online payment only.');
  }
  const phone = field(body.customer_phone, 10, true);
  const email = field(body.customer_email, 254)?.toLowerCase() || null;
  const isShipment = items.length > 0;
  const pincode = field(body.pincode, 6, isShipment);
  if (!/^[6-9]\d{9}$/.test(phone) || (isShipment && !/^\d{6}$/.test(pincode))
      || (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
    throw new CheckoutError(400, 'Check your mobile number, email, and pincode.');
  }
  if (membershipPlan != null && (!['quarterly_39', 'halfyearly_59', 'annual_99'].includes(membershipPlan)
      || !identity || method !== 'online_upi')) {
    throw new CheckoutError(400, 'Sign in and choose online payment for Harvest Club.');
  }
  if (!isShipment && !membershipPlan) throw new CheckoutError(400, 'Your cart is empty.');
  const lines = items.map((item) => {
    const id = item?.product_id;
    if ((typeof id !== 'string' && typeof id !== 'number') || !/^[1-9]\d{0,14}$/.test(String(id))
        || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 99) {
      throw new CheckoutError(400, 'An item or quantity is invalid.');
    }
    return { product_id: Number(id), weight: field(item.weight, 30, true), quantity: item.quantity };
  });
  return {
    items: lines,
    expected_total: Number(expectedTotal.toFixed(2)),
    payment_method: method,
    membership_plan: membershipPlan || null,
    identity,
    customer_name: field(body.customer_name, 100, true),
    customer_phone: phone,
    customer_email: email,
    shipping_address: field(body.shipping_address, 500, isShipment),
    city: field(body.city, 100, isShipment),
    state: field(body.state, 100, isShipment),
    pincode
  };
}

export function razorpaySettings() {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !secret) throw new CheckoutError(503, 'Online payment is temporarily unavailable.');
  const auth = Buffer.from(`${keyId}:${secret}`).toString('base64');
  return {
    keyId,
    secret,
    webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || '',
    ordersUrl: 'https://api.razorpay.com/v1/orders',
    headers: {
      'content-type': 'application/json',
      authorization: `Basic ${auth}`
    }
  };
}

async function razorpayFetch(url, options) {
  try {
    const result = await fetch(url, { ...options, signal: AbortSignal.timeout(8000) });
    return result.ok ? await result.json() : null;
  } catch {
    return null;
  }
}

export function readGatewayOrder(orderId, gateway) {
  return razorpayFetch(`${gateway.ordersUrl}/${encodeURIComponent(orderId)}`, {
    headers: gateway.headers
  });
}

export async function createGatewayOrder(db, order, gateway) {
  if (Date.parse(order.reservation_expires_at) <= Date.now()) {
    throw new CheckoutError(409, 'This checkout expired. Start a new checkout and try again.');
  }
  if (typeof order.gateway_order_id === 'string' && order.gateway_order_id.startsWith('order_')) {
    return order.gateway_order_id;
  }
  const amountPaise = Math.round(Number(order.total_amount) * 100);
  const receipt = String(order.gateway_order_id || `MN_${order.id.replace(/-/g, '')}`).slice(0, 40);
  const providerOrder = await razorpayFetch(gateway.ordersUrl, {
    method: 'POST',
    headers: gateway.headers,
    body: JSON.stringify({
      amount: amountPaise,
      currency: 'INR',
      receipt,
      notes: {
        manneeds_order_id: order.id,
        customer_phone: order.customer_phone || ''
      }
    })
  });
  if (!providerOrder?.id) throw new CheckoutError(502, 'Unable to start online payment. Try again.');
  const { error } = await db.from('orders')
    .update({ gateway_order_id: providerOrder.id })
    .eq('id', order.id);
  if (error) throw new CheckoutError(502, 'Unable to save payment reference. Try again.');
  return providerOrder.id;
}

export function verifyRazorpaySignature(gatewayOrderId, paymentId, signature, secret) {
  if (!gatewayOrderId || !paymentId || !signature || !secret) return false;
  if (!/^[a-f0-9]{64}$/i.test(String(signature))) return false;
  const expected = createHmac('sha256', secret)
    .update(`${gatewayOrderId}|${paymentId}`)
    .digest();
  const actual = Buffer.from(signature, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export async function reconcilePayment(db, order, gateway, paymentProof = null) {
  if (order.status !== 'pending_payment') return order;
  if (!order.gateway_order_id || !order.gateway_order_id.startsWith('order_')) {
    if (Date.parse(order.reservation_expires_at) <= Date.now()) {
      return { ...order, status: 'expired' };
    }
    return order;
  }

  const expectedPaise = Math.round(Number(order.total_amount) * 100);

  if (paymentProof?.razorpay_payment_id && paymentProof?.razorpay_signature) {
    const validSig = verifyRazorpaySignature(
      order.gateway_order_id,
      paymentProof.razorpay_payment_id,
      paymentProof.razorpay_signature,
      gateway.secret
    );
    if (!validSig) {
      throw new CheckoutError(401, 'Payment signature could not be verified. Contact support if debited.');
    }
  }

  const rpOrder = await readGatewayOrder(order.gateway_order_id, gateway);
  if (!rpOrder) throw new CheckoutError(502, 'Unable to verify payment. Check again before paying.');

  const isPaid = rpOrder.status === 'paid' && Number(rpOrder.amount_paid) >= expectedPaise;
  if (!isPaid) {
    if (Date.parse(order.reservation_expires_at) <= Date.now()) {
      return { ...order, status: 'expired' };
    }
    return order;
  }
  if (rpOrder.id !== order.gateway_order_id || rpOrder.currency !== 'INR'
      || Number(rpOrder.amount) !== expectedPaise) {
    throw new CheckoutError(409, 'The payment does not match this order. Contact support.');
  }

  const { data, error } = await db.rpc('finish_checkout', {
    p_order_id: order.id,
    p_gateway_amount: Number(order.total_amount)
  });
  if (error || !data) throw new CheckoutError(502, 'Payment confirmation is delayed. Check again before paying.');
  return data;
}

export function orderResponse(order) {
  return {
    order_id: order.id,
    gateway_order_id: order.gateway_order_id,
    status: ['processing', 'shipped', 'delivered'].includes(order.status) ? 'confirmed' : order.status,
    total_amount: Number(order.total_amount),
    amount_paise: Math.round(Number(order.total_amount) * 100),
    currency: 'INR',
    items: order.items.filter((item) => Number.isSafeInteger(item.id))
      .map((item) => ({ id: item.id, weight: item.weight, quantity: item.quantity }))
  };
}

export function errorResponse(res, error) {
  if (error instanceof CheckoutError) return res.status(error.status).json({ error: error.message });
  console.error('Checkout request failed', error?.code || error?.name);
  return res.status(500).json({ error: 'Checkout is temporarily unavailable.' });
}
