// Vercel Serverless Function: Merges published Supabase `public.reels` (manual / collab / FB / YT)
// with auto-fetched Reels from Instagram Graph API or Behold.so feed (deduplicated by URL).
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.PUBLIC_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://aicgtlizgpcacdidoeut.supabase.co';
const SUPABASE_KEY = process.env.PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_Yu2qHXqF6kH2n2QpOdFqHg_ceIjFQje';

function normalizeReelKey(raw) {
  return String(raw || '').trim().replace(/[?#].*$/, '').replace(/\/+$/, '').toLowerCase();
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=900');

  const rawOffset = Number.parseInt(String(req.query?.offset ?? '0'), 10);
  const rawLimit = Number.parseInt(String(req.query?.limit ?? '12'), 10);
  const offset = Number.isFinite(rawOffset) && rawOffset > 0 ? rawOffset : 0;
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 24) : 12;

  const igToken = process.env.INSTAGRAM_ACCESS_TOKEN;
  const beholdUrl = process.env.BEHOLD_FEED_URL || 'https://feeds.behold.so/2OBN1aB0Fb3QMdLs2bGG';

  let manualReels = [];
  let autoReels = [];
  let source = 'none';

  // 1) Manual / Admin-published reels from Supabase (includes collab, Facebook, YouTube, MP4)
  try {
    const db = createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const { data } = await db
      .from('reels')
      .select('id,title,platform,reel_url,product_name,created_at,sort_order')
      .eq('is_published', true)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: false })
      .limit(24);
    if (Array.isArray(data)) {
      manualReels = data.map((r) => ({
        id: r.id,
        title: String(r.title || 'MANNEEDS Video').trim(),
        platform: r.platform || 'instagram',
        media_type: r.platform === 'mp4' ? 'VIDEO' : 'EMBED',
        reel_url: String(r.reel_url || '').trim(),
        product_name: r.product_name || null,
        created_at: r.created_at
      }));
    }
  } catch {
    // Continue with auto feed if table unavailable
  }

  // 2) Auto-synced Instagram feed (Graph API or Behold)
  try {
    if (igToken) {
      const apiUrl = `https://graph.instagram.com/me/media?fields=id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp&limit=12&access_token=${encodeURIComponent(igToken)}`;
      const response = await fetch(apiUrl);
      const json = await response.json();
      if (response.ok && !json.error) {
        const items = Array.isArray(json.data) ? json.data : [];
        autoReels = items
          .filter((item) => item.media_type === 'VIDEO' || item.media_product_type === 'REELS')
          .slice(0, 8)
          .map((item) => ({
            id: item.id,
            title: (item.caption || 'MANNEEDS Pure Harvest').split('\n')[0].slice(0, 72),
            platform: 'instagram',
            media_type: 'VIDEO',
            reel_url: item.permalink,
            media_url: item.media_url,
            thumbnail_url: item.thumbnail_url,
            created_at: item.timestamp
          }));
        source = 'instagram_graph';
      }
    } else if (beholdUrl) {
      const response = await fetch(beholdUrl);
      const json = await response.json();
      const posts = Array.isArray(json?.posts) ? json.posts : Array.isArray(json) ? json : [];
      const videoPosts = posts.filter((p) => p.mediaType === 'VIDEO' || p.isReel || p.permalink?.includes('/reel/'));
      const chosen = videoPosts.length > 0 ? videoPosts : posts;
      autoReels = chosen.slice(0, 8).map((p) => ({
        id: p.id,
        title: (p.caption || 'MANNEEDS Pure Harvest').split('\n')[0].slice(0, 72),
        platform: 'instagram',
        media_type: p.mediaType === 'VIDEO' || p.isReel || p.permalink?.includes('/reel/') ? 'VIDEO' : 'IMAGE',
        reel_url: p.permalink,
        media_url: p.mediaUrl || p.sizes?.large?.mediaUrl || p.sizes?.medium?.mediaUrl || '',
        thumbnail_url: p.thumbnailUrl || p.sizes?.medium?.mediaUrl || '',
        created_at: p.timestamp
      }));
      source = 'behold';
    }
  } catch {
    // Keep manual reels even if Behold/Instagram temporarily fails
  }

  // Merge: manual reels first (deduplicated by URL), keeping rich MP4 media from auto feed if same URL
  const byUrl = new Map();
  for (const r of autoReels) {
    const key = normalizeReelKey(r.reel_url);
    if (key) byUrl.set(key, r);
  }
  const merged = [];
  const seen = new Set();
  for (const r of manualReels) {
    const key = normalizeReelKey(r.reel_url);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const auto = byUrl.get(key);
    merged.push(auto ? { ...auto, title: r.title || auto.title, product_name: r.product_name || null } : r);
  }
  for (const r of autoReels) {
    const key = normalizeReelKey(r.reel_url);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    merged.push(r);
  }

  const pageReels = merged.slice(offset, offset + limit);

  return res.status(200).json({
    reels: pageReels,
    total: merged.length,
    offset,
    limit,
    hasMore: offset + pageReels.length < merged.length,
    configured: merged.length > 0 || Boolean(igToken || beholdUrl),
    source: manualReels.length && autoReels.length ? `supabase+${source}` : (manualReels.length ? 'supabase' : source)
  });
}
