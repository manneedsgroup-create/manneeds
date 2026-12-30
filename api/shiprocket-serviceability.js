// Vercel Serverless Endpoint: Real-time pincode serviceability & ETD check
// Uses NimbusPost v2 when NIMBUSPOST_API_KEY/SECRET are set, else falls back to Shiprocket.
// GET /api/shiprocket-serviceability?pincode=110001&weight=0.5&cod=1
import { getNimbusConfig, hasNimbusConfig, nimbusFetch } from '../server/nimbuspost.js';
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

  const weightKg = Math.min(32, Math.max(0.1, Number(req.query?.weight) || 0.5));
  const wantCod = req.query?.cod === '1';

  // ── Primary: NimbusPost Partner API v2 ─────────────────────────────────────
  if (hasNimbusConfig()) {
    try {
      const { pickupPincode } = getNimbusConfig();
      const npRes = await nimbusFetch('/v2/serviceability', {
        method: 'POST',
        body: JSON.stringify({
          pickupPincode,
          deliveryPincode: pincode,
          paymentMode: wantCod ? 'cod' : 'prepaid',
          packages: [{
            weight: Math.round(weightKg * 1000),
            length: 20,
            width: 15,
            height: 10
          }],
          orderValuePaise: 50000
        })
      });
      if (!npRes.ok) {
        console.error('NimbusPost serviceability HTTP', npRes.status);
        return res.status(200).json({ configured: true, available: false, fallback: true, provider: 'nimbuspost' });
      }
      const json = await npRes.json().catch(() => ({}));
      const couriers = Array.isArray(json?.data?.available) ? json.data.available : [];
      if (!couriers.length) {
        return res.status(200).json({
          configured: true,
          available: true,
          serviceable: false,
          provider: 'nimbuspost',
          pincode,
          message: 'Delivery is currently unavailable to this pincode.'
        });
      }

      const sortedByPrice = [...couriers].sort(
        (a, b) => Number(a?.result?.totalPaise ?? 9999999) - Number(b?.result?.totalPaise ?? 9999999)
      );
      const fastest = [...couriers].sort(
        (a, b) => Number(a?.tatDays ?? 99) - Number(b?.tatDays ?? 99)
      )[0];
      const best = sortedByPrice[0];
      const estDays = Number(fastest?.tatDays || best?.tatDays || 0) || null;
      const etdDate = estDays
        ? new Date(Date.now() + estDays * 86400000).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
        : '';

      return res.status(200).json({
        configured: true,
        available: true,
        serviceable: true,
        provider: 'nimbuspost',
        pincode,
        city: '',
        state: '',
        codAvailable: wantCod,
        etd: etdDate,
        estimatedDays: estDays,
        courierName: fastest?.courierDisplayName || fastest?.courierName || best?.courierDisplayName || '',
        minRate: best?.result?.totalPaise ? Math.round(Number(best.result.totalPaise)) / 100 : null,
        courierCount: couriers.length
      });
    } catch (err) {
      console.error('nimbuspost serviceability error', err?.message || err);
      return res.status(200).json({ configured: false, available: false, fallback: true, provider: 'nimbuspost' });
    }
  }

  // ── Fallback: Shiprocket ───────────────────────────────────────────────────
  const { pickupPincode } = getShiprocketConfig();
  try {
    const qs = new URLSearchParams({
      pickup_postcode: pickupPincode,
      delivery_postcode: pincode,
      weight: String(weightKg),
      cod: wantCod ? '1' : '0'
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
      provider: 'shiprocket',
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
