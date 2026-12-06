import { getAccountSession } from './accountSession';

export interface CheckoutInput {
  items: { product_id: number | string; weight: string; quantity: number }[];
  payment_method: 'cod' | 'online_upi';
  expected_total: number;
  membership_plan?: string;
  customer_name: string;
  customer_phone: string;
  customer_email?: string;
  shipping_address?: string;
  city?: string;
  state?: string;
  pincode?: string;
}

export interface CheckoutResult {
  order_id: string;
  gateway_order_id: string | null;
  status: 'pending_payment' | 'confirmed' | 'payment_review' | 'expired';
  total_amount: number;
  items: { id: number; weight: string; quantity: number }[];
  env?: 'sandbox' | 'production';
  payment_session_id?: string;
}

interface PendingCheckout {
  order_id: string;
  gateway_order_id: string;
  checkout_key: string;
  kind: 'cart' | 'membership';
}

const pendingStorage = 'manneeds_pending_checkout';
const attemptKeys = new Map<string, { request: string; key: string; acceptedTotal?: number }>();

export class CheckoutTotalChanged extends Error {
  constructor(public amount: number) {
    super(`Your updated total is ₹${amount}. Review the amount and submit again to continue.`);
  }
}

export function orderReference(id: string) {
  return `MN-${id.slice(0, 8).toUpperCase()}`;
}

export function getPendingCheckout(kind: PendingCheckout['kind'] = 'cart'): PendingCheckout | null {
  try {
    const raw = sessionStorage.getItem(`${pendingStorage}_${kind}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function clearPendingCheckout(kind: PendingCheckout['kind'] = 'cart') {
  try { sessionStorage.removeItem(`${pendingStorage}_${kind}`); } catch {}
  attemptKeys.delete(kind);
}

async function checkoutRequest(path: string, body: object, token?: string): Promise<CheckoutResult> {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: JSON.stringify(body)
  });
  const data = await res.json().catch(() => null);
  if (!res.ok && typeof data?.revised_total === 'number') throw new CheckoutTotalChanged(data.revised_total);
  if (!res.ok || !data) throw new Error(data?.error || 'Checkout is temporarily unavailable.');
  return data;
}

export function verifyCheckout(pending: PendingCheckout) {
  return checkoutRequest('/api/cashfree-verify', {
    order_id: pending.order_id,
    checkout_key: pending.checkout_key
  });
}

export async function placeCheckout(input: CheckoutInput) {
  const account = await getAccountSession();
  const kind = input.items.length > 0 ? 'cart' : 'membership';
  const { expected_total: expectedTotal, ...details } = input;
  const signature = JSON.stringify([account?.session?.user.id || account?.firebaseUser?.uid, details]);
  let attempt = attemptKeys.get(kind);
  if (!attempt || attempt.request !== signature) {
    const pending = getPendingCheckout(kind);
    if (pending) {
      const priorOrder = await verifyCheckout(pending);
      if (priorOrder.status === 'expired') {
        clearPendingCheckout(kind);
      } else {
        throw new Error('A previous payment needs your attention. Use Check payment to review it.');
      }
    }
    attempt = { request: signature, key: crypto.randomUUID() };
    attemptKeys.set(kind, attempt);
  }
  const { key } = attempt;
  const pending = getPendingCheckout(kind);
  if (pending?.checkout_key === key) {
    const priorOrder = await verifyCheckout(pending);
    if (priorOrder.status !== 'pending_payment') {
      if (priorOrder.status !== 'payment_review') clearPendingCheckout(kind);
      return priorOrder;
    }
  }

  let order;
  try {
    order = await checkoutRequest('/api/cashfree-order', {
      ...details, expected_total: attempt.acceptedTotal ?? expectedTotal, checkout_key: key
    }, account?.token);
  } catch (error) {
    if (error instanceof CheckoutTotalChanged) attempt.acceptedTotal = error.amount;
    throw error;
  }
  if (order.status !== 'pending_payment') {
    if (order.status === 'confirmed') clearPendingCheckout(kind);
    return order;
  }
  if (!order.gateway_order_id || !order.payment_session_id) throw new Error('Online payment could not start.');
  const newPending = { order_id: order.order_id, gateway_order_id: order.gateway_order_id, checkout_key: key, kind };
  try { sessionStorage.setItem(`${pendingStorage}_${kind}`, JSON.stringify(newPending)); } catch {}
  const cashfree = (window as any).Cashfree;
  if (typeof cashfree !== 'function') throw new Error('The payment window is still loading. Try again.');
  const result = await cashfree({ mode: order.env }).checkout({
    paymentSessionId: order.payment_session_id,
    redirectTarget: '_modal'
  });
  if (result?.error) throw new Error(result.error.message || 'Payment was cancelled.');
  const confirmedOrder = await verifyCheckout(newPending);
  if (confirmedOrder.status === 'confirmed' || confirmedOrder.status === 'expired') clearPendingCheckout(kind);
  return confirmedOrder;
}
