export const config = {
  runtime: 'edge'
};

function isSafeHttpUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    return !(
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host.endsWith('.local')
    );
  } catch {
    return false;
  }
}

function extractOriginalFilename(upstreamHeaders, rawUrl, fallbackName, trueExt) {
  // 1. Use original filename from upstream Content-Disposition if present
  const disp = upstreamHeaders.get('content-disposition') || '';
  const dispMatch =
    disp.match(/filename\*=UTF-8''([^;\s]+)/i) || disp.match(/filename="?([^";\n]+)"?/i);
  if (dispMatch?.[1]) {
    try {
      const decoded = decodeURIComponent(dispMatch[1]).replace(/[^a-zA-Z0-9._-]/g, '_');
      if (decoded.length > 3) {
        return decoded.replace(/\.(mp4|jpg|jpeg|png|webp)$/i, '') + `.${trueExt}`;
      }
    } catch {
      // ignore
    }
  }

  // 2. Use original CDN path filename if it's a real media name (e.g. 46912345_n.mp4)
  try {
    const pathName = new URL(rawUrl).pathname.split('/').pop() || '';
    if (/\.(mp4|jpg|jpeg|png|webp)$/i.test(pathName) && pathName.length > 6) {
      return (
        pathName
          .replace(/[^a-zA-Z0-9._-]/g, '_')
          .replace(/\.(mp4|jpg|jpeg|png|webp)$/i, '') + `.${trueExt}`
      );
    }
  } catch {
    // ignore
  }

  // 3. Fallback to clean username_shortcode name
  const cleanFallback = (fallbackName || 'instagram_media')
    .replace(/\.(mp4|jpg|jpeg|png|webp)$/i, '')
    .replace(/[^a-zA-Z0-9._-]/g, '_');
  return `${cleanFallback}.${trueExt}`;
}

export default async function handler(request) {
  const { searchParams } = new URL(request.url);
  const url = (searchParams.get('url') || '').trim();
  const backup = (searchParams.get('backup') || '').trim();
  const mode = (searchParams.get('mode') || 'download').trim(); // 'download' | 'image'
  const filename = (searchParams.get('filename') || 'instagram_media.mp4').trim();

  const urlsToTry = [url, backup].filter(
    (u, i, arr) => u && isSafeHttpUrl(u) && arr.indexOf(u) === i
  );

  if (urlsToTry.length === 0) {
    return new Response(JSON.stringify({ error: 'Invalid URL' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  const baseHeaders = {
    'User-Agent':
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    'Accept-Encoding': 'identity', // Forces upstream CDN to send exact Content-Length
    Accept:
      mode === 'image' || /\.(jpg|jpeg|png|webp)$/i.test(filename)
        ? 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'
        : 'video/mp4,video/*,image/*,*/*;q=0.8'
  };

  try {
    let upstream = null;
    let winningUrl = urlsToTry[0];

    for (const candidateUrl of urlsToTry) {
      let res = await fetch(candidateUrl, { headers: baseHeaders, redirect: 'follow' });
      if (!res.ok && (res.status === 403 || res.status === 401)) {
        res.body?.cancel().catch(() => {});
        res = await fetch(candidateUrl, {
          headers: { ...baseHeaders, Referer: 'https://www.instagram.com/' },
          redirect: 'follow'
        });
      }

      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && res.body && !ct.includes('text/html') && !ct.includes('application/json')) {
        upstream = res;
        winningUrl = candidateUrl;
        break;
      }

      res.body?.cancel().catch(() => {});
    }

    if (!upstream) {
      return new Response(JSON.stringify({ error: 'Upstream returned non-media response' }), {
        status: 502,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
    const reader = upstream.body.getReader();
    const { done, value: firstChunk } = await reader.read();

    if (done || !firstChunk || firstChunk.length < 4) {
      reader.cancel().catch(() => {});
      return new Response(JSON.stringify({ error: 'Empty upstream response' }), {
        status: 502,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const headText = new TextDecoder().decode(firstChunk.subarray(0, 64));
    const headTrimmed = headText.trim().toLowerCase();
    if (
      headTrimmed.startsWith('<!doctype') ||
      headTrimmed.startsWith('<html') ||
      headTrimmed.startsWith('{')
    ) {
      reader.cancel().catch(() => {});
      return new Response(JSON.stringify({ error: 'Upstream returned HTML/JSON' }), {
        status: 502,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const isJpeg =
      firstChunk.length >= 3 &&
      firstChunk[0] === 0xff &&
      firstChunk[1] === 0xd8 &&
      firstChunk[2] === 0xff;
    const isPng =
      firstChunk.length >= 4 &&
      firstChunk[0] === 0x89 &&
      firstChunk[1] === 0x50 &&
      firstChunk[2] === 0x4e &&
      firstChunk[3] === 0x47;
    const isWebp = headText.startsWith('RIFF') && headText.includes('WEBP');
    const isRealImage = isJpeg || isPng || isWebp || contentType.includes('image/');

    if (mode === 'download' && /\.mp4$/i.test(filename) && isRealImage) {
      reader.cancel().catch(() => {});
      return new Response(JSON.stringify({ error: 'Upstream returned poster instead of MP4' }), {
        status: 502,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const trueExt = isPng ? 'png' : isWebp ? 'webp' : isRealImage ? 'jpg' : 'mp4';
    const trueMime = isPng
      ? 'image/png'
      : isWebp
      ? 'image/webp'
      : isRealImage
      ? 'image/jpeg'
      : 'video/mp4';

    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(firstChunk);
      },
      async pull(controller) {
        try {
          const { done: d, value } = await reader.read();
          if (d) controller.close();
          else controller.enqueue(value);
        } catch (err) {
          controller.error(err);
        }
      },
      cancel() {
        reader.cancel().catch(() => {});
      }
    });

    const outHeaders = new Headers({
      'Content-Type': trueMime,
      'Accept-Ranges': 'bytes',
      'Cache-Control': mode === 'image' ? 'public, max-age=86400' : 'no-store'
    });

    if (mode === 'download') {
      const finalName = extractOriginalFilename(upstream.headers, winningUrl, filename, trueExt);
      outHeaders.set('Content-Disposition', `attachment; filename="${finalName}"`);
    }

    const contentLength = upstream.headers.get('content-length');
    if (contentLength) outHeaders.set('Content-Length', contentLength);

    return new Response(stream, { status: 200, headers: outHeaders });
  } catch {
    return new Response(JSON.stringify({ error: 'Proxy failed' }), {
      status: 502,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}