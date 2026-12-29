// Vercel Serverless Endpoint: Live Shiprocket shipment tracking (no PII returned)
// GET /api/shiprocket-track?awb=<awb_code>
import { shiprocketFetch } from '../server/shiprocket.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=120');
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const awb = String(req.query?.awb || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  if (!awb) {
    return res.status(400).json({ error: 'Valid AWB code is required' });
  }

  try {
    const srRes = await shiprocketFetch(`/courier/track/awb/${encodeURIComponent(awb)}`);
    if (!srRes.ok) {
      return res.status(srRes.status === 404 ? 404 : 502).json({ error: 'Tracking lookup unavailable' });
    }
    const json = await srRes.json();
    const td = json?.tracking_data || {};
    const shipment = td?.shipment_track?.[0] || {};
    const activities = Array.isArray(td?.shipment_track_activities)
      ? td.shipment_track_activities.slice(0, 15).map((a) => ({
          date: a.date,
          status: a.status,
          activity: a.activity,
          location: a.location
        }))
      : [];

    return res.status(200).json({
      awb,
      track_status: td.track_status,
      courier_name: shipment.courier_name || '',
      current_status: shipment.current_status || '',
      etd: shipment.edd || td.etd || '',
      track_url: td.track_url || '',
      activities
    });
  } catch (err) {
    console.error('shiprocket-track error', err?.message || err);
    return res.status(500).json({ error: 'Tracking lookup failed' });
  }
}
