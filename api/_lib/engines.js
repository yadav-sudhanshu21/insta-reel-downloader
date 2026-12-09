import { fetchWithTimeout, isSafeHttpUrl } from './security.js';
import {
  decodeEscapes,
  decodeSnapSaveEval,
  parseDownloaderHtmlCards,
  extractSidecarFromJsonText
} from './parsers.js';

// Fast check to confirm the CDN actually serves media (not 403 / HTML / expired timestamp)
export async function verifyStreamableUrl(url) {
  if (!url || !isSafeHttpUrl(url)) return false;

  const baseHeaders = {
    'User-Agent':
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    Range: 'bytes=0-63'
  };

  try {
    let res = await fetchWithTimeout(url, { method: 'GET', headers: baseHeaders, redirect: 'follow' }, 3000);
    if (!res.ok && (res.status === 403 || res.status === 401)) {
      res.body?.cancel().catch(() => {});
      res = await fetchWithTimeout(
        url,
        { method: 'GET', headers: { ...baseHeaders, Referer: 'https://www.instagram.com/' }, redirect: 'follow' },
        3000
      );
    }

    const ct = (res.headers.get('content-type') || '').toLowerCase();
    res.body?.cancel().catch(() => {});

    if (!res.ok && res.status !== 206) return false;
    if (ct.includes('text/html') || ct.includes('application/json') || ct.includes('text/plain')) return false;
    return true;
  } catch {
    return false;
  }
}

// Engine 1: AjaxSearch Scrapers
export async function runAjaxEngine(endpoint, targetUrl, shortcode, type) {
  const originUrl = new URL(endpoint).origin;
  const body = new URLSearchParams({ q: targetUrl, t: 'media', lang: 'en' });
  const res = await fetchWithTimeout(
    endpoint,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: '*/*',
        Origin: originUrl,
        Referer: `${originUrl}/en`
      },
      body: body.toString()
    },
    6500
  );

  if (!res.ok) throw new Error('Ajax failed');
  const json = await res.json();
  let rawHtml = json?.data || '';
  if (rawHtml.includes('eval(function')) {
    rawHtml = decodeSnapSaveEval(rawHtml) || rawHtml;
  }

  const items = parseDownloaderHtmlCards(rawHtml, type);
  if (items.length === 0) throw new Error('No items');
  return { status: 'ok', source: originUrl, shortcode, authorHandle: 'instagram', items };
}

// Engine 2: SnapSave Unpacker
export async function runSnapSaveEngine(targetUrl, shortcode, type) {
  const res = await fetchWithTimeout(
    'https://snapsave.app/action.php?lang=en',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Origin: 'https://snapsave.app',
        Referer: 'https://snapsave.app/en'
      },
      body: new URLSearchParams({ url: targetUrl, lang: 'en' }).toString()
    },
    6500
  );

  if (!res.ok) throw new Error('SnapSave failed');
  const text = await res.text();
  const unpacked = decodeSnapSaveEval(text) || text;
  const items = parseDownloaderHtmlCards(unpacked, type);
  if (items.length === 0) throw new Error('No items');
  return { status: 'ok', source: 'snapsave', shortcode, authorHandle: 'instagram', items };
}

