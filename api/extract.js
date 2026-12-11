import { getSingleParam, isRecentlyFailed, markFailed } from './_lib/security.js';
import {
  verifyStreamableUrl,
  runAjaxEngine,
  runSnapSaveEngine,
  runEmbedEngine,
  runApifyEngine
} from './_lib/engines.js';

async function runAndVerify(enginePromise) {
  const result = await enginePromise;
  const first = result?.items?.[0];
  if (!first) throw new Error('Empty items');

  const primaryUrl = first.type === 'video' ? first.videoUrl : first.imageUrl;
  const isOk = await verifyStreamableUrl(primaryUrl);
  if (!isOk) throw new Error('Unstreamable CDN URL');

  return result;
}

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

  // 1. Race all free engines — first one with a VERIFIED streamable URL wins immediately
  try {
    const fastestVerified = await Promise.any([
      runAndVerify(runAjaxEngine('https://fastdl.to/api/ajaxSearch', targetUrl, shortcode, type)),
      runAndVerify(runAjaxEngine('https://savef.app/api/ajaxSearch', targetUrl, shortcode, type)),
      runAndVerify(runAjaxEngine('https://v3.saveinsta.app/api/ajaxSearch', targetUrl, shortcode, type)),
      runAndVerify(runAjaxEngine('https://snapinsta.to/api/ajaxSearch', targetUrl, shortcode, type)),
      runAndVerify(runSnapSaveEngine(targetUrl, shortcode, type)),
      runAndVerify(runEmbedEngine(shortcode, type))
    ]);
    return res.status(200).json(fastestVerified);
  } catch {
    // All free engines failed or returned dead links — fall through to Apify
  }

  // 2. Safety Net: Apify Free Tier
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