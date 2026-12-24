import {
  CheckoutError, cashfreeSettings, checkRateLimit, database, errorResponse, getBody, orderResponse, reconcilePayment, uuid
} from '../server/checkout.js';
import { autoSendOrderWhatsAppInvoice } from '../server/send-whatsapp-invoice.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  try {
    const body = getBody(req);
    const db = database();
    await checkRateLimit(db, req, 'verify');
    const { data: order, error } = await db.from('orders').select('*')
      .eq('id', uuid(body.order_id)).eq('checkout_key', uuid(body.checkout_key))
      .eq('payment_method', 'online_upi').maybeSingle();
    if (error) throw error;
    if (!order) throw new CheckoutError(404, 'Checkout was not found.');
    const result = await reconcilePayment(db, order, cashfreeSettings());
    if (result.status === 'confirmed') {
      await autoSendOrderWhatsAppInvoice(result.id);
    }
    return res.status(200).json(orderResponse(result));
  } catch (error) {
    return errorResponse(res, error);
  }
}
