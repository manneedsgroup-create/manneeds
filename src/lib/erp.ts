import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from './supabase';

let activeErpClient: SupabaseClient = supabase;

export function setErpClient(client: SupabaseClient) {
  activeErpClient = client;
}

export interface ErpSummary {
  raw_material_value: number;
  low_materials: number;
  active_pos: number;
  po_spend_30d: number;
  batches_in_pipeline: number;
  expiring_within_60d: number;
  finished_units: number;
  low_products: number;
}

export interface ErpSupplier {
  id: number;
  name: string;
  category: string;
  contact_name?: string;
  phone?: string;
  email?: string;
  gstin?: string;
  city?: string;
  lead_time_days: number;
  payment_terms?: string;
  is_active: boolean;
  notes?: string;
}

export interface ErpMaterial {
  id: number;
  sku_code: string;
  name: string;
  material_type: 'raw_material' | 'packaging' | 'label' | 'consumable';
  unit: 'g' | 'kg' | 'ml' | 'L' | 'pcs';
  current_stock: number;
  reorder_level: number;
  avg_unit_cost: number;
  hsn_code?: string;
  gst_rate: number;
  default_supplier_id?: number | null;
  supplier_name?: string;
  is_active: boolean;
  notes?: string;
}

export interface ErpBomItem {
  id: number;
  product_id: number;
  product_name: string;
  variant_weight: string;
  material_id: number;
  material_name: string;
  material_unit: string;
  material_cost: number;
  material_stock: number;
  qty_per_unit: number;
  wastage_pct: number;
  line_cost: number;
  notes?: string;
}

export interface ErpPoItem {
  id: number;
  material_id: number;
  material_name: string;
  material_unit: string;
  qty_ordered: number;
  qty_received: number;
  unit_cost: number;
  gst_rate: number;
  vendor_lot_no?: string;
}

export interface ErpPurchaseOrder {
  id: number;
  po_number: string;
  supplier_id?: number | null;
  supplier_name?: string;
  status: string;
  order_date: string;
  expected_date?: string;
  received_date?: string;
  invoice_number?: string;
  subtotal: number;
  gst_amount: number;
  shipping_cost: number;
  total_amount: number;
  notes?: string;
  items: ErpPoItem[];
}

export interface ErpBatch {
  id: number;
  batch_no: string;
  product_id: number;
  product_name: string;
  variant_weight: string;
  planned_qty: number;
  actual_qty?: number | null;
  wastage_qty: number;
  mfg_date: string;
  expiry_date?: string;
  status: string;
  nabl_report_no?: string;
  moisture_pct?: string;
  qc_status: string;
  qc_notes?: string;
  material_cost_total: number;
  overhead_cost_total: number;
  unit_cogs: number;
  released_at?: string;
  notes?: string;
}

export interface ErpMovement {
  id: number;
  movement_type: string;
  entity_type: string;
  material_name?: string;
  product_name?: string;
  variant_weight?: string;
  qty_delta: number;
  unit_cost?: number;
  batch_no?: string;
  reason?: string;
  actor_email?: string;
  created_at: string;
}

export interface ErpWorkspace {
  suppliers: ErpSupplier[];
  materials: ErpMaterial[];
  bom: ErpBomItem[];
  purchase_orders: ErpPurchaseOrder[];
  batches: ErpBatch[];
  movements: ErpMovement[];
}

export interface ErpSkuMargin {
  product_id: number;
  product_name: string;
  category: string;
  variant_weight: string;
  selling_price: number;
  gst_rate: number;
  hsn_code?: string;
  bom_cogs: number;
  overhead_cost: number;
  total_cogs: number;
  available_stock: number;
}

export interface ErpPartner {
  id: number;
  company_name: string;
  partner_type: 'distributor' | 'retailer' | 'cafe_horeca' | 'corporate' | 'reseller';
  contact_name?: string;
  email?: string;
  phone?: string;
  gstin?: string;
  city?: string;
  tier: 'silver' | 'gold' | 'platinum';
  discount_pct: number;
  credit_limit: number;
  payment_terms: string;
  status: 'pending' | 'approved' | 'suspended';
  total_ordered: number;
  outstanding_balance: number;
  notes?: string;
}

export interface ErpB2bOrder {
  id: number;
  order_no: string;
  partner_id: number;
  company_name: string;
  partner_tier: string;
  status: string;
  payment_status: string;
  invoice_no?: string;
  subtotal: number;
  discount_amount: number;
  gst_amount: number;
  total_amount: number;
  order_date: string;
  dispatched_at?: string;
  paid_at?: string;
  notes?: string;
  items: {
    id: number;
    product_id: number;
    product_name: string;
    variant_weight: string;
    quantity: number;
    retail_price: number;
    discount_pct: number;
    unit_price: number;
    gst_rate: number;
    batch_no?: string;
  }[];
}