// Engine 3: Instagram Embed Captioned Parser
export async function runEmbedEngine(shortcode, type) {
  const res = await fetchWithTimeout(
    `https://www.instagram.com/p/${shortcode}/embed/captioned/`,
    {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
      }
    },
    6000
  );

  if (!res.ok) throw new Error('Embed failed');
  const html = await res.text();

  const userMatch =
    html.match(/\\?"username\\?"\s*:\s*\\?"([^"\\]+)\\?"/) ||
    html.match(/class="UsernameText"[^>]*>([^<]+)</);
  const authorHandle = userMatch ? userMatch[1].trim() : 'instagram';

  const unescapedHtml = decodeEscapes(html.replace(/\\"/g, '"'));
  const sidecarItems = extractSidecarFromJsonText(unescapedHtml, type);
  if (sidecarItems && sidecarItems.length > 0) {
    return { status: 'ok', source: 'embed', shortcode, authorHandle, items: sidecarItems };
  }

  const videos = [];
  const images = [];
  for (const m of html.matchAll(/\\?"video_url\\?"\s*:\s*\\?"((?:\\.|[^"\\])+)\\?"/g)) {
    videos.push(decodeEscapes(m[1]));
  }
  for (const m of html.matchAll(/\\?"display_url\\?"\s*:\s*\\?"((?:\\.|[^"\\])+)\\?"/g)) {
    images.push(decodeEscapes(m[1]));
  }
  for (const m of html.matchAll(/class="EmbeddedMediaImage"[^>]+src="([^"]+)"/g)) {
    images.push(decodeEscapes(m[1]));
  }

  const uniqueVideos = [...new Set(videos)].filter(isSafeHttpUrl);
  const uniqueImages = [...new Set(images)].filter(isSafeHttpUrl);

  if (type === 'reel' || type === 'tv' || uniqueVideos.length > 0) {
    if (uniqueVideos.length === 0) throw new Error('No video in embed');
    return {
      status: 'ok',
      source: 'embed',
      shortcode,
      authorHandle,
      items: [
        {
          index: 0,
          type: 'video',
          videoUrl: uniqueVideos[0],
          imageUrl: null,
          backupUrl: uniqueVideos[0],
          thumbnail: uniqueImages[0] || '',
          qualityLabel: 'Original HD'
        }
      ]
    };
  }

  if (uniqueImages.length === 0) throw new Error('No media in embed');
  return {
    status: 'ok',
    source: 'embed',
    shortcode,
    authorHandle,
    items: uniqueImages.map((img, i) => ({
      index: i,
      type: 'photo',
      videoUrl: null,
      imageUrl: img,
      backupUrl: img,
      thumbnail: img,
      qualityLabel: 'Original HD'
    }))
  };
}

// Engine 4 (Safety Net): Apify Free Tier ($5/mo free credit, no card) — only runs if all free engines fail
export async function runApifyEngine(targetUrl, shortcode, type) {
  const token = process.env.APIFY_TOKEN;
  if (!token) throw new Error('Apify not configured');

  const endpoint = `https://api.apify.com/v2/actors/apify~instagram-scraper/run-sync-get-dataset-items?token=${encodeURIComponent(token)}`;
  const res = await fetchWithTimeout(
    endpoint,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        directUrls: [targetUrl],
        resultsType: 'posts',
        resultsLimit: 1
      })
    },
    20000
  );

  if (!res.ok) throw new Error('Apify failed');
  const list = await res.json();
  const post = Array.isArray(list) ? list[0] : null;
  if (!post) throw new Error('Apify empty');

  const authorHandle = post.ownerUsername || 'instagram';
  const childPosts = Array.isArray(post.childPosts) ? post.childPosts : [];

  if (childPosts.length > 0 && type !== 'reel' && type !== 'tv') {
    const items = childPosts
      .map((child, idx) => {
        const isVid = Boolean(child.videoUrl);
        const stream = isVid ? child.videoUrl : child.displayUrl;
        if (!stream) return null;
        return {
          index: idx,
          type: isVid ? 'video' : 'photo',
          videoUrl: isVid ? stream : null,
          imageUrl: !isVid ? stream : null,
          backupUrl: stream,
          thumbnail: child.displayUrl || '',
          qualityLabel: 'Original HD'
        };
      })
      .filter(Boolean);

    if (items.length > 0) {
      return { status: 'ok', source: 'apify', shortcode, authorHandle, items };
    }
  }

  const isVid = Boolean(post.videoUrl);
  const stream = isVid ? post.videoUrl : post.displayUrl;
  if (!stream) throw new Error('Apify returned no media URL');

  return {
    status: 'ok',
    source: 'apify',
    shortcode,
    authorHandle,
    items: [
      {
        index: 0,
        type: isVid ? 'video' : 'photo',
        videoUrl: isVid ? stream : null,
        imageUrl: !isVid ? stream : null,
        backupUrl: stream,
        thumbnail: post.displayUrl || '',
        qualityLabel: 'Original HD'
      }
    ]
  };
}