// Vercel Serverless Endpoint: Live shipment tracking (no PII returned)
// Uses NimbusPost v2 when NIMBUSPOST_API_KEY/SECRET are set, else Shiprocket.
// GET /api/shiprocket-track?awb=<awb_code>
import { hasNimbusConfig, nimbusFetch } from '../server/nimbuspost.js';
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
    if (hasNimbusConfig()) {
      const npRes = await nimbusFetch(`/v2/tracking/${encodeURIComponent(awb)}`, { method: 'GET' });
      if (!npRes.ok) {
        return res.status(npRes.status === 404 ? 404 : 502).json({ error: 'Tracking lookup unavailable' });
      }
      const json = await npRes.json().catch(() => ({}));
      const d = json?.data || {};
      const latest = d.latest || {};
      const scans = Array.isArray(d.scans) ? d.scans : [];
      const activities = scans.slice(0, 15).map((s) => ({
        date: s.timestamp || s.date || s.eventTime || '',
        status: s.status || '',
        activity: s.message || s.activity || s.status || '',
        location: s.location || s.city || ''
      }));

      return res.status(200).json({
        awb,
        provider: 'nimbuspost',
        track_status: d.status || latest.shipStatus || (scans.length ? 'active' : 'pending'),
        courier_name: d.courier_name || d.courierName || d.courier || '',
        current_status: latest.shipStatus || d.status || '',
        etd: d.edd || d.etd || '',
        track_url: d.tracking_url || d.trackingUrl || `https://manneeds.nmbus.co/track/${encodeURIComponent(awb)}`,
        activities
      });
    }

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
      provider: 'shiprocket',
      track_status: td.track_status,
      courier_name: shipment.courier_name || '',
      current_status: shipment.current_status || '',
      etd: shipment.edd || td.etd || '',
      track_url: td.track_url || '',
      activities
    });
  } catch (err) {
    console.error('track error', err?.message || err);
    return res.status(500).json({ error: 'Tracking lookup failed' });
  }
}
