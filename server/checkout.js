import { createHmac, timingSafeEqual } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

export class CheckoutError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const MEMBERSHIP_PLANS = {
  halfyearly_99: {
    amountPaise: 9900,
    amountInr: 99,
    period: 'monthly',
    interval: 6,
    days: 180,
    name: 'MANNEEDS Harvest Club (6 Months)',
    envKey: 'RAZORPAY_PLAN_6M'
  },
  annual_149: {
    amountPaise: 14900,
    amountInr: 149,
    period: 'yearly',
    interval: 1,
    days: 365,
    name: 'MANNEEDS Harvest Club (12 Months)',
    envKey: 'RAZORPAY_PLAN_12M'
  }
};

const _planCache = new Map();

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
  if (membershipPlan != null && (!['halfyearly_99', 'annual_149'].includes(membershipPlan)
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
    use_wallet: Boolean(body.use_wallet),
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
    plansUrl: 'https://api.razorpay.com/v1/plans',
    subscriptionsUrl: 'https://api.razorpay.com/v1/subscriptions',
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

export function readGatewayOrderPayments(orderId, gateway) {
  return razorpayFetch(`${gateway.ordersUrl}/${encodeURIComponent(orderId)}/payments`, {
    headers: gateway.headers
  });
}

export function readGatewaySubscription(subId, gateway) {
  return razorpayFetch(`${gateway.subscriptionsUrl}/${encodeURIComponent(subId)}`, {
    headers: gateway.headers
  });
}

export async function getOrCreatePlan(tier, gateway) {
  const spec = MEMBERSHIP_PLANS[tier];
  if (!spec) throw new CheckoutError(400, 'Invalid membership plan.');
  const envPlanId = process.env[spec.envKey];
  if (envPlanId) return envPlanId;

  const cacheKey = `${gateway.keyId}:${tier}`;
  if (_planCache.has(cacheKey)) return _planCache.get(cacheKey);

  // Look for an existing matching plan so we never create duplicates
  const existingList = await razorpayFetch(`${gateway.plansUrl}?count=100`, {
    headers: gateway.headers
  });
  const items = Array.isArray(existingList?.items) ? existingList.items : [];
  const found = items.find((p) => (
    p?.notes?.manneeds_tier === tier
    && p.period === spec.period
    && Number(p.interval) === spec.interval
    && Number(p.item?.amount) === spec.amountPaise
    && p.item?.currency === 'INR'
  ));
  if (found?.id) {
    _planCache.set(cacheKey, found.id);
    return found.id;
  }

  const created = await razorpayFetch(gateway.plansUrl, {
    method: 'POST',
    headers: gateway.headers,
    body: JSON.stringify({
      period: spec.period,
      interval: spec.interval,
      item: {
        name: spec.name,
        amount: spec.amountPaise,
        currency: 'INR',
        description: '10% OFF every order + FREE Express Shipping across India'
      },
      notes: { manneeds_tier: tier }
    })
  });
  if (!created?.id) throw new CheckoutError(502, 'Unable to prepare auto-renewal plan. Try again.');
  _planCache.set(cacheKey, created.id);
  return created.id;
}

export async function createSubscriptionOrder(db, order, gateway) {
  if (Date.parse(order.reservation_expires_at) <= Date.now()) {
    throw new CheckoutError(409, 'This checkout expired. Start a new checkout and try again.');
  }
  if (typeof order.gateway_order_id === 'string' && order.gateway_order_id.startsWith('sub_')) {
    return order.gateway_order_id;
  }
  const planId = await getOrCreatePlan(order.membership_plan, gateway);
  const sub = await razorpayFetch(gateway.subscriptionsUrl, {
    method: 'POST',
    headers: gateway.headers,
    body: JSON.stringify({
      plan_id: planId,
      total_count: order.membership_plan === 'annual_149' ? 10 : 20,
      customer_notify: 1,
      notes: {
        manneeds_order_id: order.id,
        membership_plan: order.membership_plan,
        customer_phone: order.customer_phone || ''
      }
    })
  });
  if (!sub?.id) throw new CheckoutError(502, 'Unable to start auto-renewal checkout. Try again.');
  const { error } = await db.from('orders')
    .update({ gateway_order_id: sub.id, auto_renew: true })
    .eq('id', order.id);
  if (error) throw new CheckoutError(502, 'Unable to save subscription reference. Try again.');
  return sub.id;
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

// Razorpay Subscriptions checkout signs: `${payment_id}|${subscription_id}`
export function verifyRazorpaySubscriptionSignature(subscriptionId, paymentId, signature, secret) {
  if (!subscriptionId || !paymentId || !signature || !secret) return false;
  if (!/^[a-f0-9]{64}$/i.test(String(signature))) return false;
  const expected = createHmac('sha256', secret)
    .update(`${paymentId}|${subscriptionId}`)
    .digest();
  const actual = Buffer.from(signature, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

async function markMembershipAutoRenew(db, order, subId, autoRenew) {
  const subject = order.firebase_uid || (order.user_id ? String(order.user_id) : null);
  const issuer = order.checkout_issuer;
  if (!issuer || !subject) return;
  await db.from('harvest_memberships').update({
    auto_renew: Boolean(autoRenew),
    razorpay_subscription_id: subId
  }).eq('issuer', issuer).eq('subject', subject);
}

export async function reconcilePayment(db, order, gateway, paymentProof = null) {
  if (order.status !== 'pending_payment') return order;
  const ref = order.gateway_order_id || '';

  // Subscription auto-renewal flow (sub_...)
  if (ref.startsWith('sub_')) {
    if (paymentProof?.razorpay_payment_id && paymentProof?.razorpay_signature) {
      const validSig = verifyRazorpaySubscriptionSignature(
        ref,
        paymentProof.razorpay_payment_id,
        paymentProof.razorpay_signature,
        gateway.secret
      );
      if (!validSig) {
        throw new CheckoutError(401, 'Subscription signature could not be verified. Contact support if debited.');
      }
    }
    const rpSub = await readGatewaySubscription(ref, gateway);
    if (!rpSub) throw new CheckoutError(502, 'Unable to verify auto-renewal mandate. Check again before paying.');
    const activated = ['authenticated', 'active', 'charged'].includes(rpSub.status) || Number(rpSub.paid_count) >= 1;
    if (!activated) {
      if (Date.parse(order.reservation_expires_at) <= Date.now()) {
        return { ...order, status: 'expired' };
      }
      return order;
    }
    const { data, error } = await db.rpc('finish_checkout', {
      p_order_id: order.id,
      p_gateway_amount: Number(order.total_amount)
    });
    if (error || !data) throw new CheckoutError(502, 'Membership activation is delayed. Check again shortly.');
    await markMembershipAutoRenew(db, data, ref, rpSub.status !== 'cancelled');
    return data;
  }

  // Standard one-time order flow (order_...)
  if (!ref.startsWith('order_')) {
    if (Date.parse(order.reservation_expires_at) <= Date.now()) {
      return { ...order, status: 'expired' };
    }
    return order;
  }

  const expectedPaise = Math.round(Number(order.total_amount) * 100);

  if (paymentProof?.razorpay_payment_id && paymentProof?.razorpay_signature) {
    const validSig = verifyRazorpaySignature(
      ref,
      paymentProof.razorpay_payment_id,
      paymentProof.razorpay_signature,
      gateway.secret
    );
    if (!validSig) {
      throw new CheckoutError(401, 'Payment signature could not be verified. Contact support if debited.');
    }
  }

  const rpOrder = await readGatewayOrder(ref, gateway);
  if (!rpOrder) throw new CheckoutError(502, 'Unable to verify payment. Check again before paying.');

  const isPaid = rpOrder.status === 'paid' && Number(rpOrder.amount_paid) >= expectedPaise;
  if (!isPaid) {
    if (Date.parse(order.reservation_expires_at) <= Date.now()) {
      return { ...order, status: 'expired' };
    }
    return order;
  }
  if (rpOrder.id !== ref || rpOrder.currency !== 'INR'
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

export async function syncSubscriptionRenewal(db, subId, gateway) {
  if (!subId || !subId.startsWith('sub_')) return;
  const rpSub = await readGatewaySubscription(subId, gateway);
  if (!rpSub) return;

  const { data: membership } = await db.from('harvest_memberships')
    .select('issuer,subject,tier,expires_at,auto_renew')
    .eq('razorpay_subscription_id', subId)
    .maybeSingle();
  if (!membership) return;

  if (rpSub.status === 'cancelled' || rpSub.status === 'completed' || rpSub.status === 'halted') {
    await db.from('harvest_memberships')
      .update({ auto_renew: false })
      .eq('razorpay_subscription_id', subId);
    return;
  }

  // Idempotent cycle-end extension directly from Razorpay's authoritative current_end
  if (rpSub.current_end && Number(rpSub.current_end) > 0) {
    const authoritativeEnd = new Date(Number(rpSub.current_end) * 1000);
    if (authoritativeEnd.getTime() > Date.parse(membership.expires_at)) {
      await db.from('harvest_memberships')
        .update({ expires_at: authoritativeEnd.toISOString(), auto_renew: true })
        .eq('razorpay_subscription_id', subId);
    }
  }
}

export async function cancelMembershipAutoRenew(db, identity, gateway) {
  if (!identity?.issuer || !identity?.subject) {
    throw new CheckoutError(401, 'Please sign in again.');
  }
  const { data: membership, error } = await db.from('harvest_memberships')
    .select('issuer,subject,tier,expires_at,auto_renew,razorpay_subscription_id')
    .eq('issuer', identity.issuer)
    .eq('subject', identity.subject)
    .maybeSingle();
  if (error || !membership) {
    throw new CheckoutError(404, 'No active membership found.');
  }
  if (!membership.razorpay_subscription_id || !membership.auto_renew) {
    return { ok: true, auto_renew: false, expires_at: membership.expires_at };
  }
  const cancelRes = await razorpayFetch(
    `${gateway.subscriptionsUrl}/${encodeURIComponent(membership.razorpay_subscription_id)}/cancel`,
    {
      method: 'POST',
      headers: gateway.headers,
      body: JSON.stringify({ cancel_at_cycle_end: 1 })
    }
  );
  if (!cancelRes) {
    throw new CheckoutError(502, 'Could not cancel auto-renewal right now. Please try again.');
  }
  await db.from('harvest_memberships')
    .update({ auto_renew: false })
    .eq('issuer', identity.issuer)
    .eq('subject', identity.subject);
  return { ok: true, auto_renew: false, expires_at: membership.expires_at };
}

export async function cancelPendingOrder(db, order, gateway) {
  if (['confirmed', 'processing', 'shipped', 'delivered'].includes(order.status)) {
    throw new CheckoutError(409, 'This order is already paid and cannot be cancelled.');
  }
  if (order.status !== 'pending_payment' || order.payment_status !== 'pending') {
    throw new CheckoutError(409, 'This order cannot be cancelled right now.');
  }

  const ref = String(order.gateway_order_id || '');
  if (ref.startsWith('sub_')) {
    const rpSub = await readGatewaySubscription(ref, gateway);
    if (!rpSub) {
      throw new CheckoutError(502, 'Could not verify subscription status before cancelling. Try again.');
    }
    const activated = ['authenticated', 'active', 'charged'].includes(rpSub.status)
      || Number(rpSub.paid_count) >= 1;
    if (activated) {
      const reconciled = await reconcilePayment(db, order, gateway);
      return { ok: true, deleted: false, ...orderResponse(reconciled) };
    }
  } else if (ref.startsWith('order_')) {
    const [rpOrder, rpPayments] = await Promise.all([
      readGatewayOrder(ref, gateway),
      readGatewayOrderPayments(ref, gateway)
    ]);
    if (!rpOrder || !rpPayments) {
      throw new CheckoutError(502, 'Could not verify payment status before cancelling. Try again.');
    }
    const items = Array.isArray(rpPayments.items) ? rpPayments.items : [];
    const hasSettledPayment = rpOrder.status === 'paid'
      || items.some((p) => p?.status === 'captured' || p?.status === 'authorized');
    if (hasSettledPayment) {
      const reconciled = await reconcilePayment(db, order, gateway);
      return { ok: true, deleted: false, ...orderResponse(reconciled) };
    }
  }

  const { data: deletedRows, error } = await db.from('orders')
    .delete()
    .eq('id', order.id)
    .eq('checkout_key', order.checkout_key)
    .eq('status', 'pending_payment')
    .eq('payment_status', 'pending')
    .select('id');
  if (error) throw error;
  return { ok: true, deleted: Boolean(deletedRows?.length), order_id: order.id };
}

export function orderResponse(order) {
  return {
    order_id: order.id,
    gateway_order_id: order.gateway_order_id,
    auto_renew: Boolean(order.auto_renew),
    status: ['processing', 'shipped', 'delivered'].includes(order.status) ? 'confirmed' : order.status,
    total_amount: Number(order.total_amount),
    wallet_amount: Number(order.wallet_amount || 0),
    wallet_cashback: Number(order.wallet_cashback || 0),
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
