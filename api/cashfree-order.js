import {
  CheckoutError, cashfreeSettings, checkRateLimit, checkoutRequest, createGatewayOrder, database, errorResponse, getBody,
  getIdentity, orderResponse, uuid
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
    const gateway = request.payment_method === 'online_upi' ? cashfreeSettings() : null;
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
    if (gateway && order.status === 'pending_payment') {
      response.env = gateway.env;
      response.payment_session_id = await createGatewayOrder(order, gateway);
    }
    return res.status(200).json(response);
  } catch (error) {
    return errorResponse(res, error);
  }
}
