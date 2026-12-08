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

export default async function handler(request) {
  const { searchParams } = new URL(request.url);
  const url = (searchParams.get('url') || '').trim();
  const mode = (searchParams.get('mode') || 'download').trim(); // 'download' | 'image'
  const filename = (searchParams.get('filename') || 'Free_Instagram_Media.mp4').trim();
  const isCheckOnly = searchParams.get('check') === '1';

  if (!url || !isSafeHttpUrl(url)) {
    return new Response(JSON.stringify({ error: 'Invalid URL' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' }
    });
  }

const baseHeaders = {
    'User-Agent':
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    Accept:
      mode === 'image' || /\.(jpg|jpeg|png|webp)$/i.test(filename)
        ? 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'
        : 'video/mp4,video/*,image/*,*/*;q=0.8'
  };

  try {
    // Try clean request first (no Referer); if CDN returns 403, retry with Instagram Referer
    let upstream = await fetch(url, { headers: baseHeaders, redirect: 'follow' });
    if (!upstream.ok && (upstream.status === 403 || upstream.status === 401)) {
      upstream = await fetch(url, {
        headers: { ...baseHeaders, Referer: 'https://www.instagram.com/' },
        redirect: 'follow'
      });
    }

    const reader = upstream.body.getReader();
    const { done, value: firstChunk } = await reader.read();
    if (done || !firstChunk || firstChunk.length < 16) {
      reader.cancel().catch(() => {});
      return new Response(JSON.stringify({ error: 'Empty upstream response' }), {
        status: 502,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const headText = new TextDecoder().decode(firstChunk.subarray(0, 64));
    const headTrimmed = headText.trim().toLowerCase();
    if (headTrimmed.startsWith('<!doctype') || headTrimmed.startsWith('<html') || headTrimmed.startsWith('{')) {
      reader.cancel().catch(() => {});
      return new Response(JSON.stringify({ error: 'Upstream returned HTML/JSON' }), {
        status: 502,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const isJpeg = firstChunk[0] === 0xff && firstChunk[1] === 0xd8 && firstChunk[2] === 0xff;
    const isPng = firstChunk[0] === 0x89 && firstChunk[1] === 0x50 && firstChunk[2] === 0x4e && firstChunk[3] === 0x47;
    const isWebp = headText.startsWith('RIFF') && headText.includes('WEBP');
    const isRealImage = isJpeg || isPng || isWebp || contentType.includes('image/');
    const hasMp4Header = headText.includes('ftyp');

    if (mode === 'download' && /\.mp4$/i.test(filename) && (isRealImage || !hasMp4Header)) {
      reader.cancel().catch(() => {});
      return new Response(JSON.stringify({ error: 'Upstream returned poster instead of MP4' }), {
        status: 502,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    if (isCheckOnly) {
      reader.cancel().catch(() => {});
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const trueExt = isPng ? 'png' : isWebp ? 'webp' : isRealImage ? 'jpg' : 'mp4';
    const trueMime = isPng ? 'image/png' : isWebp ? 'image/webp' : isRealImage ? 'image/jpeg' : 'video/mp4';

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
      'Cache-Control': mode === 'image' ? 'public, max-age=86400' : 'no-store'
    });

    if (mode === 'download') {
      const baseName = filename.replace(/\.(mp4|jpg|jpeg|png|webp)$/i, '').replace(/[^a-zA-Z0-9._-]/g, '_');
      outHeaders.set('Content-Disposition', `attachment; filename="${baseName}.${trueExt}"`);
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