export const config = {
  runtime: 'edge'
};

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

export default async function handler(request) {
  const { searchParams } = new URL(request.url);
  const downloadUrl = (searchParams.get('downloadUrl') || '').trim();
  const filename = (searchParams.get('filename') || 'Free_Instagram_Media.mp4').trim();
  const isCheckOnly = searchParams.get('check') === '1';

  if (!downloadUrl || !isSafeHttpUrl(downloadUrl)) {
    return new Response(JSON.stringify({ error: 'Invalid download URL' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  const isMetaCdn = /(cdninstagram\.com|fbcdn\.net|instagram\.com)/i.test(downloadUrl);
  const upstreamHeaders = {
    'User-Agent':
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
    Accept: 'video/mp4,video/*,image/*,*/*;q=0.8'
  };
  if (isMetaCdn) {
    upstreamHeaders.Referer = 'https://www.instagram.com/';
  }

  try {
    const upstreamRes = await fetch(downloadUrl, {
      headers: upstreamHeaders,
      redirect: 'follow'
    });

    const contentType = (upstreamRes.headers.get('content-type') || '').toLowerCase();
    if (
      !upstreamRes.ok ||
      !upstreamRes.body ||
      contentType.includes('text/html') ||
      contentType.includes('application/json')
    ) {
      return new Response(JSON.stringify({ error: 'Upstream returned non-media response' }), {
        status: 502,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const reader = upstreamRes.body.getReader();
    const { done, value: firstChunk } = await reader.read();
    if (done || !firstChunk || firstChunk.length < 16) {
      reader.cancel().catch(() => {});
      return new Response(JSON.stringify({ error: 'Upstream returned empty file' }), {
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
    const hasMp4Header = headText.includes('ftyp');

    const requestedVideo = /\.mp4$/i.test(filename);
    if (requestedVideo && (isRealImage || !hasMp4Header)) {
      reader.cancel().catch(() => {});
      return new Response(JSON.stringify({ error: 'Upstream returned poster instead of MP4' }), {
        status: 502,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    if (!isRealImage && !hasMp4Header && !contentType.includes('video/')) {
      reader.cancel().catch(() => {});
      return new Response(JSON.stringify({ error: 'Invalid media binary header' }), {
        status: 502,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    // If frontend is only verifying the stream before downloading, cancel upstream & return 200
    if (isCheckOnly) {
      reader.cancel().catch(() => {});
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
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
    const baseName = filename
      .replace(/\.(mp4|jpg|jpeg|png|webp)$/i, '')
      .replace(/[^a-zA-Z0-9._-]/g, '_');

    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(firstChunk);
      },
      async pull(controller) {
        try {
          const { done: chunkDone, value } = await reader.read();
          if (chunkDone) {
            controller.close();
          } else {
            controller.enqueue(value);
          }
        } catch (err) {
          controller.error(err);
        }
      },
      cancel() {
        reader.cancel().catch(() => {});
      }
    });

    const responseHeaders = new Headers({
      'Content-Type': trueMime,
      'Content-Disposition': `attachment; filename="${baseName}.${trueExt}"`,
      'Cache-Control': 'no-store'
    });
    const contentLength = upstreamRes.headers.get('content-length');
    if (contentLength) {
      responseHeaders.set('Content-Length', contentLength);
    }

    return new Response(stream, {
      status: 200,
      headers: responseHeaders
    });
  } catch {
    return new Response(JSON.stringify({ error: 'Edge stream proxy failed' }), {
      status: 502,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}