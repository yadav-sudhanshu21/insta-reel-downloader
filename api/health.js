export default async function handler(req, res) {
  if (req.query.key !== 'sudhanshu2026') {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const host = req.headers.host || 'freeinstagramvideodownloader.com';
  const protocol = host.includes('localhost') ? 'http' : 'https';
  const testShortcode = req.query.shortcode || 'C6qAI2Wve7r';

  try {
    const apiRes = await fetch(`${protocol}://${host}/api/extract?shortcode=${testShortcode}&type=reel`);
    if (!apiRes.ok) {
      return res.status(503).json({ status: 'down', reason: `Extractor returned ${apiRes.status}` });
    }
    const data = await apiRes.json();
    if (!data?.items?.length || !data.items[0].videoUrl) {
      return res.status(503).json({ status: 'down', reason: 'No video stream returned' });
    }

    return res.status(200).json({ status: 'healthy', timestamp: new Date().toISOString() });
  } catch (err) {
    return res.status(503).json({ status: 'down', reason: err.message });
  }
}