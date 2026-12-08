export function buildImageProxyUrl(rawUrl) {
  if (!rawUrl || !rawUrl.startsWith('http')) return '';
  return `/api/proxy?mode=image&url=${encodeURIComponent(rawUrl)}`;
}

export async function extractInstagramMedia({ shortcode, type }) {
  const res = await fetch(
    `/api/extract?shortcode=${encodeURIComponent(shortcode)}&type=${encodeURIComponent(type)}`
  );

  const data = await res.json().catch(() => null);

  if (!res.ok || !data || data.status !== 'ok' || !Array.isArray(data.items) || data.items.length === 0) {
    throw new Error(
      data?.error || 'Could not extract this link. Make sure the Instagram post or Reel is public.'
    );
  }

  const rawItems = type === 'reel' || type === 'tv' ? [data.items[0]] : data.items;

  const mediaItems = rawItems.map((item, idx) => {
    const isVid = item.type === 'video';
    const primaryStream = isVid ? item.videoUrl : item.imageUrl;
    const backupStream = item.backupUrl || primaryStream;

    return {
      index: idx,
      id: `ig-${shortcode}-${idx}`,
      type: isVid ? 'video' : 'photo',
      thumbnail: item.thumbnail || (!isVid ? primaryStream : ''),
      previewUrl: primaryStream,
      downloadUrl: primaryStream,
      backupUrl: backupStream,
      qualityLabel: item.qualityLabel || (isVid ? 'VIDEO • MP4' : 'PHOTO • JPG')
    };
  });

  return {
    shortcode,
    postType: mediaItems.length > 1 ? 'CAROUSEL' : type.toUpperCase(),
    authorHandle: data.authorHandle || 'instagram',
    mediaItems
  };
}

export async function triggerVerifiedDownload(mediaItem, shortcode) {
  const isVideo = mediaItem.type === 'video';
  const ext = isVideo ? 'mp4' : 'jpg';
  const baseFilename = `Free_Instagram_Media_${shortcode || 'post'}_${(mediaItem.index ?? 0) + 1}`;
  const filename = `${baseFilename}.${ext}`;

  const candidates = [
    mediaItem.downloadUrl,
    mediaItem.backupUrl,
    !isVideo ? mediaItem.thumbnail : null
  ].filter((u, idx, arr) => u && arr.indexOf(u) === idx);

  for (const streamUrl of candidates) {
    const checkUrl = `/api/proxy?mode=download&check=1&url=${encodeURIComponent(
      streamUrl
    )}&filename=${encodeURIComponent(filename)}`;

    try {
      const checkRes = await fetch(checkUrl);
      if (checkRes.ok) {
        const downloadUrl = `/api/proxy?mode=download&url=${encodeURIComponent(
          streamUrl
        )}&filename=${encodeURIComponent(filename)}`;

        const a = document.createElement('a');
        a.href = downloadUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        return { ok: true };
      }
    } catch {
      continue;
    }
  }

  return {
    ok: false,
    error: 'Download stream expired or unavailable. Please paste the link again.'
  };
}