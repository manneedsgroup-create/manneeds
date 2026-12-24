// Internal server helper: immediately send an order's auto-generated WhatsApp invoice
// Called right after an order confirms in COD, verify, or webhook endpoints.
// Safe & idempotent: only sends when erp_invoices.whatsapp_status === 'pending'.
import { createClient } from '@supabase/supabase-js';

function normalizeIndianPhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  if (digits.startsWith('0') && digits.length === 11) return `91${digits.slice(1)}`;
  return digits;
}

export async function autoSendOrderWhatsAppInvoice(orderId) {
  try {
    if (!orderId) return;
    if (!process.env.WHATSAPP_TOKEN || !process.env.WHATSAPP_PHONE_ID) return;
    const supabaseUrl = process.env.SUPABASE_URL || process.env.PUBLIC_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://aicgtlizgpcacdidoeut.supabase.co';
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
    if (!serviceKey) return;

    const db = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false }
    });

    const { data: inv, error } = await db
      .from('erp_invoices')
      .select('*')
      .eq('order_id', String(orderId))
      .eq('whatsapp_status', 'pending')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error || !inv) return;

    const phone = normalizeIndianPhone(inv.customer_phone);
    if (!phone) return;

    const siteUrl = (process.env.PUBLIC_SITE_URL || 'https://manneeds.vercel.app').replace(/\/+$/, '');
    const items = Array.isArray(inv.items) ? inv.items : [];
    const batchSummary = items.map((i) => i.batch_no).filter(Boolean).join(', ') || 'See invoice PDF';
    const invUrl = `${siteUrl}/invoice?no=${encodeURIComponent(inv.invoice_no)}`;

    const waRes = await fetch(`https://graph.facebook.com/v20.0/${process.env.WHATSAPP_PHONE_ID}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: phone,
        type: 'template',
        template: {
          name: process.env.WHATSAPP_TEMPLATE_NAME || 'manneeds_invoice',
          language: { code: process.env.WHATSAPP_TEMPLATE_LANG || 'en' },
          components: [{
            type: 'body',
            parameters: [
              { type: 'text', text: String(inv.customer_name || 'Customer') },
              { type: 'text', text: String(inv.invoice_no) },
              { type: 'text', text: Number(inv.total_amount || 0).toFixed(2) },
              { type: 'text', text: batchSummary },
              { type: 'text', text: invUrl }
            ]
          }]
        }
      })
    });

    await db.from('erp_invoices').update({
      whatsapp_status: waRes.ok ? 'sent' : 'failed',
      notification_note: waRes.ok ? 'Auto-sent immediately on order confirmation' : `Auto-send HTTP ${waRes.status}`,
      last_sent_at: new Date().toISOString()
    }).eq('id', inv.id);
  } catch (err) {
    console.error('autoSendOrderWhatsAppInvoice error', err?.message || err);
  }
}
