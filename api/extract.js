import { getSingleParam, isRecentlyFailed, markFailed } from './_lib/security.js';
import {
  verifyStreamableUrl,
  runAjaxEngine,
  runSnapSaveEngine,
  runEmbedEngine,
  runApifyEngine
} from './_lib/engines.js';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const shortcode = getSingleParam(req.query.shortcode);
  const rawType = getSingleParam(req.query.type).toLowerCase();
  const type = rawType === 'p' || rawType === 'tv' || rawType === 'reel' ? rawType : 'reel';

  if (!shortcode || !/^[A-Za-z0-9_-]{5,25}$/.test(shortcode)) {
    return res.status(400).json({
      error: 'Invalid Instagram link format. Please paste a public Reel, Post, or Carousel URL.'
    });
  }

  const cacheKey = `${type}:${shortcode}`;
  if (isRecentlyFailed(cacheKey)) {
    return res.status(404).json({
      error: 'Unable to extract this link. Please verify the post is public and try again.'
    });
  }

  const targetUrl = `https://www.instagram.com/${type === 'p' ? 'p' : 'reel'}/${shortcode}/`;

  // 1. Run all free engines in parallel and collect every succeeded result
  const settled = await Promise.allSettled([
    runAjaxEngine('https://fastdl.to/api/ajaxSearch', targetUrl, shortcode, type),
    runAjaxEngine('https://savef.app/api/ajaxSearch', targetUrl, shortcode, type),
    runAjaxEngine('https://v3.saveinsta.app/api/ajaxSearch', targetUrl, shortcode, type),
    runAjaxEngine('https://snapinsta.to/api/ajaxSearch', targetUrl, shortcode, type),
    runSnapSaveEngine(targetUrl, shortcode, type),
    runEmbedEngine(shortcode, type)
  ]);

  const candidates = settled
    .filter((r) => r.status === 'fulfilled' && r.value?.items?.length > 0)
    .map((r) => r.value);

  // 2. Pick the first candidate whose primary media URL passes a live CDN check
  if (candidates.length > 0) {
    const checks = await Promise.all(
      candidates.map(async (cand) => {
        const first = cand.items[0];
        const primaryUrl = first.type === 'video' ? first.videoUrl : first.imageUrl;
        const ok = await verifyStreamableUrl(primaryUrl);
        return ok ? cand : null;
      })
    );

    const verified = checks.find(Boolean);
    if (verified) {
      return res.status(200).json(verified);
    }

    // If none passed Range check (rare CDN quirk), still return first candidate if Apify isn't configured
    if (!process.env.APIFY_TOKEN) {
      return res.status(200).json(candidates[0]);
    }
  }

  // 3. Safety Net: Call Apify Free Tier ONLY when all free engines failed or returned dead links
  if (process.env.APIFY_TOKEN) {
    try {
      const apifyResult = await runApifyEngine(targetUrl, shortcode, type);
      return res.status(200).json(apifyResult);
    } catch {
      // fall through
    }
  }

  markFailed(cacheKey);
  return res.status(404).json({
    error: 'Unable to extract this link right now. Make sure the Instagram account is public.'
  });
}