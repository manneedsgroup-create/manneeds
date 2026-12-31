import { getAccountSession } from './accountSession';

export interface CheckoutInput {
  items: { product_id: number | string; weight: string; quantity: number }[];
  payment_method: 'online_upi';
  expected_total: number;
  use_wallet?: boolean;
  membership_plan?: string;
  auto_renew?: boolean;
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
  subscription_id?: string | null;
  auto_renew?: boolean;
  status: 'pending_payment' | 'confirmed' | 'payment_review' | 'expired';
  total_amount: number;
  wallet_amount?: number;
  wallet_cashback?: number;
  amount_paise?: number;
  currency?: string;
  razorpay_key_id?: string;
  items: { id: number; weight: string; quantity: number }[];
}

interface PendingCheckout {
  order_id: string;
  gateway_order_id: string;
  checkout_key: string;
  kind: 'cart' | 'membership';
}

interface RazorpayProof {
  razorpay_payment_id: string;
  razorpay_signature: string;
  razorpay_subscription_id?: string;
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

export function verifyCheckout(pending: PendingCheckout, proof?: RazorpayProof) {
  return checkoutRequest('/api/razorpay-verify', {
    order_id: pending.order_id,
    checkout_key: pending.checkout_key,
    ...(proof && {
      razorpay_payment_id: proof.razorpay_payment_id,
      razorpay_signature: proof.razorpay_signature,
      ...(proof.razorpay_subscription_id && { razorpay_subscription_id: proof.razorpay_subscription_id })
    })
  });
}

export async function cancelCheckout(pending: PendingCheckout): Promise<{
  ok: boolean;
  deleted?: boolean;
  status?: CheckoutResult['status'];
  order_id?: string;
  gateway_order_id?: string | null;
  total_amount?: number;
  items?: CheckoutResult['items'];
}> {
  try {
    const res = await fetch('/api/razorpay-verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'cancel_order',
        order_id: pending.order_id,
        checkout_key: pending.checkout_key
      })
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data) return { ok: false };
    return data;
  } catch {
    return { ok: false };
  }
}

export async function cancelMembershipAutoRenew() {
  const account = await getAccountSession();
  if (!account?.token) throw new Error('Please sign in again.');
  const res = await fetch('/api/razorpay-verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${account.token}` },
    body: JSON.stringify({ action: 'cancel_subscription' })
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) throw new Error(data?.error || 'Could not cancel auto-renewal right now.');
  return data as { ok: true; auto_renew: boolean; expires_at: string };
}

function openRazorpayModal(order: CheckoutResult, input: CheckoutInput): Promise<RazorpayProof> {
  return new Promise((resolve, reject) => {
    const RazorpayCtor = (window as any).Razorpay;
    if (typeof RazorpayCtor !== 'function') {
      reject(new Error('The payment window is still loading. Try again.'));
      return;
    }
    const isSub = Boolean(order.subscription_id && order.subscription_id.startsWith('sub_'));
    let settled = false;
    const options: Record<string, any> = {
      key: order.razorpay_key_id,
      name: 'MANNEEDS',
      description: isSub
        ? `Harvest Club Auto-Renewal (${orderReference(order.order_id)})`
        : `Order ${orderReference(order.order_id)}`,
      prefill: {
        name: input.customer_name,
        email: input.customer_email || undefined,
        contact: input.customer_phone
      },
      theme: { color: '#D96518' },
      handler: (response: any) => {
        if (settled) return;
        settled = true;
        if (!response?.razorpay_payment_id || !response?.razorpay_signature) {
          reject(new Error('Payment confirmation details were missing.'));
          return;
        }
        resolve({
          razorpay_payment_id: String(response.razorpay_payment_id),
          razorpay_signature: String(response.razorpay_signature),
          ...(response.razorpay_subscription_id && {
            razorpay_subscription_id: String(response.razorpay_subscription_id)
          })
        });
      },
      modal: {
        ondismiss: () => {
          if (settled) return;
          settled = true;
          reject(new Error('Payment was cancelled.'));
        }
      }
    };
    if (isSub) {
      options.subscription_id = order.subscription_id;
    } else {
      options.amount = order.amount_paise ?? Math.round(Number(order.total_amount) * 100);
      options.currency = order.currency || 'INR';
      options.order_id = order.gateway_order_id;
    }
    const rzp = new RazorpayCtor(options);
    rzp.on('payment.failed', (resp: any) => {
      if (settled) return;
      settled = true;
      reject(new Error(resp?.error?.description || 'Payment failed. Please try again.'));
    });
    rzp.open();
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
    order = await checkoutRequest('/api/razorpay-order', {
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
  const gatewayRef = order.subscription_id || order.gateway_order_id;
  if (!gatewayRef || !order.razorpay_key_id) {
    throw new Error('Online payment could not start.');
  }
  const newPending: PendingCheckout = {
    order_id: order.order_id,
    gateway_order_id: gatewayRef,
    checkout_key: key,
    kind
  };
  try { sessionStorage.setItem(`${pendingStorage}_${kind}`, JSON.stringify(newPending)); } catch {}

  let proof: RazorpayProof;
  try {
    proof = await openRazorpayModal(order, input);
  } catch (err) {
    // Explicit modal cancel or payment failure: delete the unpaid pending_payment row
    // on the server (server checks Razorpay first so paid orders are never deleted).
    const cancelled = await cancelCheckout(newPending);
    if (cancelled.status === 'confirmed') {
      clearPendingCheckout(kind);
      return cancelled as CheckoutResult;
    }
    if (cancelled.status === 'payment_review') {
      return cancelled as CheckoutResult;
    }
    clearPendingCheckout(kind);
    throw err;
  }
  const confirmedOrder = await verifyCheckout(newPending, proof);
  if (confirmedOrder.status === 'confirmed' || confirmedOrder.status === 'expired') {
    clearPendingCheckout(kind);
  }
  return confirmedOrder;
}
