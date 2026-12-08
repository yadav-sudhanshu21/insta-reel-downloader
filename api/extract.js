import { getSingleParam, isRecentlyFailed, markFailed } from './_lib/security.js';
import {
  runRapidApiEngine,
  runAjaxEngine,
  runSnapSaveEngine,
  runEmbedEngine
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

  // 1. Try RapidAPI first if configured in Vercel Environment Variables
  if (process.env.RAPIDAPI_KEY) {
    try {
      const rapidResult = await runRapidApiEngine(targetUrl, shortcode, type);
      return res.status(200).json(rapidResult);
    } catch {
      // Fall through to free engines
    }
  }

  // 2. Race free extraction engines simultaneously
  try {
    const fastest = await Promise.any([
      runAjaxEngine('https://fastdl.to/api/ajaxSearch', targetUrl, shortcode, type),
      runAjaxEngine('https://savef.app/api/ajaxSearch', targetUrl, shortcode, type),
      runAjaxEngine('https://v3.saveinsta.app/api/ajaxSearch', targetUrl, shortcode, type),
      runSnapSaveEngine(targetUrl, shortcode, type),
      runEmbedEngine(shortcode, type)
    ]);
    return res.status(200).json(fastest);
  } catch {
    markFailed(cacheKey);
    return res.status(404).json({
      error: 'Unable to extract this link right now. Make sure the Instagram account is public.'
    });
  }
}