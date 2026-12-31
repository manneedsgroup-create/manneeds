import { createHmac, timingSafeEqual } from 'node:crypto';
import { cancelPendingOrder, database, razorpaySettings, reconcilePayment, syncSubscriptionRenewal } from '../server/checkout.js';
import { autoSendOrderWhatsAppInvoice } from '../server/send-whatsapp-invoice.js';

export default {
  async fetch(req) {
    if (req.method !== 'POST') return new Response(null, { status: 405 });
    try {
      const signature = req.headers.get('x-razorpay-signature');
      if (!signature || !/^[a-f0-9]{64}$/i.test(signature)) {
        return new Response(null, { status: 401 });
      }
      const gateway = razorpaySettings();
      if (!gateway.webhookSecret) return new Response(null, { status: 503 });
      if (Number(req.headers.get('content-length')) > 65536) return new Response(null, { status: 413 });
      const payload = Buffer.from(await req.arrayBuffer());
      if (payload.length > 65536) return new Response(null, { status: 413 });

      const expected = createHmac('sha256', gateway.webhookSecret).update(payload).digest();
      const actual = Buffer.from(signature, 'hex');
      if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
        return new Response(null, { status: 401 });
      }

      const event = JSON.parse(payload.toString('utf8'));
      const evName = event.event;
      const db = database();

      // Subscription lifecycle webhooks (Harvest Club opt-in auto-renewal)
      if (evName === 'subscription.activated' || evName === 'subscription.charged' || evName === 'subscription.cancelled') {
        const subId = event.payload?.subscription?.entity?.id;
        if (typeof subId !== 'string' || !subId.startsWith('sub_')) {
          return new Response(null, { status: 200 });
        }
        const { data: pendingOrder } = await db.from('orders').select('*')
          .eq('gateway_order_id', subId).eq('payment_method', 'online_upi').maybeSingle();
        if (pendingOrder && pendingOrder.status === 'pending_payment' && evName !== 'subscription.cancelled') {
          const result = await reconcilePayment(db, pendingOrder, gateway);
          if (result.status === 'confirmed') {
            await autoSendOrderWhatsAppInvoice(result.id);
          }
          return new Response(null, { status: ['pending_payment', 'expired'].includes(result.status) ? 503 : 200 });
        }
        await syncSubscriptionRenewal(db, subId, gateway);
        return new Response(null, { status: 200 });
      }

      // Auto-delete unpaid pending_payment orders on failed payment
      // (cancelPendingOrder checks Razorpay first so a paid retry is never deleted)
      if (evName === 'payment.failed') {
        const failedOrderId = event.payload?.payment?.entity?.order_id;
        if (typeof failedOrderId !== 'string' || !failedOrderId.startsWith('order_')) {
          return new Response(null, { status: 200 });
        }
        const { data: failedOrder, error: failedErr } = await db.from('orders').select('*')
          .eq('gateway_order_id', failedOrderId).eq('payment_method', 'online_upi').maybeSingle();
        if (failedErr) throw failedErr;
        if (!failedOrder || failedOrder.status !== 'pending_payment' || failedOrder.payment_status !== 'pending') {
          return new Response(null, { status: 200 });
        }
        const result = await cancelPendingOrder(db, failedOrder, gateway);
        if (result?.status === 'confirmed' && result.order_id) {
          await autoSendOrderWhatsAppInvoice(result.order_id);
        }
        return new Response(null, { status: 200 });
      }

      const handled = evName === 'payment.captured' || evName === 'order.paid';
      if (!handled) return new Response(null, { status: 200 });

      const orderId = event.payload?.order?.entity?.id || event.payload?.payment?.entity?.order_id;
      if (typeof orderId !== 'string' || !orderId.startsWith('order_')) {
        return new Response(null, { status: 200 });
      }

      const { data: order, error } = await db.from('orders').select('*')
        .eq('gateway_order_id', orderId).eq('payment_method', 'online_upi').maybeSingle();
      if (error) throw error;
      if (!order) return new Response(null, { status: 200 });

      const result = await reconcilePayment(db, order, gateway);
      if (result.status === 'confirmed') {
        await autoSendOrderWhatsAppInvoice(result.id);
      }
      return new Response(null, { status: ['pending_payment', 'expired'].includes(result.status) ? 503 : 200 });
    } catch (error) {
      console.error('Razorpay webhook failed', error?.code || error?.name);
      return new Response(null, { status: 503 });
    }
  }
};