export interface ErpInvoice {
  id: number;
  invoice_no: string;
  channel: 'b2c' | 'b2b';
  order_id?: string;
  customer_name?: string;
  customer_phone?: string;
  customer_email?: string;
  items: any[];
  subtotal: number;
  discount_amount: number;
  gst_amount: number;
  total_amount: number;
  whatsapp_status: string;
  sms_status: string;
  notification_note?: string;
  created_at: string;
}

export interface ErpB2bWorkspace {
  summary: {
    b2c_revenue_30d: number;
    b2b_revenue_30d: number;
    approved_partners: number;
    pending_applications: number;
    receivables_due: number;
  };
  partners: ErpPartner[];
  orders: ErpB2bOrder[];
}

async function rpc<T>(fn: string, params?: Record<string, unknown>): Promise<T> {
  const { data, error } = await activeErpClient.rpc(fn, params);
  if (error) throw new Error(error.message);
  return data as T;
}

export const erpApi = {
  getSummary: () => rpc<ErpSummary>('erp_dashboard_summary'),
  getWorkspace: () => rpc<ErpWorkspace>('erp_get_workspace'),
  getSkuMargins: () => rpc<ErpSkuMargin[]>('erp_sku_margins'),
  upsertSupplier: (data: Record<string, unknown>) => rpc<ErpSupplier>('erp_upsert_supplier', { p_data: data }),
  upsertMaterial: (data: Record<string, unknown>) => rpc<ErpMaterial>('erp_upsert_material', { p_data: data }),
  upsertBomItem: (params: {
    p_product_id: number;
    p_variant_weight: string;
    p_material_id: number;
    p_qty_per_unit: number;
    p_wastage_pct: number;
    p_notes?: string;
  }) => rpc('erp_upsert_bom_item', params),
  deleteBomItem: (id: number) => rpc('erp_delete_bom_item', { p_id: id }),
  createPo: (params: {
    p_supplier_id: number | null;
    p_expected_date: string | null;
    p_shipping_cost: number;
    p_notes: string;
    p_items: { material_id: number; qty_ordered: number; unit_cost: number; gst_rate: number }[];
  }) => rpc('erp_create_po', params),
  receivePo: (poId: number, invoiceNumber?: string) =>
    rpc('erp_receive_po', { p_po_id: poId, p_invoice_number: invoiceNumber || null }),
  createBatch: (params: {
    p_product_id: number;
    p_variant_weight: string;
    p_planned_qty: number;
    p_mfg_date: string;
    p_expiry_date: string | null;
    p_nabl_report_no: string;
    p_notes: string;
  }) => rpc('erp_create_batch', params),
  releaseBatch: (params: {
    p_batch_id: number;
    p_actual_qty: number;
    p_wastage_qty: number;
    p_moisture_pct: string;
    p_qc_notes: string;
    p_nabl_report_no: string;
  }) => rpc('erp_release_batch', params),
  logAdjustment: (params: {
    p_entity_type: 'material' | 'product';
    p_movement_type: string;
    p_material_id: number | null;
    p_product_id: number | null;
    p_variant_weight: string;
    p_qty_delta: number;
    p_reason: string;
  }) => rpc('erp_log_adjustment', params),
  getB2bWorkspace: () => rpc<ErpB2bWorkspace>('erp_get_b2b_workspace'),
  upsertPartner: (data: Record<string, unknown>) => rpc<ErpPartner>('erp_upsert_partner', { p_data: data }),
  createB2bOrder: (params: {
    p_partner_id: number;
    p_notes: string;
    p_items: {
      product_id: number;
      variant_weight: string;
      quantity: number;
      retail_price: number;
      discount_pct?: number;
      gst_rate: number;
      batch_no?: string;
    }[];
  }) => rpc('erp_create_b2b_order', params),
  dispatchB2bOrder: (orderId: number, invoiceNo?: string) =>
    rpc('erp_dispatch_b2b_order', { p_order_id: orderId, p_invoice_no: invoiceNo || null }),
  markB2bPaid: (orderId: number) => rpc('erp_mark_b2b_paid', { p_order_id: orderId }),
  listInvoices: () => rpc<ErpInvoice[]>('erp_list_invoices'),
  generateInvoice: (params: {
    p_channel: 'b2c' | 'b2b';
    p_order_id: string;
    p_customer_name: string;
    p_phone: string;
    p_email: string;
    p_items: any[];
    p_subtotal: number;
    p_discount: number;
    p_gst: number;
    p_total: number;
  }) => rpc<ErpInvoice>('erp_generate_invoice', params),
  markInvoiceSent: (invoiceId: number, via: 'whatsapp' | 'sms', status: 'sent' | 'failed', note?: string) =>
    rpc<ErpInvoice>('erp_mark_invoice_sent', {
      p_invoice_id: invoiceId,
      p_via: via,
      p_status: status,
      p_note: note || null
    })
};
