export default async function handler(req, res) {
  if (req.query.key !== 'sudhanshu2026') {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const host = req.headers.host || 'freeinstagramvideodownloader.com';
  const protocol = host.includes('localhost') ? 'http' : 'https';
  const testShortcode = 'C9x7v5yS123';

  try {
    const apiRes = await fetch(
      `${protocol}://${host}/api/instagram?shortcode=${testShortcode}&type=reel`
    );

    if (apiRes.status >= 500) {
      return res.status(503).json({ status: 'degraded' });
    }

    return res.status(200).json({
      status: 'healthy',
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    return res.status(500).json({ status: 'error' });
  }
}
