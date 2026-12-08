import { isSafeHttpUrl } from './security.js';

export function decodeEscapes(str) {
  if (!str) return '';
  return str
    .replace(/\\+u002F/gi, '/')
    .replace(/\\+u0026/gi, '&')
    .replace(/\\+u0025/gi, '%')
    .replace(/\\+\//g, '/')
    .replace(/&amp;/g, '&')
    .replace(/\\+$/g, '');
}

export function decodeSnapSaveEval(encodedHtml) {
  try {
    const match = encodedHtml.match(
      /\(\s*"([^"]+)"\s*,\s*(\d+)\s*,\s*"([^"]+)"\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/
    );
    if (!match) return null;

    const [, h, , n, tStr, eStr] = match;
    const t = parseInt(tStr, 10);
    const e = parseInt(eStr, 10);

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

export function isDefinitelyImageLink(link, anchorText = '') {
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
    const token = new URL(link).searchParams.get('token');
    if (token && token.split('.').length >= 2) {
      const payload = Buffer.from(token.split('.')[1], 'base64url').toString('utf8');
      if (/"filename"\s*:\s*"[^"]+\.(jpg|jpeg|png|webp)"/i.test(payload)) return true;
    }
  } catch {
    // non-JWT
  }

  return /\.(jpg|jpeg|png|webp)(\?|$)/i.test(u) && !u.includes('.mp4');
}

export function isDefinitelyVideoLink(link, anchorText = '') {
  const label = (anchorText || '').toLowerCase();
  const u = (link || '').toLowerCase();

  if (label.includes('download video') || label.includes('.mp4') || label.includes('1080') || label.includes('720')) {
    return true;
  }

  try {
    const token = new URL(link).searchParams.get('token');
    if (token && token.split('.').length >= 2) {
      const payload = Buffer.from(token.split('.')[1], 'base64url').toString('utf8');
      if (/"filename"\s*:\s*"[^"]+\.mp4"/i.test(payload)) return true;
    }
  } catch {
    // non-JWT
  }

  return /\.mp4(\?|$)/i.test(u) || u.includes('/t50.') || u.includes('/o1/v/t16/');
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

export function parseDownloaderHtmlCards(html, postType = 'reel') {
  const items = [];
  const seenUrls = new Set();

  const cardBlocks = html.split(
    /<li[^>]*class=["'][^"']*download-box[^"']*["'][^>]*>|<div[^>]*class=["'][^"']*download-items[^"']*["'][^>]*>/i
  );
  const blocksToParse = cardBlocks.length > 1 ? cardBlocks.slice(1) : [html];

  for (const block of blocksToParse) {
    const dataSrc = block.match(/<img[^>]+(?:data-src|data-lazy-src)=["'](https?:\/\/[^"']+)["']/i);
    const src = block.match(/<img[^>]+src=["'](https?:\/\/[^"']+)["']/i);
    const poster = block.match(/poster=["'](https?:\/\/[^"']+)["']/i);
    const rawThumb = dataSrc?.[1] || src?.[1] || poster?.[1] || '';
    const thumb =
      rawThumb && !/(loader|loading|placeholder|blank|\.svg|\.gif)/i.test(rawThumb)
        ? decodeEscapes(rawThumb)
        : '';

    const linkMatches = [...block.matchAll(/<a[^>]+href=["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)];
    const validLinks = [];

    for (const m of linkMatches) {
      const link = decodeEscapes(m[1]);
      const anchorText = (m[2] || '').replace(/<[^>]+>/g, ' ').trim();

      const isMedia =
        link.includes('rapidcdn') ||
        link.includes('snapcdn') ||
        link.includes('cdninstagram') ||
        link.includes('fbcdn') ||
        link.includes('dl.snap') ||
        link.includes('token=');

      if (!isMedia || !isSafeHttpUrl(link) || seenUrls.has(link)) continue;
      if ((postType === 'reel' || postType === 'tv') && isDefinitelyImageLink(link, anchorText)) continue;

      seenUrls.add(link);
      validLinks.push({ link, anchorText, score: scoreLinkQuality(link, anchorText) });
    }

    if (validLinks.length > 0) {
      validLinks.sort((a, b) => b.score - a.score);
      const primary = validLinks[0];
      const secondary = validLinks[1]?.link || primary.link;
      const isVideo =
        postType === 'reel' ||
        postType === 'tv' ||
        isDefinitelyVideoLink(primary.link, primary.anchorText) ||
        !isDefinitelyImageLink(primary.link, primary.anchorText);

      items.push({
        index: items.length,
        type: isVideo ? 'video' : 'photo',
        videoUrl: isVideo ? primary.link : null,
        imageUrl: !isVideo ? primary.link : null,
        backupUrl: secondary,
        thumbnail: thumb || (!isVideo ? primary.link : ''),
        qualityLabel: primary.anchorText.includes('1080') ? '1080p HD' : 'Original HD'
      });

      if (postType === 'reel' || postType === 'tv') return [items[0]];
    }
  }

  return items;
}

export function extractSidecarFromJsonText(rawText, postType) {
  if (postType === 'reel' || postType === 'tv') return null;
  try {
    const match = rawText.match(/"edge_sidecar_to_children"\s*:\s*(\{"edges"\s*:\s*\[[\s\S]*?\]\s*\})/);
    if (!match) return null;
    const parsed = JSON.parse(match[1]);
    if (!Array.isArray(parsed.edges) || parsed.edges.length === 0) return null;

    return parsed.edges
      .map((edge, idx) => {
        const node = edge.node || {};
        const isVid = Boolean(node.is_video && node.video_url);
        const bestImg =
          node.display_resources?.[node.display_resources.length - 1]?.src || node.display_url || '';
        const stream = isVid ? node.video_url : bestImg;
        if (!stream || !isSafeHttpUrl(stream)) return null;
        return {
          index: idx,
          type: isVid ? 'video' : 'photo',
          videoUrl: isVid ? stream : null,
          imageUrl: !isVid ? stream : null,
          backupUrl: stream,
          thumbnail: bestImg,
          qualityLabel: 'Original HD'
        };
      })
      .filter(Boolean);
  } catch {
    return null;
  }
}