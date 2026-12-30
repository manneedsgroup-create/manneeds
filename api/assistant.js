// Vercel Serverless Endpoint for MANNEEDS AI Shopping & Support Assistant
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.PUBLIC_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://aicgtlizgpcacdidoeut.supabase.co';
const SUPABASE_KEY = process.env.PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_Yu2qHXqF6kH2n2QpOdFqHg_ceIjFQje';

const SYSTEM_RULES = `You are the official MANNEEDS AI Store Assistant.
Brand facts:
- MANNEEDS sells 100% pure, oil-free dried foods, raw honey, roasted snacks, dried fruit chips, botanical powders, real fruit candies, and artisanal Indian teas.
- Shipping: Free Express Shipping on orders of ₹499 or more (₹49 flat below ₹499). Dispatched within 48 hours across India.
- Payments: Prepaid online UPI / Debit / Credit Cards via Razorpay only (no Cash on Delivery).
- Harvest Club Membership: 15% OFF every order + free shipping with no minimum order value (vs 10% regular discount). Plans are EXACTLY: ₹99 (6 months) and ₹149 (12 months) at /account — non-refundable once activated, optional auto-renewal.
- B2B / Wholesale Partners: Businesses, retailers, distributors, cafés/HoReCa, and corporate buyers can apply at /partners for tiered wholesale access — Silver (Advance), Gold (Net 15), Platinum (Net 30) — with GST invoicing and NABL lab PDFs. Wholesale offers and discounts are announced upon approval (never quote fixed % discounts).
- Lab Reports: 14+ products are NABL-accredited lab tested by Prodcontrol (India) Pvt. Ltd. (TC 7415) for nutrition per 100g & heavy metals (NOT DETECTED). Customers can view & print PDFs at /reports.
- Order tracking & reviews: /account and /review. WhatsApp support: https://wa.me/919748973335.

Rules:
- Read ALL products and ALL fields in the provided CATALOG before answering.
- Only recommend products that exist in the provided CATALOG and have inStock=true.
- Cite exact prices, pack sizes, ingredients, or nutrition numbers from CATALOG when relevant; never guess, round, or invent values.
- Write clean plain text (no markdown ** bold ** and never mention internal IDs like "(ID 18)").
- Be warm, concise (2-3 sentences max), and helpful.
- Return valid JSON ONLY with keys:
  "reply": string (helpful answer),
  "productIds": number[] (0 to 4 matching product IDs from CATALOG, ordered by relevance),
  "links": Array<{ "label": string, "href": string }> (0 to 2 relevant site links like /partners, /reports, /account, /shipping, /refunds).`;

let _catalogCache = { data: null, ts: 0 };
const CATALOG_CACHE_TTL_MS = 60 * 1000;
const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX_REQ = 20;
const _rateHits = new Map();

