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
  } catch (err) {
    return null;
  }
}

// Classify whether a FastDL / SnapSave / CDN URL is a Photo or Video
function inferMediaTypeFromUrl(url, anchorText = '') {
  const u = (url || '').toLowerCase();
  const label = (anchorText || '').toLowerCase();

  if (label.includes('download photo') || label.includes('download image') || label.includes('.jpg')) {
    return 'photo';
  }
  if (label.includes('download video') || label.includes('.mp4')) {
    return 'video';
  }

  // Decode SnapSave / RapidCDN JWT payload if present to inspect filename/mime
  try {
    const parsed = new URL(url);
    const token = parsed.searchParams.get('token');
    if (token && token.split('.').length >= 2) {
      const payloadJson = Buffer.from(token.split('.')[1], 'base64url').toString('utf8');
      if (/"filename"\s*:\s*"[^"]+\.(jpg|jpeg|png|webp)"/i.test(payloadJson)) return 'photo';
      if (/"filename"\s*:\s*"[^"]+\.mp4"/i.test(payloadJson)) return 'video';
    }
  } catch {
    // ignore non-JWT URLs
  }

  if (/\.(jpg|jpeg|png|webp)(\?|$)/i.test(u) || u.includes('/t51.2885-15/') || u.includes('/t51.29350-15/')) {
    if (!u.includes('.mp4') && !u.includes('/t50.')) return 'photo';
  }
  if (/\.mp4(\?|$)/i.test(u) || u.includes('/t50.') || u.includes('/o1/v/t16/')) {
    return 'video';
  }

  return 'video';
}

