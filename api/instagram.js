// ============================================================================
// CONFIG & IN-MEMORY FAIL CACHE
// ============================================================================
const MAX_VIDEO_BYTES = 150 * 1024 * 1024; // 150 MB
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;  // 15 MB
const FAIL_CACHE_MS = 45 * 1000;           // 45 seconds
const failedShortcodeCache = new Map();

function getSingleParam(val) {
  if (Array.isArray(val)) return typeof val[0] === 'string' ? val[0] : '';
  return typeof val === 'string' ? val : '';
}

// ============================================================================
// SAFE URL VALIDATOR (Prevents SSRF without breaking rotating scraper CDNs)
// ============================================================================
function isSafeHttpUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

// ============================================================================
// SNAPSAVE / AJAX EVAL UNPACKER
// ============================================================================
function decodeSnapSaveEval(encodedHtml) {
  try {
    const match = encodedHtml.match(
      /\(\s*"([^"]+)"\s*,\s*(\d+)\s*,\s*"([^"]+)"\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/
    );
    if (!match) return null;

    const h = match[1];
    const n = match[3];
    const t = parseInt(match[4], 10);
    const e = parseInt(match[5], 10);

    const baseConvert = (d, eBase, fBase) => {
      const g = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ+/'.split('');
      const hArr = g.slice(0, eBase);
      const iArr = g.slice(0, fBase);
      let j = d
        .split('')
        .reverse()
        .reduce((a, b, c) => {
          const idx = hArr.indexOf(b);
          return idx !== -1 ? a + idx * Math.pow(eBase, c) : a;
        }, 0);
      let k = '';
      while (j > 0) {
        k = iArr[j % fBase] + k;
        j = (j - (j % fBase)) / fBase;
      }
      return k || '0';
    };

    let result = '';
    for (let i = 0, len = h.length; i < len; i++) {
      let s = '';
      while (i < len && h[i] !== n[e]) {
        s += h[i];
        i++;
      }
      for (let j = 0; j < n.length; j++) {
        s = s.replace(new RegExp(n[j], 'g'), j.toString());
      }
      const charCode = parseInt(baseConvert(s, e, 10), 10) - t;
      if (!isNaN(charCode) && charCode > 0) {
        result += String.fromCharCode(charCode);
      }
    }
    try {
      return decodeURIComponent(escape(result));
    } catch {
      return result;
    }
  } catch {
    return null;
  }
}

// ============================================================================
// STRICT MEDIA TYPE & QUALITY SCORING
// ============================================================================
function isDefinitelyImageLink(link, anchorText = '') {
  const label = (anchorText || '').toLowerCase();
  const u = (link || '').toLowerCase();

  if (
    label.includes('thumbnail') ||
    label.includes('cover') ||
    label.includes('poster') ||
    label.includes('download photo') ||
    label.includes('download image') ||
    label.includes('.jpg') ||
    label.includes('.jpeg') ||
    label.includes('.webp')
  ) {
    return true;
  }

  try {
    const parsed = new URL(link);
    const token = parsed.searchParams.get('token');
    if (token && token.split('.').length >= 2) {
      const payloadJson = Buffer.from(token.split('.')[1], 'base64url').toString('utf8');
      if (/"filename"\s*:\s*"[^"]+\.(jpg|jpeg|png|webp)"/i.test(payloadJson)) return true;
    }
  } catch {
    // ignore non-JWT URLs
  }

  if (/\.(jpg|jpeg|png|webp)(\?|$)/i.test(u) && !u.includes('.mp4')) {
    return true;
  }

  return false;
}

function isDefinitelyVideoLink(link, anchorText = '') {
  const label = (anchorText || '').toLowerCase();
  const u = (link || '').toLowerCase();

  if (
    label.includes('download video') ||
    label.includes('.mp4') ||
    label.includes('1080') ||
    label.includes('720')
  ) {
    return true;
  }

  try {
    const parsed = new URL(link);
    const token = parsed.searchParams.get('token');
    if (token && token.split('.').length >= 2) {
      const payloadJson = Buffer.from(token.split('.')[1], 'base64url').toString('utf8');
      if (/"filename"\s*:\s*"[^"]+\.mp4"/i.test(payloadJson)) return true;
    }
  } catch {
    // ignore non-JWT URLs
  }

  return /\.mp4(\?|$)/i.test(u) || u.includes('/t50.') || u.includes('/o1/v/t16/');
}

function inferMediaTypeFromUrl(url, anchorText = '', postType = 'reel') {
  if (postType === 'reel' || postType === 'tv') return 'video';
  if (isDefinitelyVideoLink(url, anchorText)) return 'video';
  if (isDefinitelyImageLink(url, anchorText)) return 'photo';

  const u = (url || '').toLowerCase();
  if ((u.includes('/t51.2885-15/') || u.includes('/t51.29350-15/')) && !u.includes('.mp4')) {
    return 'photo';
  }
  return 'video';
}

function scoreLinkQuality(link, anchorText = '') {
  const text = `${anchorText} ${link}`.toLowerCase();
  let score = 0;
  if (isDefinitelyVideoLink(link, anchorText)) score += 500;
  if (isDefinitelyImageLink(link, anchorText)) score -= 500;
  if (text.includes('1080')) score += 100;
  else if (text.includes('720')) score += 70;
  else if (text.includes('hd') || text.includes('high')) score += 60;
  if (text.includes('server 1')) score += 10;
  return score;
}

function parseDownloaderHtmlCards(html, decodeEscapes, postType = 'reel') {
  const items = [];
  const seenUrls = new Set();

  const cardBlocks = html.split(
    /<li[^>]*class=["'][^"']*download-box[^"']*["'][^>]*>|<div[^>]*class=["'][^"']*download-items[^"']*["'][^>]*>/i
  );
  const blocksToParse = cardBlocks.length > 1 ? cardBlocks.slice(1) : [html];

  for (const block of blocksToParse) {
    // Prefer real lazy-loaded image attributes and skip scraper placeholder/loader icons
    const dataSrcMatch = block.match(/<img[^>]+(?:data-src|data-lazy-src)=["'](https?:\/\/[^"']+)["']/i);
    const srcMatch = block.match(/<img[^>]+src=["'](https?:\/\/[^"']+)["']/i);
    const posterMatch = block.match(/poster=["'](https?:\/\/[^"']+)["']/i);
    const rawThumbCandidate = dataSrcMatch?.[1] || srcMatch?.[1] || posterMatch?.[1] || '';
    const thumb =
      rawThumbCandidate && !/(loader|loading|placeholder|blank|\.svg|\.gif)/i.test(rawThumbCandidate)
        ? decodeEscapes(rawThumbCandidate)
        : '';

    const linkMatches = [
      ...block.matchAll(/<a[^>]+href=["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)
    ];
    const validCardLinks = [];

    for (const m of linkMatches) {
      const link = decodeEscapes(m[1]);
      const anchorText = (m[2] || '').replace(/<[^>]+>/g, ' ').trim();

      const isMediaLink =
        link.includes('rapidcdn') ||
        link.includes('snapcdn') ||
        link.includes('cdninstagram') ||
        link.includes('fbcdn') ||
        link.includes('dl.snap') ||
        link.includes('token=');

      if (!isMediaLink || seenUrls.has(link)) continue;

      // For Reels/TV, strictly exclude thumbnail/cover image links
      if ((postType === 'reel' || postType === 'tv') && isDefinitelyImageLink(link, anchorText)) {
        continue;
      }

      seenUrls.add(link);
      validCardLinks.push({
        link,
        anchorText,
        score: scoreLinkQuality(link, anchorText)
      });
    }

    if (validCardLinks.length > 0) {
      validCardLinks.sort((a, b) => b.score - a.score);

      const primary = validCardLinks[0];
      const secondary = validCardLinks[1]?.link || primary.link;
      const mediaType =
        postType === 'reel' || postType === 'tv'
          ? 'video'
          : inferMediaTypeFromUrl(primary.link, primary.anchorText, postType);

      items.push({
        index: items.length,
        type: mediaType,
        videoUrl: mediaType === 'video' ? primary.link : null,
        imageUrl: mediaType === 'photo' ? primary.link : null,
        server2Url: secondary,
        thumbnail: thumb || (mediaType === 'photo' ? primary.link : ''),
        qualityLabel: primary.anchorText.includes('1080') ? '1080p HD' : 'Original HD',
        width: 1080,
        height: mediaType === 'photo' ? 1350 : 1920
      });

      if (postType === 'reel' || postType === 'tv') {
        return [items[0]];
      }
    }
  }

  return items;
}

function extractSidecarFromJsonText(rawText, postType) {
  try {
    const sidecarMatch = rawText.match(
      /"edge_sidecar_to_children"\s*:\s*(\{"edges"\s*:\s*\[[\s\S]*?\]\s*\})/
    );
    if (sidecarMatch && postType !== 'reel' && postType !== 'tv') {
      const parsed = JSON.parse(sidecarMatch[1]);
      if (Array.isArray(parsed.edges) && parsed.edges.length > 0) {
        return parsed.edges
          .map((edge, idx) => {
            const node = edge.node || {};
            const isVid = Boolean(node.is_video && node.video_url);
            const bestImage =
              node.display_resources?.[node.display_resources.length - 1]?.src ||
              node.display_url ||
              '';
            const stream = isVid ? node.video_url : bestImage;
            if (!stream) return null;
            return {
              index: idx,
              type: isVid ? 'video' : 'photo',
              videoUrl: isVid ? stream : null,
              imageUrl: !isVid ? stream : null,
              server2Url: stream,
              thumbnail: bestImage,
              qualityLabel: 'Original HD',
              width: node.dimensions?.width || 1080,
              height: node.dimensions?.height || (isVid ? 1920 : 1350)
            };
          })
          .filter(Boolean);
      }
    }
  } catch {
    // Fall back to regex extraction
  }
  return null;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 5000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    clearTimeout(timer);
    return res;
  } catch (err) {
    clearTimeout(timer);
    throw err;
  }
}

// ============================================================================
// MAIN SERVERLESS HANDLER
// ============================================================================
export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const shortcode = getSingleParam(req.query.shortcode).trim();
  const rawType = getSingleParam(req.query.type).toLowerCase().trim();
  const type = rawType === 'p' || rawType === 'tv' || rawType === 'reel' ? rawType : 'reel';
  const downloadUrl = getSingleParam(req.query.downloadUrl).trim();
  const proxyImage = getSingleParam(req.query.proxyImage).trim();
  const filename = getSingleParam(req.query.filename).trim();

  // =========================================================================
  // MODE 0: STREAMING THUMBNAIL IMAGE PROXY (Supports octet-stream + Abort)
  // =========================================================================
  if (proxyImage) {
    if (!isSafeHttpUrl(proxyImage)) {
      return res.status(400).end();
    }
    let reader = null;
    try {
      const isMetaCdn = /(cdninstagram\.com|fbcdn\.net|instagram\.com)/i.test(proxyImage);
      const imgHeaders = {
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
        Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'
      };
      if (isMetaCdn) {
        imgHeaders.Referer = 'https://www.instagram.com/';
      }

      const imgRes = await fetchWithTimeout(
        proxyImage,
        {
          headers: imgHeaders,
          redirect: 'follow'
        },
        6000
      );

      if (!imgRes.ok || !imgRes.body) {
        return res.status(imgRes.status || 502).end();
      }

      const rawTypeHeader = (imgRes.headers.get('content-type') || '').toLowerCase();
      if (
        rawTypeHeader.includes('text/html') ||
        rawTypeHeader.includes('application/json') ||
        rawTypeHeader.includes('video/')
      ) {
        return res.status(502).end();
      }

      const declaredLen = parseInt(imgRes.headers.get('content-length') || '0', 10);
      if (declaredLen > MAX_IMAGE_BYTES) {
        return res.status(413).end();
      }

      res.setHeader('Content-Type', rawTypeHeader.startsWith('image/') ? rawTypeHeader : 'image/jpeg');
      res.setHeader('Cache-Control', 'public, s-maxage=86400, max-age=86400');

      reader = imgRes.body.getReader();
      let clientClosed = false;
      res.on('close', () => {
        clientClosed = true;
        if (reader) reader.cancel().catch(() => {});
      });

      res.status(200);
      let bytesSent = 0;
      while (!clientClosed) {
        const { done, value } = await reader.read();
        if (done) break;
        bytesSent += value.length;
        if (bytesSent > MAX_IMAGE_BYTES) {
          reader.cancel().catch(() => {});
          break;
        }
        res.write(Buffer.from(value));
      }
      return res.end();
    } catch {
      if (reader) reader.cancel().catch(() => {});
      if (!res.headersSent) return res.status(502).end();
      return res.end();
    }
  }

  // =========================================================================
  // MODE 1: STREAMING FILE DOWNLOAD PROXY (Instant + Smart CDN Headers + Cap)
  // =========================================================================
  if (downloadUrl) {
    if (!isSafeHttpUrl(downloadUrl)) {
      return res.status(400).json({ error: 'Invalid download URL' });
    }
    let reader = null;
    try {
      const isMetaCdn = /(cdninstagram\.com|fbcdn\.net|instagram\.com)/i.test(downloadUrl);
      const proxyHeaders = {
        'User-Agent':
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
        Accept: 'video/mp4,video/*,image/*,*/*;q=0.8'
      };
      if (isMetaCdn) {
        proxyHeaders.Referer = 'https://www.instagram.com/';
      }

      const response = await fetchWithTimeout(
        downloadUrl,
        {
          headers: proxyHeaders,
          redirect: 'follow'
        },
        15000
      );

      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      if (
        !response.ok ||
        !response.body ||
        contentType.includes('text/html') ||
        contentType.includes('application/json')
      ) {
        return res.status(502).json({ error: 'Upstream returned non-media response' });
      }

      const declaredLen = parseInt(response.headers.get('content-length') || '0', 10);
      if (declaredLen > MAX_VIDEO_BYTES) {
        return res.status(413).json({ error: 'File exceeds maximum allowed size' });
      }

      reader = response.body.getReader();
      const { done, value: firstChunk } = await reader.read();
      if (done || !firstChunk || firstChunk.length < 16) {
        reader.cancel().catch(() => {});
        return res.status(502).json({ error: 'Upstream returned empty file' });
      }

      const headBuf = Buffer.from(firstChunk);
      const headAscii = headBuf.subarray(0, 64).toString('utf8').trim().toLowerCase();
      if (headAscii.startsWith('<!doctype') || headAscii.startsWith('<html') || headAscii.startsWith('{')) {
        reader.cancel().catch(() => {});
        return res.status(502).json({ error: 'Upstream returned HTML/JSON instead of media' });
      }

      const isJpeg = headBuf[0] === 0xff && headBuf[1] === 0xd8 && headBuf[2] === 0xff;
      const isPng =
        headBuf[0] === 0x89 && headBuf[1] === 0x50 && headBuf[2] === 0x4e && headBuf[3] === 0x47;
      const isWebp =
        headBuf.subarray(0, 4).toString('ascii') === 'RIFF' &&
        headBuf.subarray(8, 12).toString('ascii') === 'WEBP';
      const isRealImage = isJpeg || isPng || isWebp || contentType.includes('image/');
      const hasMp4Header = headBuf.subarray(0, 32).includes(Buffer.from('ftyp'));

      const requestedVideo = /\.mp4$/i.test(filename);
      if (requestedVideo && (isRealImage || !hasMp4Header)) {
        reader.cancel().catch(() => {});
        return res.status(502).json({ error: 'Upstream returned poster image instead of MP4 video' });
      }

      if (!isRealImage && !hasMp4Header && !contentType.includes('video/')) {
        reader.cancel().catch(() => {});
        return res.status(502).json({ error: 'Invalid media binary header' });
      }

      const maxAllowedBytes = isRealImage ? MAX_IMAGE_BYTES : MAX_VIDEO_BYTES;
      const trueExt = isPng ? 'png' : isWebp ? 'webp' : isRealImage ? 'jpg' : 'mp4';
      const trueMime = isPng
        ? 'image/png'
        : isWebp
          ? 'image/webp'
          : isRealImage
            ? 'image/jpeg'
            : 'video/mp4';
      const baseName = (filename || 'Free_Instagram_Media')
        .replace(/\.(mp4|jpg|jpeg|png|webp)$/i, '')
        .replace(/[^a-zA-Z0-9._-]/g, '_');

      res.setHeader('Content-Type', trueMime);
      res.setHeader('Content-Disposition', `attachment; filename="${baseName}.${trueExt}"`);
      if (declaredLen > 0) res.setHeader('Content-Length', String(declaredLen));

      let clientClosed = false;
      res.on('close', () => {
        clientClosed = true;
        if (reader) reader.cancel().catch(() => {});
      });

      res.status(200);
      res.write(headBuf);
      let bytesSent = headBuf.length;

      while (!clientClosed) {
        const { done: chunkDone, value } = await reader.read();
        if (chunkDone) break;
        bytesSent += value.length;
        if (bytesSent > maxAllowedBytes) {
          reader.cancel().catch(() => {});
          break;
        }
        res.write(Buffer.from(value));
      }
      return res.end();
    } catch {
      if (reader) reader.cancel().catch(() => {});
      if (!res.headersSent) {
        return res.status(502).json({ error: 'Proxy stream failed' });
      }
      return res.end();
    }
  }

  // =========================================================================
  // MODE 2: PARALLEL MULTI-SERVER INSTAGRAM EXTRACTOR
  // =========================================================================
  if (!shortcode || !/^[A-Za-z0-9_-]{5,25}$/.test(shortcode)) {
    return res.status(400).json({
      error: 'Invalid Instagram link format. Please paste a valid public Reel, Post, or Carousel URL.'
    });
  }

  // Short-circuit repeated requests for recently failed/private links
  const cacheKey = `${type}:${shortcode}`;
  const failedAt = failedShortcodeCache.get(cacheKey);
  if (failedAt && Date.now() - failedAt < FAIL_CACHE_MS) {
    return res.status(404).json({
      error:
        'Unable to download this link. Please verify the URL is correct and the Instagram post or Reel is from a public account.'
    });
  }

  const decodeEscapes = (str) => {
    if (!str) return '';
    return str
      .replace(/\\u002F/gi, '/')
      .replace(/\\u0026/gi, '&')
      .replace(/\\u0025/gi, '%')
      .replace(/\\\//g, '/')
      .replace(/&amp;/g, '&');
  };

  const targetUrl = `https://www.instagram.com/${type === 'p' ? 'p' : 'reel'}/${shortcode}/`;

  // Engine A: AjaxSearch Race
  const runAjaxEndpoint = async (endpoint) => {
    const originUrl = new URL(endpoint).origin;
    const body = new URLSearchParams({ q: targetUrl, t: 'media', lang: 'en' });
    const ajaxRes = await fetchWithTimeout(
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

    if (!ajaxRes.ok) throw new Error('Ajax failed');
    const json = await ajaxRes.json();
    let rawHtml = json?.data || '';
    if (rawHtml.includes('eval(function')) {
      const unpacked = decodeSnapSaveEval(rawHtml);
      if (unpacked) rawHtml = unpacked;
    }

    const parsedItems = parseDownloaderHtmlCards(rawHtml, decodeEscapes, type);
    if (parsedItems.length === 0) throw new Error('No items');

    return {
      status: 'ok',
      shortcode,
      authorName: 'Instagram Media',
      authorHandle: 'instagram',
      authorAvatar: parsedItems[0].thumbnail || '',
      caption: `Instagram ${type.toUpperCase()} (#${shortcode})`,
      items: parsedItems
    };
  };

  // Engine B: SnapSave Action Unpacker
  const runSnapSave = async () => {
    const snapBody = new URLSearchParams({ url: targetUrl, lang: 'en' });
    const snapRes = await fetchWithTimeout(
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
        body: snapBody.toString()
      },
      5000
    );

    if (!snapRes.ok) throw new Error('SnapSave failed');
    const snapText = await snapRes.text();
    const unpacked = decodeSnapSaveEval(snapText) || snapText;
    const parsedItems = parseDownloaderHtmlCards(unpacked, decodeEscapes, type);
    if (parsedItems.length === 0) throw new Error('No items');

    return {
      status: 'ok',
      shortcode,
      authorName: 'Instagram Media',
      authorHandle: 'instagram',
      authorAvatar: parsedItems[0].thumbnail || '',
      caption: `Instagram ${type.toUpperCase()} (#${shortcode})`,
      items: parsedItems
    };
  };

  // Engine C: Instagram Embed Captioned Parser
  const runEmbedParser = async () => {
    const embedUrl = `https://www.instagram.com/p/${shortcode}/embed/captioned/`;
    const embedRes = await fetchWithTimeout(
      embedUrl,
      {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
        }
      },
      5000
    );

    if (!embedRes.ok) throw new Error('Embed failed');
    const html = await embedRes.text();

    const userMatch =
      html.match(/\\?"username\\?"\s*:\s*\\?"([^"\\]+)\\?"/) ||
      html.match(/class="UsernameText"[^>]*>([^<]+)</);
    const authorHandle = userMatch ? userMatch[1].trim() : 'instagram_creator';

    const unescapedHtml = html.replace(/\\"/g, '"').replace(/\\\//g, '/').replace(/\\u002F/gi, '/');
    const sidecarItems = extractSidecarFromJsonText(unescapedHtml, type);
    if (sidecarItems && sidecarItems.length > 0) {
      return {
        status: 'ok',
        shortcode,
        authorName: `@${authorHandle}`,
        authorHandle,
        authorAvatar: sidecarItems[0].thumbnail || '',
        caption: `Instagram CAROUSEL (#${shortcode})`,
        items: sidecarItems
      };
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

    const uniqueVideos = [...new Set(videos)].filter((u) => isSafeHttpUrl(u));
    const uniqueImages = [...new Set(images)].filter((u) => isSafeHttpUrl(u));

    if (type === 'reel' || type === 'tv') {
      if (uniqueVideos.length === 0) throw new Error('No reel video in embed');
      return {
        status: 'ok',
        shortcode,
        authorName: `@${authorHandle}`,
        authorHandle,
        authorAvatar: uniqueImages[0] || '',
        caption: `Instagram ${type.toUpperCase()} (#${shortcode})`,
        items: [
          {
            index: 0,
            type: 'video',
            videoUrl: uniqueVideos[0],
            server2Url: uniqueVideos[0],
            thumbnail: uniqueImages[0] || '',
            qualityLabel: 'Original HD',
            width: 1080,
            height: 1920
          }
        ]
      };
    }

    if (uniqueVideos.length > 0) {
      return {
        status: 'ok',
        shortcode,
        authorName: `@${authorHandle}`,
        authorHandle,
        authorAvatar: uniqueImages[0] || '',
        caption: `Instagram ${type.toUpperCase()} (#${shortcode})`,
        items: [
          {
            index: 0,
            type: 'video',
            videoUrl: uniqueVideos[0],
            server2Url: uniqueVideos[0],
            thumbnail: uniqueImages[0] || '',
            qualityLabel: 'Original HD',
            width: 1080,
            height: 1920
          }
        ]
      };
    }

    if (uniqueImages.length === 0) throw new Error('No media in embed');

    return {
      status: 'ok',
      shortcode,
      authorName: `@${authorHandle}`,
      authorHandle,
      authorAvatar: uniqueImages[0] || '',
      caption: `Instagram ${type.toUpperCase()} (#${shortcode})`,
      items: uniqueImages.map((img, i) => ({
        index: i,
        type: 'photo',
        imageUrl: img,
        server2Url: img,
        thumbnail: img,
        qualityLabel: 'Original HD',
        width: 1080,
        height: 1350
      }))
    };
  };

  try {
    const fastestResult = await Promise.any([
      runAjaxEndpoint('https://fastdl.to/api/ajaxSearch'),
      runAjaxEndpoint('https://savef.app/api/ajaxSearch'),
      runAjaxEndpoint('https://v3.saveinsta.app/api/ajaxSearch'),
      runSnapSave(),
      runEmbedParser()
    ]);

    res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
    return res.status(200).json(fastestResult);
  } catch {
    // Fallback: GraphQL API
    try {
      const pageRes = await fetchWithTimeout(
        `https://www.instagram.com/${type === 'p' ? 'p' : 'reel'}/${shortcode}/`,
        {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
          }
        },
        4500
      );

      const pageHtml = pageRes.ok ? await pageRes.text() : '';
      const setCookieHeader = pageRes.headers.get('set-cookie') || '';
      const csrfMatch =
        setCookieHeader.match(/csrftoken=([^;]+)/) || pageHtml.match(/"csrf_token":"([^"]+)"/);
      const csrfToken = csrfMatch ? csrfMatch[1] : 'missing';
      const lsdMatch =
        pageHtml.match(/\["LSD",\[\],\{"token":"([^"]+)"\}/) ||
        pageHtml.match(/name="lsd"\s+value="([^"]+)"/);
      const lsdToken = lsdMatch ? lsdMatch[1] : 'AVqbxe3J_YA';

      const gqlBody = new URLSearchParams({
        av: '0',
        __d: 'www',
        __user: '0',
        __a: '1',
        __req: '3',
        lsd: lsdToken,
        fb_api_caller_class: 'RelayModern',
        fb_api_req_friendly_name: 'PolarisPostActionLoadPostQueryQuery',
        variables: JSON.stringify({
          shortcode,
          fetch_comment_count: 2,
          fetch_related_profile_media_count: 0,
          parent_comment_count: 0,
          child_comment_count: 0,
          fetch_like_count: 10,
          fetch_tagged_user_count: null,
          fetch_preview_comment_count: 2,
          has_threaded_comments: true,
          hoisted_comment_id: null,
          hoisted_reply_id: null
        }),
        server_timestamps: 'true',
        doc_id: '10015901848480474'
      });

      const gqlRes = await fetchWithTimeout(
        'https://www.instagram.com/api/graphql',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
            'X-IG-App-ID': '936619743392459',
            'X-FB-Friendly-Name': 'PolarisPostActionLoadPostQueryQuery',
            'X-FB-LSD': lsdToken,
            'X-ASBD-ID': '129477',
            'X-CSRFToken': csrfToken,
            Cookie: `csrftoken=${csrfToken}`,
            Origin: 'https://www.instagram.com',
            Referer: `https://www.instagram.com/${type === 'p' ? 'p' : 'reel'}/${shortcode}/`
          },
          body: gqlBody.toString()
        },
        4500
      );

      if (gqlRes.ok) {
        const text = await gqlRes.text();
        const cleanJsonText = text.replace(/^for\s*\(\s*;\s*;\s*\)\s*;/, '');
        const gqlJson = JSON.parse(cleanJsonText);
        const media = gqlJson?.data?.xdt_shortcode_media || gqlJson?.data?.shortcode_media;

        if (media) {
          const sidecarEdges = media.edge_sidecar_to_children?.edges || [];
          let items = [];

          if (sidecarEdges.length > 0 && type !== 'reel' && type !== 'tv') {
            items = sidecarEdges.map((edge, idx) => {
              const node = edge.node || {};
              const isVid = Boolean(node.is_video && node.video_url);
              const bestImage =
                node.display_resources?.[node.display_resources.length - 1]?.src ||
                node.display_url ||
                '';
              const stream = isVid ? node.video_url : bestImage;
              return {
                index: idx,
                type: isVid ? 'video' : 'photo',
                videoUrl: isVid ? stream : null,
                imageUrl: !isVid ? stream : null,
                server2Url: stream,
                thumbnail: bestImage,
                qualityLabel: 'Original HD',
                width: node.dimensions?.width || 1080,
                height: node.dimensions?.height || (isVid ? 1920 : 1350)
              };
            });
          } else if (media.video_url || (media.display_url && type !== 'reel' && type !== 'tv')) {
            const isVid = Boolean(media.is_video && media.video_url);
            const bestImage =
              media.display_resources?.[media.display_resources.length - 1]?.src ||
              media.display_url ||
              '';
            const stream = isVid ? media.video_url : bestImage;
            items = [
              {
                index: 0,
                type: isVid ? 'video' : 'photo',
                videoUrl: isVid ? stream : null,
                imageUrl: !isVid ? stream : null,
                server2Url: stream,
                thumbnail: bestImage,
                qualityLabel: 'Original HD',
                width: media.dimensions?.width || 1080,
                height: media.dimensions?.height || (isVid ? 1920 : 1350)
              }
            ];
          }

          if (items.length > 0) {
            res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
            return res.status(200).json({
              status: 'ok',
              shortcode,
              authorName: media.owner?.full_name || `@${media.owner?.username || 'instagram'}`,
              authorHandle: media.owner?.username || 'instagram',
              authorAvatar: media.owner?.profile_pic_url || media.display_url || '',
              caption:
                media.edge_media_to_caption?.edges?.[0]?.node?.text ||
                `Instagram ${type.toUpperCase()} (#${shortcode})`,
              items
            });
          }
        }
      }
    } catch {
      // fall through
    }

    // Cache failed lookup for 45s (prevent memory bloat by capping map size)
    if (failedShortcodeCache.size > 500) failedShortcodeCache.clear();
    failedShortcodeCache.set(cacheKey, Date.now());

    return res.status(404).json({
      error:
        'Unable to download this link. Please verify the URL is correct and the Instagram post or Reel is from a public account.'
    });
  }
}