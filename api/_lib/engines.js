import { fetchWithTimeout, isSafeHttpUrl } from './security.js';
import {
  decodeEscapes,
  decodeSnapSaveEval,
  parseDownloaderHtmlCards,
  extractSidecarFromJsonText
} from './parsers.js';

// Engine 0: Optional RapidAPI (Set RAPIDAPI_KEY & RAPIDAPI_HOST in Vercel Env for 99.9% uptime)
export async function runRapidApiEngine(targetUrl, shortcode, type) {
  const apiKey = process.env.RAPIDAPI_KEY;
  const apiHost = process.env.RAPIDAPI_HOST;
  const apiEndpoint = process.env.RAPIDAPI_ENDPOINT;
  if (!apiKey || !apiHost || !apiEndpoint) throw new Error('RapidAPI not configured');

  const url = `${apiEndpoint}?url=${encodeURIComponent(targetUrl)}`;
  const res = await fetchWithTimeout(
    url,
    {
      headers: {
        'x-rapidapi-key': apiKey,
        'x-rapidapi-host': apiHost
      }
    },
    6000
  );
  if (!res.ok) throw new Error('RapidAPI failed');
  const data = await res.json();

  // Normalizes common RapidAPI Instagram downloader response shapes
  const rawList = Array.isArray(data) ? data : data.media || data.items || data.data || [];
  if (!Array.isArray(rawList) || rawList.length === 0) throw new Error('RapidAPI empty');

  const items = rawList
    .map((entry, idx) => {
      const videoUrl = entry.video || entry.video_url || (entry.type === 'video' ? entry.url : null);
      const imageUrl = entry.image || entry.image_url || (!videoUrl ? entry.url : null);
      const isVid = Boolean(videoUrl);
      if (!videoUrl && !imageUrl) return null;
      return {
        index: idx,
        type: isVid ? 'video' : 'photo',
        videoUrl: isVid ? videoUrl : null,
        imageUrl: !isVid ? imageUrl : null,
        backupUrl: videoUrl || imageUrl,
        thumbnail: entry.thumbnail || entry.thumb || imageUrl || '',
        qualityLabel: 'Original HD'
      };
    })
    .filter(Boolean);

  if (items.length === 0) throw new Error('RapidAPI no valid items');
  return { status: 'ok', shortcode, authorHandle: 'instagram', items };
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
    5000
  );

  if (!res.ok) throw new Error('Ajax failed');
  const json = await res.json();
  let rawHtml = json?.data || '';
  if (rawHtml.includes('eval(function')) {
    rawHtml = decodeSnapSaveEval(rawHtml) || rawHtml;
  }

  const items = parseDownloaderHtmlCards(rawHtml, type);
  if (items.length === 0) throw new Error('No items');
  return { status: 'ok', shortcode, authorHandle: 'instagram', items };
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
    5000
  );

  if (!res.ok) throw new Error('SnapSave failed');
  const text = await res.text();
  const unpacked = decodeSnapSaveEval(text) || text;
  const items = parseDownloaderHtmlCards(unpacked, type);
  if (items.length === 0) throw new Error('No items');
  return { status: 'ok', shortcode, authorHandle: 'instagram', items };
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
    5000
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
    return { status: 'ok', shortcode, authorHandle, items: sidecarItems };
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

  if (type === 'reel' || type === 'tv') {
    if (uniqueVideos.length === 0) throw new Error('No reel video in embed');
    return {
      status: 'ok',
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

  if (uniqueVideos.length > 0) {
    return {
      status: 'ok',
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