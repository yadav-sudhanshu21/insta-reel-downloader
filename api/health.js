export default async function handler(req, res) {
  if (req.query.key !== 'sudhanshu2026') {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const host = req.headers.host || 'freeinstagramvideodownloader.com';
  const protocol = host.includes('localhost') ? 'http' : 'https';
  const testShortcode = req.query.shortcode || 'C6qAI2Wve7r';

  try {
    // 1. Verify extraction
    const apiRes = await fetch(
      `${protocol}://${host}/api/extract?shortcode=${testShortcode}&type=reel`
    );
    if (!apiRes.ok) {
      return res.status(503).json({ status: 'down', reason: `Extractor returned ${apiRes.status}` });
    }

    const data = await apiRes.json();
    const videoUrl = data?.items?.[0]?.videoUrl;
    if (!videoUrl) {
      return res.status(503).json({ status: 'down', reason: 'No video stream returned' });
    }

    // 2. Verify download proxy actually streams a valid MP4
    const proxyRes = await fetch(
      `${protocol}://${host}/api/proxy?mode=download&url=${encodeURIComponent(
        videoUrl
      )}&filename=healthcheck.mp4`
    );
    const contentType = (proxyRes.headers.get('content-type') || '').toLowerCase();
    proxyRes.body?.cancel().catch(() => {});

    if (!proxyRes.ok || !contentType.startsWith('video/')) {
      return res.status(503).json({
        status: 'down',
        reason: `Proxy failed (${proxyRes.status}, ${contentType || 'no content-type'})`
      });
    }

    return res.status(200).json({ status: 'healthy', timestamp: new Date().toISOString() });
  } catch (err) {
    return res.status(503).json({ status: 'down', reason: err.message });
  }
}