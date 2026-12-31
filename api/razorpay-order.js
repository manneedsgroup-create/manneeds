import {
  CheckoutError, checkRateLimit, checkoutRequest, createGatewayOrder, createSubscriptionOrder,
  database, errorResponse, getBody, getIdentity, orderResponse, razorpaySettings, uuid
} from '../server/checkout.js';
import { autoSendOrderWhatsAppInvoice } from '../server/send-whatsapp-invoice.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  try {
    const body = getBody(req);
    const db = database();
    await checkRateLimit(db, req, 'create');
    const key = uuid(body.checkout_key);
    const request = checkoutRequest(body, await getIdentity(req));
    const wantAutoRenew = Boolean(body.auto_renew) && Boolean(request.membership_plan) && request.items.length === 0;
    const gateway = razorpaySettings();
    const { data: order, error } = await db.rpc('prepare_checkout', { p_key: key, p_request: request });
    if (error?.code === 'P0004') {
      return res.status(409).json({ error: error.message, revised_total: Number(error.details) });
    }
    if (error?.code === '22023') throw new CheckoutError(409, error.message);
    if (error || !order) throw error || new CheckoutError(503, 'Checkout is temporarily unavailable.');

    const response = orderResponse(order);
    if (order.status === 'confirmed') {
      await autoSendOrderWhatsAppInvoice(order.id);
    }
    if (order.status === 'pending_payment' && Number(order.total_amount) === 0) {
      const { data: confirmed, error: finErr } = await db.rpc('finish_checkout', {
        p_order_id: order.id,
        p_gateway_amount: 0
      });
      if (finErr || !confirmed) throw finErr || new CheckoutError(503, 'Could not complete wallet order.');
      await autoSendOrderWhatsAppInvoice(confirmed.id);
      return res.status(200).json(orderResponse(confirmed));
    }
    if (order.status === 'pending_payment') {
      if (wantAutoRenew) {
        const subId = await createSubscriptionOrder(db, order, gateway);
        response.gateway_order_id = subId;
        response.subscription_id = subId;
        response.auto_renew = true;
      } else {
        response.gateway_order_id = await createGatewayOrder(db, order, gateway);
      }
      response.razorpay_key_id = gateway.keyId;
    }
    return res.status(200).json(response);
  } catch (error) {
    return errorResponse(res, error);
  }
}