// Parse FastDL / SnapSave HTML into clean per-slide Photo & Video items
function parseDownloaderHtmlCards(html, decodeEscapes) {
  const items = [];
  const seenUrls = new Set();

  // Split by download cards if multiple <li> or .download-items blocks exist
  const cardBlocks = html.split(/<li[^>]*class=["'][^"']*download-box[^"']*["'][^>]*>|<div[^>]*class=["'][^"']*download-items[^"']*["'][^>]*>/i);
  const blocksToParse = cardBlocks.length > 1 ? cardBlocks.slice(1) : [html];

  for (const block of blocksToParse) {
    const thumbMatch = block.match(/<img[^>]+src=["'](https?:\/\/[^"']+)["']/i);
    const thumb = thumbMatch?.[1] ? decodeEscapes(thumbMatch[1]) : '';

    const linkMatches = [...block.matchAll(/<a[^>]+href=["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)];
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
      seenUrls.add(link);

      const mediaType = inferMediaTypeFromUrl(link, anchorText);
      items.push({
        index: items.length,
        type: mediaType,
        videoUrl: mediaType === 'video' ? link : null,
        imageUrl: mediaType === 'photo' ? link : null,
        server2Url: link,
        thumbnail: thumb || (mediaType === 'photo' ? link : ''),
        width: 1080,
        height: mediaType === 'photo' ? 1350 : 1920
      });

      // Inside a single card block, take only the primary highest-quality link
      if (cardBlocks.length > 1) break;
    }
  }

  return items;
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const { shortcode, type = 'reel', downloadUrl, proxyImage, filename } = req.query;

  // =========================================================================
  // MODE 0: THUMBNAIL IMAGE PROXY (Fixes Safari Cross-Origin Blank Posters)
  // =========================================================================
  if (proxyImage) {
    try {
      const imgRes = await fetch(proxyImage, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
          Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'
        }
      });

      if (!imgRes.ok) {
        return res.status(imgRes.status).end();
      }

      const contentType = imgRes.headers.get('content-type') || 'image/jpeg';
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');

      const buffer = Buffer.from(await imgRes.arrayBuffer());
      return res.status(200).send(buffer);
    } catch {
      return res.status(502).end();
    }
  }

  // =========================================================================
  // MODE 1: DIRECT FILE DOWNLOAD STREAM PROXY (/api/instagram?downloadUrl=...)
  // Auto-detects true JPEG/PNG/WebP vs MP4 binary headers (zero size limits)
  // =========================================================================
  if (downloadUrl) {
    try {
      const response = await fetch(downloadUrl, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
          Accept: 'video/mp4,video/*,image/*,*/*;q=0.8',
          Referer: 'https://www.instagram.com/'
        },
        redirect: 'follow'
      });

      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      if (!response.ok || contentType.includes('text/html') || contentType.includes('application/json')) {
        return res.status(502).json({ error: 'Upstream returned non-media response', fallbackUrl: downloadUrl });
      }

      const arrayBuffer = await response.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);

      const headAscii = buffer.subarray(0, 64).toString('utf8').trim().toLowerCase();
      if (headAscii.startsWith('<!doctype') || headAscii.startsWith('<html') || headAscii.startsWith('{')) {
        return res.status(502).json({ error: 'Upstream returned HTML/JSON instead of media', fallbackUrl: downloadUrl });
      }

      const isJpeg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
      const isPng =
        buffer.length >= 4 &&
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47;
      const isWebp =
        buffer.length >= 12 &&
        buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buffer.subarray(8, 12).toString('ascii') === 'WEBP';
      const isRealImage = isJpeg || isPng || isWebp || contentType.includes('image/');
      const hasMp4Header = buffer.subarray(0, 32).includes(Buffer.from('ftyp'));

      if (!isRealImage && !hasMp4Header && !contentType.includes('video/')) {
        return res.status(502).json({ error: 'Invalid media binary header', fallbackUrl: downloadUrl });
      }

      const trueExt = isPng ? 'png' : isWebp ? 'webp' : isRealImage ? 'jpg' : 'mp4';
      const trueMime = isPng ? 'image/png' : isWebp ? 'image/webp' : isRealImage ? 'image/jpeg' : 'video/mp4';
      const baseName = (filename || 'Free_Instagram_Media')
        .replace(/\.(mp4|jpg|jpeg|png|webp)$/i, '')
        .replace(/[^a-zA-Z0-9._-]/g, '_');
      const cleanName = `${baseName}.${trueExt}`;

      res.setHeader('Content-Type', trueMime);
      res.setHeader('X-Media-Ext', trueExt);
      res.setHeader('Content-Disposition', `attachment; filename="${cleanName}"`);
      res.setHeader('Content-Length', buffer.length);

      return res.status(200).send(buffer);
    } catch (err) {
      return res.status(502).json({ error: 'Proxy fetch failed', fallbackUrl: downloadUrl });
    }
  }

  // =========================================================================
  // MODE 2: MULTI-SERVER INSTAGRAM REEL, PHOTO & CAROUSEL EXTRACTOR
  // =========================================================================
  if (!shortcode) {
    return res.status(400).json({ error: 'Missing Instagram shortcode' });
  }

  const decodeEscapes = (str) => {
    if (!str) return '';
    return str
      .replace(/\\u0026/g, '&')
      .replace(/\\u0025/g, '%')
      .replace(/\\\//g, '/')
      .replace(/&amp;/g, '&');
  };

  const targetUrl = `https://www.instagram.com/${type === 'p' ? 'p' : 'reel'}/${shortcode}/`;

  try {
    // =====================================================================
    // SERVER ENGINE 1: FastDL / SaveF AjaxSearch API (Supports Carousels)
    // =====================================================================
    const ajaxEndpoints = [
      'https://fastdl.to/api/ajaxSearch',
      'https://savef.app/api/ajaxSearch',
      'https://v3.saveinsta.app/api/ajaxSearch'
    ];

    for (const endpoint of ajaxEndpoints) {
      try {
        const originUrl = new URL(endpoint).origin;
        const body = new URLSearchParams({
          q: targetUrl,
          t: 'media',
          lang: 'en'
        });

        const ajaxRes = await fetch(endpoint, {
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
        });

        if (ajaxRes.ok) {
          const json = await ajaxRes.json();
          let rawHtml = json?.data || '';
          if (rawHtml.includes('eval(function')) {
            const unpacked = decodeSnapSaveEval(rawHtml);
            if (unpacked) rawHtml = unpacked;
          }

          if (rawHtml && rawHtml.length > 50) {
            const parsedItems = parseDownloaderHtmlCards(rawHtml, decodeEscapes);
            if (parsedItems.length > 0) {
              return res.status(200).json({
                status: 'ok',
                shortcode,
                authorName: 'Instagram Media',
                authorHandle: 'instagram',
                authorAvatar: parsedItems[0].thumbnail || '',
                caption: `Instagram ${type.toUpperCase()} (#${shortcode})`,
                items: parsedItems
              });
            }
          }
        }
      } catch (e) {
        // Continue to next endpoint
      }
    }

    // =====================================================================
    // SERVER ENGINE 2: SnapSave Action Obfuscated Token Unpacker (Carousels)
    // =====================================================================
    try {
      const snapBody = new URLSearchParams({
        url: targetUrl,
        lang: 'en'
      });

      const snapRes = await fetch('https://snapsave.app/action.php?lang=en', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Origin: 'https://snapsave.app',
          Referer: 'https://snapsave.app/en'
        },
        body: snapBody.toString()
      });

      if (snapRes.ok) {
        const snapText = await snapRes.text();
        const unpacked = decodeSnapSaveEval(snapText) || snapText;
        const parsedItems = parseDownloaderHtmlCards(unpacked, decodeEscapes);

        if (parsedItems.length > 0) {
          return res.status(200).json({
            status: 'ok',
            shortcode,
            authorName: 'Instagram Media',
            authorHandle: 'instagram',
            authorAvatar: parsedItems[0].thumbnail || '',
            caption: `Instagram ${type.toUpperCase()} (#${shortcode})`,
            items: parsedItems
          });
        }
      }
    } catch (e) {
      // Continue to Engine 3
    }

    // =====================================================================
    // SERVER ENGINE 3: Authenticated CSRF + LSD Handshake -> GraphQL API
    // Extracts full multi-photo & mixed carousels (edge_sidecar_to_children)
    // =====================================================================
    try {
      const pageRes = await fetch(`https://www.instagram.com/${type === 'p' ? 'p' : 'reel'}/${shortcode}/`, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
        }
      });

      const pageHtml = pageRes.ok ? await pageRes.text() : '';
      const setCookieHeader = pageRes.headers.get('set-cookie') || '';
      const csrfMatch =
        setCookieHeader.match(/csrftoken=([^;]+)/) ||
        pageHtml.match(/"csrf_token":"([^"]+)"/);
      const csrfToken = csrfMatch ? csrfMatch[1] : 'missing';
      const lsdMatch =
        pageHtml.match(/\["LSD",\[\],\{"token":"([^"]+)"\}/) ||
        pageHtml.match(/name="lsd"\s+value="([^"]+)"/);
      const lsdToken = lsdMatch ? lsdMatch[1] : 'AVqbxe3J_YA';

      const docIds = ['10015901848480474', '8845758582119845'];

      for (const docId of docIds) {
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
          doc_id: docId
        });

        const gqlRes = await fetch('https://www.instagram.com/api/graphql', {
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
        });

        if (gqlRes.ok) {
          const text = await gqlRes.text();
          const cleanJsonText = text.replace(/^for\s*\(\s*;\s*;\s*\)\s*;/, '');
          const gqlJson = JSON.parse(cleanJsonText);
          const media =
            gqlJson?.data?.xdt_shortcode_media || gqlJson?.data?.shortcode_media;

          if (media) {
            const sidecarEdges = media.edge_sidecar_to_children?.edges || [];
            const carouselMedia = media.carousel_media || [];
            let items = [];

            if (sidecarEdges.length > 0) {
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
                  width: node.dimensions?.width || 1080,
                  height: node.dimensions?.height || (isVid ? 1920 : 1350)
                };
              });
            } else if (carouselMedia.length > 0) {
              items = carouselMedia.map((node, idx) => {
                const bestVid = node.video_versions?.[0]?.url || null;
                const bestImg = node.image_versions2?.candidates?.[0]?.url || '';
                const isVid = Boolean(bestVid);
                const stream = isVid ? bestVid : bestImg;
                return {
                  index: idx,
                  type: isVid ? 'video' : 'photo',
                  videoUrl: isVid ? stream : null,
                  imageUrl: !isVid ? stream : null,
                  server2Url: stream,
                  thumbnail: bestImg,
                  width: node.original_width || 1080,
                  height: node.original_height || (isVid ? 1920 : 1350)
                };
              });
            } else if (media.video_url || media.display_url) {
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
                  width: media.dimensions?.width || 1080,
                  height: media.dimensions?.height || (isVid ? 1920 : 1350)
                }
              ];
            }

            if (items.length > 0) {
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
      }
    } catch (e) {
      // Continue to Engine 4
    }

    // =====================================================================
    // SERVER ENGINE 4: Instagram Embed Captioned HTML Parser (Multi-Slide)
    // =====================================================================
    try {
      const embedUrl = `https://www.instagram.com/p/${shortcode}/embed/captioned/`;
      const embedRes = await fetch(embedUrl, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
        }
      });

      if (embedRes.ok) {
        const html = await embedRes.text();
        const videos = [];
        const images = [];

        for (const m of html.matchAll(/\\?"video_url\\?"\s*:\s*\\?"([^"\\]+)\\?"/g)) {
          videos.push(decodeEscapes(m[1]));
        }
        for (const m of html.matchAll(/"video_url"\s*:\s*"([^"]+)"/g)) {
          videos.push(decodeEscapes(m[1]));
        }
        for (const m of html.matchAll(/\\?"display_url\\?"\s*:\s*\\?"([^"\\]+)\\?"/g)) {
          images.push(decodeEscapes(m[1]));
        }
        for (const m of html.matchAll(/class="EmbeddedMediaImage"[^>]+src="([^"]+)"/g)) {
          images.push(decodeEscapes(m[1]));
        }

        const uniqueVideos = [...new Set(videos)].filter((u) => u.startsWith('http'));
        const uniqueImages = [...new Set(images)].filter((u) => u.startsWith('http'));

        if (uniqueVideos.length > 0 || uniqueImages.length > 0) {
          const userMatch =
            html.match(/\\?"username\\?"\s*:\s*\\?"([^"\\]+)\\?"/) ||
            html.match(/class="UsernameText"[^>]*>([^<]+)</);
          const authorHandle = userMatch ? userMatch[1].trim() : 'instagram_creator';

          const items =
            uniqueVideos.length > 0
              ? uniqueVideos.map((v, i) => ({
                  index: i,
                  type: 'video',
                  videoUrl: v,
                  server2Url: v,
                  thumbnail: uniqueImages[i] || uniqueImages[0] || '',
                  width: 1080,
                  height: 1920
                }))
              : uniqueImages.map((img, i) => ({
                  index: i,
                  type: 'photo',
                  imageUrl: img,
                  server2Url: img,
                  thumbnail: img,
                  width: 1080,
                  height: 1350
                }));

          return res.status(200).json({
            status: 'ok',
            shortcode,
            authorName: `@${authorHandle}`,
            authorHandle,
            authorAvatar: uniqueImages[0] || '',
            caption: `Instagram ${type.toUpperCase()} (#${shortcode})`,
            items
          });
        }
      }
    } catch (e) {
      // Continue to Engine 5
    }

    // =====================================================================
    // SERVER ENGINE 5: TelegramBot / DiscordBot Unfurl Proxies
    // =====================================================================
    const botProxies = [
      `https://kkinstagram.com/${type === 'p' ? 'p' : 'reel'}/${shortcode}`,
      `https://www.vxinstagram.com/${type === 'p' ? 'p' : 'reel'}/${shortcode}`,
      `https://www.instagramez.com/${type === 'p' ? 'p' : 'reel'}/${shortcode}`
    ];

    for (const botUrl of botProxies) {
      try {
        const botRes = await fetch(botUrl, {
          headers: { 'User-Agent': 'TelegramBot (like TwitterBot)' },
          redirect: 'follow'
        });

        if (botRes.ok) {
          const botHtml = await botRes.text();
          const ogVid =
            botHtml.match(/property="og:video(?::secure_url)?"\s+content="([^"]+)"/i) ||
            botHtml.match(/content="([^"]+)"\s+property="og:video(?::secure_url)?"/i) ||
            botHtml.match(/name="twitter:player:stream"\s+content="([^"]+)"/i);
          const ogImg =
            botHtml.match(/property="og:image"\s+content="([^"]+)"/i) ||
            botHtml.match(/content="([^"]+)"\s+property="og:image"/i);

          const rawVideo = ogVid?.[1] ? decodeEscapes(ogVid[1]) : null;
          const rawImage = ogImg?.[1] ? decodeEscapes(ogImg[1]) : null;

          if (rawVideo && rawVideo.startsWith('http')) {
            return res.status(200).json({
              status: 'ok',
              shortcode,
              authorName: 'Instagram Video',
              authorHandle: 'instagram',
              authorAvatar: rawImage || '',
              caption: `Instagram ${type.toUpperCase()} (#${shortcode})`,
              items: [
                {
                  index: 0,
                  type: 'video',
                  videoUrl: rawVideo,
                  server2Url: rawVideo,
                  thumbnail: rawImage || '',
                  width: 1080,
                  height: 1920
                }
              ]
            });
          }

          if (rawImage && rawImage.startsWith('http') && type === 'p') {
            return res.status(200).json({
              status: 'ok',
              shortcode,
              authorName: 'Instagram Photo',
              authorHandle: 'instagram',
              authorAvatar: rawImage,
              caption: `Instagram Photo (#${shortcode})`,
              items: [
                {
                  index: 0,
                  type: 'photo',
                  imageUrl: rawImage,
                  server2Url: rawImage,
                  thumbnail: rawImage,
                  width: 1080,
                  height: 1350
                }
              ]
            });
          }
        }
      } catch (e) {
        // next
      }
    }

    return res.status(404).json({
      error: 'Direct stream not found in anonymous mode'
    });
  } catch (error) {
    return res.status(500).json({ error: error.message || 'Server extraction error' });
  }
}
