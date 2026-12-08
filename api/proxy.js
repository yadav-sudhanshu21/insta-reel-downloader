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

  const isMetaCdn = /(cdninstagram\.com|fbcdn\.net|instagram\.com)/i.test(url);
  const headers = {
    'User-Agent':
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
    Accept: mode === 'image' ? 'image/avif,image/webp,image/*,*/*;q=0.8' : 'video/mp4,video/*,image/*,*/*;q=0.8'
  };
  if (isMetaCdn) headers.Referer = 'https://www.instagram.com/';

  try {
    const upstream = await fetch(url, { headers, redirect: 'follow' });
    const contentType = (upstream.headers.get('content-type') || '').toLowerCase();

    if (!upstream.ok || !upstream.body || contentType.includes('text/html') || contentType.includes('application/json')) {
      return new Response(JSON.stringify({ error: 'Upstream returned non-media response' }), {
        status: 502,
        headers: { 'Content-Type': 'application/json' }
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