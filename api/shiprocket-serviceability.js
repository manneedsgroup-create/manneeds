// Vercel Serverless Endpoint: Real-time Shiprocket pincode serviceability & ETD check
// GET /api/shiprocket-serviceability?pincode=110001&weight=0.5&cod=1
import { getShiprocketConfig, shiprocketFetch } from '../server/shiprocket.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 's-maxage=1800, stale-while-revalidate=3600');
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const pincode = String(req.query?.pincode || '').replace(/\D/g, '');
  if (pincode.length !== 6) {
    return res.status(400).json({ serviceable: false, error: 'Please enter a valid 6-digit Indian pincode.' });
  }

  const weight = Math.min(50, Math.max(0.1, Number(req.query?.weight) || 0.5));
  const cod = req.query?.cod === '0' ? 0 : 1;
  const { pickupPincode } = getShiprocketConfig();

  try {
    const qs = new URLSearchParams({
      pickup_postcode: pickupPincode,
      delivery_postcode: pincode,
      weight: String(weight),
      cod: String(cod)
    });

    const srRes = await shiprocketFetch(`/courier/serviceability/?${qs.toString()}`);
    if (!srRes.ok) {
      console.error('Shiprocket serviceability HTTP', srRes.status);
      return res.status(200).json({ configured: true, available: false, fallback: true });
    }

    const json = await srRes.json();
    const couriers = Array.isArray(json?.data?.available_courier_companies)
      ? json.data.available_courier_companies
      : [];

    if (!couriers.length) {
      return res.status(200).json({
        configured: true,
        available: true,
        serviceable: false,
        pincode,
        message: 'Delivery is currently unavailable to this pincode.'
      });
    }

    const sortedByPrice = [...couriers].sort((a, b) => Number(a.rate || 9999) - Number(b.rate || 9999));
    const best = sortedByPrice[0];
    const fastest = [...couriers].sort((a, b) => Number(a.estimated_delivery_days || 99) - Number(b.estimated_delivery_days || 99))[0];
    const codAvailable = couriers.some((c) => Number(c.cod) === 1);

    return res.status(200).json({
      configured: true,
      available: true,
      serviceable: true,
      pincode,
      city: best.city || '',
      state: best.state || '',
      codAvailable,
      etd: fastest?.etd || best?.etd || '',
      estimatedDays: Number(fastest?.estimated_delivery_days || best?.estimated_delivery_days || 0) || null,
      courierName: fastest?.courier_name || best?.courier_name || '',
      minRate: Number(best?.rate || 0) || null,
      courierCount: couriers.length
    });
  } catch (err) {
    console.error('shiprocket-serviceability error', err?.message || err);
    return res.status(200).json({ configured: false, available: false, fallback: true });
  }
}
