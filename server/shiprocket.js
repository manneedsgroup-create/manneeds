// Shared Shiprocket API client with in-memory token caching (tokens last ~10 days)
const SHIPROCKET_BASE = 'https://apiv2.shiprocket.in/v1/external';

let _tokenCache = { token: '', expiresAt: 0 };

export function getShiprocketConfig() {
  return {
    email: process.env.SHIPROCKET_EMAIL || '',
    password: process.env.SHIPROCKET_PASSWORD || '',
    pickupPincode: String(process.env.SHIPROCKET_PICKUP_PINCODE || '700112').replace(/\D/g, ''),
    pickupLocation: process.env.SHIPROCKET_PICKUP_LOCATION || 'warehouse'
  };
}

export async function getShiprocketToken() {
  const { email, password } = getShiprocketConfig();
  if (!email || !password) {
    throw new Error('Shiprocket credentials are not configured');
  }

  if (_tokenCache.token && Date.now() < _tokenCache.expiresAt) {
    return _tokenCache.token;
  }

  const res = await fetch(`${SHIPROCKET_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });

  if (!res.ok) {
    console.error('Shiprocket auth failed', res.status);
    throw new Error(`Shiprocket auth failed (${res.status})`);
  }

  const data = await res.json();
  if (!data?.token) {
    throw new Error('Shiprocket auth returned no token');
  }

  // Cache for 9 days (Shiprocket tokens expire after 10 days)
  _tokenCache = {
    token: data.token,
    expiresAt: Date.now() + 9 * 24 * 60 * 60 * 1000
  };
  return data.token;
}

export async function shiprocketFetch(path, options = {}) {
  const token = await getShiprocketToken();
  const res = await fetch(`${SHIPROCKET_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(options.headers || {})
    }
  });
  return res;
}
