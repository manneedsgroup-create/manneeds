import { createHmac, timingSafeEqual } from 'node:crypto';
import { cashfreeSettings, database, reconcilePayment } from '../server/checkout.js';
import { autoSendOrderWhatsAppInvoice } from '../server/send-whatsapp-invoice.js';

export default {
  async fetch(req) {
    if (req.method !== 'POST') return new Response(null, { status: 405 });
    try {
      const signature = req.headers.get('x-webhook-signature');
      const timestamp = req.headers.get('x-webhook-timestamp');
      if (!signature || !timestamp || !/^\d{10,16}$/.test(timestamp)) return new Response(null, { status: 401 });
      const gateway = cashfreeSettings();
      if (Number(req.headers.get('content-length')) > 65536) return new Response(null, { status: 413 });
      const payload = Buffer.from(await req.arrayBuffer());
      if (payload.length > 65536) return new Response(null, { status: 413 });
      const expected = createHmac('sha256', gateway.secret).update(timestamp).update(payload).digest();
      const actual = Buffer.from(signature, 'base64');
      if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
        return new Response(null, { status: 401 });
      }
      const event = JSON.parse(payload.toString('utf8'));
      const id = event.data?.order?.order_id;
      if (event.type !== 'PAYMENT_SUCCESS_WEBHOOK' || typeof id !== 'string') {
        return new Response(null, { status: 200 });
      }
      const db = database();
      const { data: order, error } = await db.from('orders').select('*')
        .eq('gateway_order_id', id).eq('payment_method', 'online_upi').maybeSingle();
      if (error) throw error;
      if (!order) return new Response(null, { status: 200 });
      const result = await reconcilePayment(db, order, gateway);
      if (result.status === 'confirmed') {
        await autoSendOrderWhatsAppInvoice(result.id);
      }
      return new Response(null, { status: ['pending_payment', 'expired'].includes(result.status) ? 503 : 200 });
    } catch (error) {
      console.error('Cashfree webhook failed', error?.code || error?.name);
      return new Response(null, { status: 503 });
    }
  }
};