function checkAssistantRateLimit(req) {
  const fwd = req.headers?.['x-vercel-forwarded-for'] || req.headers?.['x-forwarded-for'];
  const ip = (typeof fwd === 'string' && fwd.split(',')[0].trim()) || req.socket?.remoteAddress || 'unknown';
  const now = Date.now();
  const prev = (_rateHits.get(ip) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (prev.length >= RATE_MAX_REQ) {
    _rateHits.set(ip, prev);
    return false;
  }
  prev.push(now);
  _rateHits.set(ip, prev);
  if (_rateHits.size > 500) {
    for (const [k, list] of _rateHits) {
      if (!list.some((ts) => now - ts < RATE_WINDOW_MS)) _rateHits.delete(k);
    }
  }
  return true;
}

function safeLink(link) {
  const href = String(link?.href || '').trim();
  const label = String(link?.label || '').trim().slice(0, 60);
  if (!label || !href) return null;
  if (/^\/(?!\/)/.test(href) || /^https:\/\//i.test(href)) {
    return { label, href };
  }
  return null;
}

const NUTRITION_BY_ID = {
  1: { protein_g: 5.16, energy_kcal: 209 },
  8: { protein_g: 0, energy_kcal: 140 },
  9: { protein_g: 0, energy_kcal: 140 },
  11: { protein_g: 0, energy_kcal: 15 },
  13: { protein_g: 0, energy_kcal: 15 },
  14: { protein_g: 0, energy_kcal: 54 },
  15: { protein_g: 22.0, energy_kcal: 355 },
  17: { protein_g: 1.9, energy_kcal: 33 },
  18: { protein_g: 1.0, energy_kcal: 20 },
  20: { protein_g: 25.0, energy_kcal: 140 },
  21: { protein_g: 0.88, energy_kcal: 44.0 },
  25: { protein_g: 1.0, energy_kcal: 20 },
  33: { protein_g: 6.89, energy_kcal: 352.97 },
  34: { protein_g: 19.48, energy_kcal: 373.80 },
  35: { protein_g: 13.5, energy_kcal: 282 },
  36: { protein_g: 12.38, energy_kcal: 355 },
  37: { protein_g: 8.98, energy_kcal: 335 },
  38: { protein_g: 8.1, energy_kcal: 492.4 }
};

function localFallbackAnswer(message, catalog) {
  const q = String(message || '').toLowerCase().trim();
  const inStock = catalog.filter((p) => p.inStock !== false);
  const links = [];

  if (/^(hi+|hello+|hey+|namaste|hola|yo+|sup|good\s*(morning|afternoon|evening))[\s!.,?]*$/i.test(q)) {
    return {
      reply: 'Hi there! Welcome to MANNEEDS. Ask me for snacks, teas, raw honey, botanical powders, lab reports, or shipping details — I can help you pick the right pack.',
      productIds: [],
      links: [{ label: 'Browse All Products', href: '/#bestsellers' }]
    };
  }

  if (/partner|wholesale|b2b|bulk|distribut|resell|retailer|corporate|horeca/i.test(q)) {
    return {
      reply: 'Businesses, stores, cafés, and distributors can apply at /partners for tiered wholesale accounts — Silver (Advance), Gold (Net 15), and Platinum (Net 30) — with GST invoicing and NABL lab PDFs. Wholesale offers are announced upon approval.',
      productIds: [],
      links: [{ label: 'Apply as a Partner', href: '/partners' }]
    };
  }

  if (/harvest\s*club|membership|member/i.test(q)) {
    return {
      reply: 'Harvest Club gives you 15% OFF every order + free shipping with no minimum order value. Plans are ₹99 (6 months) and ₹149 (12 months) at /account (non-refundable once activated, optional auto-renewal).',
      productIds: [],
      links: [{ label: 'Join Harvest Club', href: '/account' }]
    };
  }

  if (/\b(ship|shipping|deliver|delivery|free|cod|pay|payment|upi|card|track|order|refund|return)\b/i.test(q)) {
    if (/track|order/i.test(q)) links.push({ label: 'Track order in My Account', href: '/account' });
    if (/refund|return/i.test(q)) links.push({ label: 'Refund Policy', href: '/refunds' });
    links.push({ label: 'Shipping Policy', href: '/shipping' });
    return {
      reply: 'We offer Free Express Shipping on orders of ₹499+ (₹49 below ₹499) with 48h dispatch across India. We accept prepaid online UPI, Debit & Credit Card payments via Razorpay (no COD), and Harvest Club members get 15% off + free shipping on every order.',
      productIds: [],
      links: links.slice(0, 2)
    };
  }

  if (/\b(lab|report|reports|nabl|heavy\s*metal|cert|certificate|pdf|test\s*result|tested)\b/i.test(q) && !/\b(most|high|highest|under|below|protein|calorie)\b/i.test(q)) {
    return {
      reply: '14 MANNEEDS products are independently tested by NABL-accredited Prodcontrol (TC 7415) for nutrition per 100g and heavy-metal safety (all Passed). You can inspect every certificate or save a PDF on our Lab Reports page.',
      productIds: [24, 15, 22].filter((id) => inStock.some((p) => Number(p.id) === id)),
      links: [{ label: 'Open Lab Reports & PDFs', href: '/reports' }]
    };
  }

  // Budget filter e.g. "under 500" or "below ₹500"
  const budgetMatch = q.match(/(?:under|below|less\s*than|within)\s*₹?\s*(\d+)/);
  const maxPrice = budgetMatch ? Number(budgetMatch[1]) : Infinity;

  if (/\bprotein/i.test(q)) {
    const proteinMatches = inStock
      .map((p) => {
        const priceNum = Number(String(p.price || '').replace(/[^\d.]/g, '')) || 0;
        const nutri = NUTRITION_BY_ID[Number(p.id)] || {};
        const protein = Number(
          p.nutrition_per_100g?.protein_g ??
          p.nutrition_info?.protein_g ??
          p.protein_g ??
          nutri.protein_g ??
          0
        );
        return { p, priceNum, protein };
      })
      .filter((x) => x.priceNum <= maxPrice && x.protein > 0)
      .sort((a, b) => b.protein - a.protein)
      .slice(0, 4);

    if (proteinMatches.length) {
      const summary = proteinMatches
        .map((x) => `${x.p.name} (${x.protein}g/100g · ₹${x.priceNum})`)
        .join(', ');
      return {
        reply: `Top high-protein MANNEEDS items${maxPrice < Infinity ? ` under ₹${maxPrice}` : ''} (per 100g NABL lab report): ${summary}.`,
        productIds: proteinMatches.map((x) => Number(x.p.id)),
        links: [{ label: 'View NABL Lab Reports', href: '/reports' }]
      };
    }
  }

  const keywords = q
    .replace(/under\s*₹?\s*\d+/g, '')
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2 && !['best', 'good', 'for', 'the', 'and', 'with', 'show', 'want', 'need', 'some', 'find', 'product', 'products'].includes(w));

  const scored = inStock
    .map((p) => {
      const priceNum = Number(String(p.price || '').replace(/[^\d.]/g, '')) || 0;
      if (priceNum > maxPrice) return { p, score: -1 };
      const hay = [
        p.name,
        p.category,
        p.flavour,
        p.badge,
        p.desc,
        p.ingredients,
        p.purity_processing,
        p.storage_shelf_life,
        p.farm_origin,
        p.nutrition_info ? JSON.stringify(p.nutrition_info) : '',
        p.lab_report ? JSON.stringify(p.lab_report) : '',
        Array.isArray(p.variants) ? p.variants.map((v) => `${v.weight} ${v.price}`).join(' ') : ''
      ].filter(Boolean).join(' ').toLowerCase();
      let score = keywords.reduce((acc, kw) => acc + (hay.includes(kw) ? 3 : 0), 0);
      if (/tea|chai|darjeeling|ctc|green/.test(q) && /tea/i.test(p.category)) score += 4;
      if (/snack|chip|spicy|crunch/.test(q) && /snack|fruit/i.test(p.category)) score += 3;
      if (/powder|skin|hair|immunit|energy|digest|protein|iron/.test(q) && /powder/i.test(p.category)) score += 3;
      if (/honey|sweet|sugar/.test(q) && /honey|cand/i.test(p.category)) score += 3;
      return { p, score };
    })
    .filter((x) => x.score >= 0)
    .sort((a, b) => b.score - a.score);

  const picks = (scored.some((x) => x.score > 0) ? scored.filter((x) => x.score > 0) : scored)
    .slice(0, 3)
    .map((x) => Number(x.p.id));

  return {
    reply: picks.length
      ? `Here are the best in-stock MANNEEDS matches${maxPrice < Infinity ? ` under ₹${maxPrice}` : ''} — you can add any pack straight to your bag:`
      : 'I could not find an exact in-stock match under that filter. Try browsing our full pantry or adjusting your budget!',
    productIds: picks,
    links: [{ label: 'Browse All Products', href: '/#bestsellers' }]
  };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!checkAssistantRateLimit(req)) {
    return res.status(429).json({ error: 'Too many requests. Please wait a minute and try again.' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const message = String(body.message || '').trim().slice(0, 600);
    if (!message) return res.status(400).json({ error: 'Message is required' });

    // Cache live Supabase catalog (+ catalog_stock RPC) for 60s on warm instances to cut response latency
    let catalog = (_catalogCache.data && (Date.now() - _catalogCache.ts < CATALOG_CACHE_TTL_MS))
      ? _catalogCache.data
      : [];
    if (!catalog.length) try {
      const db = createClient(SUPABASE_URL, SUPABASE_KEY);
      const [{ data }, { data: stock }] = await Promise.all([
        db.from('products').select('*').order('id'),
        db.rpc('catalog_stock')
      ]);
      const availability = new Map();
      for (const row of stock || []) {
        const id = Number(row.id);
        let item = availability.get(id);
        if (!item) {
          item = { total: Number(row.product_available), packs: new Map() };
          availability.set(id, item);
        }
        item.packs.set(row.weight, Number(row.pack_available));
      }
      if (Array.isArray(data) && data.length) {
        catalog = data.map((p) => {
          const live = availability.get(Number(p.id));
          let variants = p.variants;
          if (typeof variants === 'string') {
            try { variants = JSON.parse(variants); } catch { variants = []; }
          }
          if (Array.isArray(variants) && live) {
            variants = variants.map((v) => {
              const packQty = live.packs.get(v.weight);
              return packQty != null ? { ...v, stock: packQty } : v;
            });
          }
          const stockQty = live ? live.total : p.stock_quantity;
          return {
            id: p.id,
            name: p.name,
            category: p.category,
            flavour: p.flavour,
            price: p.price,
            originalPrice: p.original_price,
            discount: p.discount,
            rating: p.rating,
            badge: p.badge,
            inStock: p.in_stock !== false && Number(stockQty ?? 0) > 0,
            stockQuantity: stockQty,
            variants,
            desc: p.description,
            ingredients: p.ingredients,
            purity_processing: p.purity_processing,
            storage_shelf_life: p.storage_shelf_life,
            farm_origin: p.farm_origin,
            nutrition_info: p.nutrition_info,
            lab_report: p.lab_report
          };
        });
        _catalogCache = { data: catalog, ts: Date.now() };
      }
    } catch {
      // Fall back to client-supplied catalog below
    }
    if (!catalog.length && Array.isArray(body.catalog)) {
      catalog = body.catalog;
    }

    const isGreeting = /^(hi+|hello+|hey+|namaste|hola|yo+|sup|good\s*(morning|afternoon|evening))[\s!.,?]*$/i.test(message);

    // Instant <10ms greeting reply (avoids wasting 8-15s on free LLM reasoning for "hi")
    if (isGreeting) {
      return res.status(200).json({
        reply: 'Hi there! Welcome to MANNEEDS. Ask me about our oil-free snacks, raw honey, botanical powders, teas, NABL lab reports, or wholesale partnerships.',
        productIds: [],
        links: [{ label: 'Browse All Products', href: '/#bestsellers' }],
        mode: 'instant'
      });
    }

    // Compact token-efficient representation of ALL products (no repeated boilerplate lab metadata)
    const compactCatalog = catalog.map((p) => {
      const nutri = NUTRITION_BY_ID[Number(p.id)] || {};
      const ni = p.nutrition_info && typeof p.nutrition_info === 'object' ? p.nutrition_info : {};
      const protein = ni.protein_g ?? nutri.protein_g;
      const kcal = ni.energy_kcal ?? nutri.energy_kcal;
      const fibre = ni.dietary_fibre_g;
      const carbs = ni.carbohydrates_g;
      const fat = ni.total_fat_g;
      const packs = Array.isArray(p.variants) && p.variants.length
        ? p.variants.map((v) => `${v.weight}:${v.price}${v.stock != null ? `(${v.stock})` : ''}`).join(',')
        : p.price;
      return {
        id: p.id,
        name: p.name,
        cat: p.category,
        price: p.price,
        packs,
        inStock: p.inStock !== false,
        ...(protein != null ? { prot: protein } : {}),
        ...(kcal != null ? { kcal } : {}),
        ...(carbs != null ? { carbs } : {}),
        ...(fat != null ? { fat } : {}),
        ...(fibre != null ? { fibre } : {}),
        ...(p.ingredients ? { ing: p.ingredients } : {}),
        ...(p.lab_report?.nabl_cert ? { nabl: p.lab_report.report_no || p.lab_report.nabl_cert } : {}),
        ...(p.desc ? { desc: String(p.desc).slice(0, 90) } : {})
      };
    });

    const history = Array.isArray(body.history)
      ? body.history.slice(-6).map((h) => ({
          role: h?.role === 'assistant' ? 'assistant' : 'user',
          text: String(h?.text || '').slice(0, 300)
        }))
      : [];
    const promptText = [
      SYSTEM_RULES,
      `CATALOG: ${JSON.stringify(compactCatalog)}`,
      history.length ? `RECENT CHAT: ${JSON.stringify(history)}` : '',
      `CUSTOMER QUESTION: ${message}`
    ].filter(Boolean).join('\n\n');

    const validIds = new Set(catalog.filter((p) => p.inStock !== false).map((p) => Number(p.id)));
    const normalizeOutput = (rawText, mode) => {
      const text = String(rawText || '').trim();
      if (!text) return null;
      try {
        const cleanJson = text.replace(/^```(?:json)?\s*|\s*```$/g, '').trim();
        const jsonMatch = cleanJson.match(/\{[\s\S]*\}/);
        const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : cleanJson);
        return {
          reply: String(parsed.reply || '').trim() || 'Here are my top picks for you:',
          productIds: Array.isArray(parsed.productIds)
            ? parsed.productIds.map(Number).filter((id) => validIds.has(id)).slice(0, 4)
            : [],
          links: Array.isArray(parsed.links)
            ? parsed.links.map(safeLink).filter(Boolean).slice(0, 2)
            : [],
          mode
        };
      } catch {
        return {
          reply: text,
          productIds: [],
          links: [],
          mode
        };
      }
    };

    let fallbackReason = 'no_api_key';

    // 1) Gemini Flash first when configured (fast ~1s structured JSON replies)
    const geminiKey = process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY_MANNEEDS;
    if (geminiKey) {
      const gCtrl = new AbortController();
      const gTimer = setTimeout(() => gCtrl.abort(), 5000);
      try {
        const geminiRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
          {
            method: 'POST',
            signal: gCtrl.signal,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: promptText }] }],
              generationConfig: {
                responseMimeType: 'application/json',
                temperature: 0,
                maxOutputTokens: 450,
                thinkingConfig: { thinkingBudget: 0 }
              }
            })
          }
        );

        if (geminiRes.ok) {
          const geminiJson = await geminiRes.json();
          const out = normalizeOutput(geminiJson?.candidates?.[0]?.content?.parts?.[0]?.text, 'gemini');
          if (out) return res.status(200).json({ ...out, model: 'gemini-2.5-flash' });
          fallbackReason = 'gemini_empty_response';
        } else {
          const gErr = await geminiRes.text().catch(() => '');
          fallbackReason = `gemini_http_${geminiRes.status}:${gErr.slice(0, 80)}`;
        }
      } catch {
        fallbackReason = 'gemini_timeout_or_err';
      } finally {
        clearTimeout(gTimer);
      }
    }

    // 2) Open-Source LLMs via Groq / OpenRouter / any OpenAI-compatible endpoint
    const openAiCompatible = process.env.GROQ_API_KEY
      ? {
          url: 'https://api.groq.com/openai/v1/chat/completions',
          key: process.env.GROQ_API_KEY,
          model: process.env.AI_MODEL || 'llama-3.3-70b-versatile',
          mode: 'groq-llama'
        }
      : process.env.OPENROUTER_API_KEY
        ? {
            url: 'https://openrouter.ai/api/v1/chat/completions',
            key: process.env.OPENROUTER_API_KEY,
            model: process.env.AI_MODEL || 'meta-llama/llama-3.3-70b-instruct:free',
            mode: 'openrouter'
          }
        : process.env.AI_API_KEY && process.env.AI_BASE_URL
          ? {
              url: `${process.env.AI_BASE_URL.replace(/\/+$/, '')}/chat/completions`,
              key: process.env.AI_API_KEY,
              model: process.env.AI_MODEL || 'llama-3.3-70b-instruct',
              mode: 'custom-oss'
            }
          : null;

    if (openAiCompatible) {
      // Go straight to configured model or openrouter/free (no wasted sequential retries on rate-limited models)
      const modelsToTry = openAiCompatible.mode === 'openrouter'
        ? (process.env.AI_MODEL ? [process.env.AI_MODEL, 'openrouter/free'] : ['openrouter/free'])
        : [openAiCompatible.model];

      for (const modelName of modelsToTry) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 4500);
        try {
          const ossRes = await fetch(openAiCompatible.url, {
            method: 'POST',
            signal: controller.signal,
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${openAiCompatible.key}`,
              ...(openAiCompatible.mode === 'openrouter'
                ? {
                    'HTTP-Referer': 'https://www.manneeds.in',
                    'X-Title': 'MANNEEDS Assistant'
                  }
                : {})
            },
            body: JSON.stringify({
              model: modelName,
              temperature: 0.35,
              max_tokens: 1800,
              ...(openAiCompatible.mode === 'openrouter' ? { reasoning: { exclude: true } } : {}),
              ...(openAiCompatible.mode === 'groq-llama' ? { response_format: { type: 'json_object' } } : {}),
              messages: [
                {
                  role: 'system',
                  content: isGreeting
                    ? SYSTEM_RULES
                    : `${SYSTEM_RULES}\n\nCATALOG: ${JSON.stringify(compactCatalog)}`
                },
                ...history.map((h) => ({ role: h.role === 'assistant' ? 'assistant' : 'user', content: h.text })),
                { role: 'user', content: message }
              ]
            })
          });
          if (ossRes.ok) {
            const ossJson = await ossRes.json();
            const choice = ossJson?.choices?.[0];
            const msgObj = choice?.message;
            const rawContent = msgObj?.content || msgObj?.text || '';
            const out = normalizeOutput(rawContent, openAiCompatible.mode);
            if (out) return res.status(200).json({ ...out, model: ossJson?.model || modelName });
            fallbackReason = `${modelName}:finish=${choice?.finish_reason || 'none'}:err=${ossJson?.error?.message || 'empty'}`;
          } else {
            const errBody = await ossRes.text().catch(() => '');
            fallbackReason = `${modelName}:http_${ossRes.status}:${errBody.slice(0, 80)}`;
          }
        } catch (e) {
          fallbackReason = `${modelName}:timeout_or_err`;
        } finally {
          clearTimeout(timer);
        }
      }
    }

    return res.status(200).json({ ...localFallbackAnswer(message, catalog), mode: 'local' });
  } catch (err) {
    console.error('assistant error', err?.name || 'Error');
    return res.status(500).json({ error: 'Assistant is temporarily unavailable.' });
  }
}
