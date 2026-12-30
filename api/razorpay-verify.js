import {
  CheckoutError, cancelMembershipAutoRenew, cancelPendingOrder, checkRateLimit, database,
  errorResponse, getBody, getIdentity, orderResponse, razorpaySettings, reconcilePayment, uuid
} from '../server/checkout.js';
import { autoSendOrderWhatsAppInvoice } from '../server/send-whatsapp-invoice.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  try {
    const body = getBody(req);
    const db = database();
    await checkRateLimit(db, req, 'verify');

    // Reuse this endpoint for cancelling Harvest Club auto-renewal (keeps Vercel at 11/12 functions)
    if (body.action === 'cancel_subscription') {
      const identity = await getIdentity(req);
      const out = await cancelMembershipAutoRenew(db, identity, razorpaySettings());
      return res.status(200).json(out);
    }

    // Reuse this endpoint for deleting unpaid pending_payment orders on cancel (keeps Vercel at 11/12)
    if (body.action === 'cancel_order') {
      const orderId = uuid(body.order_id);
      const checkoutKey = uuid(body.checkout_key);
      const { data: pending, error: findErr } = await db.from('orders').select('*')
        .eq('id', orderId).eq('checkout_key', checkoutKey)
        .eq('payment_method', 'online_upi').maybeSingle();
      if (findErr) throw findErr;
      if (!pending) return res.status(200).json({ ok: true, deleted: false });
      const out = await cancelPendingOrder(db, pending, razorpaySettings());
      if (out.status === 'confirmed' && out.order_id) {
        await autoSendOrderWhatsAppInvoice(out.order_id);
      }
      return res.status(200).json(out);
    }

    const { data: order, error } = await db.from('orders').select('*')
      .eq('id', uuid(body.order_id)).eq('checkout_key', uuid(body.checkout_key))
      .eq('payment_method', 'online_upi').maybeSingle();
    if (error) throw error;
    if (!order) throw new CheckoutError(404, 'Checkout was not found.');

    const paymentProof = (body.razorpay_payment_id && body.razorpay_signature)
      ? {
          razorpay_payment_id: String(body.razorpay_payment_id),
          razorpay_signature: String(body.razorpay_signature)
        }
      : null;

    const result = await reconcilePayment(db, order, razorpaySettings(), paymentProof);
    if (result.status === 'confirmed') {
      await autoSendOrderWhatsAppInvoice(result.id);
    }
    return res.status(200).json(orderResponse(result));
  } catch (error) {
    return errorResponse(res, error);
  }
}
