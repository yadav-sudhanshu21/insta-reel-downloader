async function runCheck(protocol, host, shortcode) {
  const apiRes = await fetch(
    `${protocol}://${host}/api/extract?shortcode=${shortcode}&type=reel`
  );
  if (!apiRes.ok) {
    return { ok: false, reason: `Extractor returned ${apiRes.status}` };
  }

  const data = await apiRes.json();
  const videoUrl = data?.items?.[0]?.videoUrl;
  if (!videoUrl) {
    return { ok: false, reason: 'No video stream returned' };
  }

  const proxyRes = await fetch(
    `${protocol}://${host}/api/proxy?mode=download&url=${encodeURIComponent(
      videoUrl
    )}&filename=healthcheck.mp4`
  );
  const contentType = (proxyRes.headers.get('content-type') || '').toLowerCase();
  proxyRes.body?.cancel().catch(() => {});

  if (!proxyRes.ok || !contentType.startsWith('video/')) {
    return {
      ok: false,
      reason: `Proxy failed (${proxyRes.status}, ${contentType || 'no content-type'})`
    };
  }

  return { ok: true, source: data.source || 'unknown' };
}

export default async function handler(req, res) {
  if (req.query.key !== 'sudhanshu2026') {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const host = req.headers.host || 'freeinstagramvideodownloader.com';
  const protocol = host.includes('localhost') ? 'http' : 'https';
  const testShortcode = req.query.shortcode || 'C6qAI2Wve7r';

  try {
    let check = await runCheck(protocol, host, testShortcode);
    if (!check.ok) {
      // Wait 1.5s and retry once before alerting UptimeRobot
      await new Promise((r) => setTimeout(r, 1500));
      check = await runCheck(protocol, host, testShortcode);
    }

    if (!check.ok) {
      return res.status(503).json({ status: 'down', reason: check.reason });
    }

    return res.status(200).json({
      status: 'healthy',
      source: check.source,
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    return res.status(503).json({ status: 'down', reason: err.message });
  }
}