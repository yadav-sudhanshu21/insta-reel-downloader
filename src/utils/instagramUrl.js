export function parseInstagramUrl(input) {
  if (!input || typeof input !== 'string') {
    return { valid: false, reason: 'Please paste an Instagram Reel, Post, or Carousel link.' };
  }

  const trimmed = input.trim();

  if (!/(instagram\.com|instagr\.am|vxinstagram\.com)/i.test(trimmed)) {
    return {
      valid: false,
      reason: 'Link is not correct. Please paste a valid Instagram URL (e.g., https://www.instagram.com/reel/...).'
    };
  }

  if (/instagram\.com\/stories\//i.test(trimmed)) {
    return {
      valid: false,
      reason: 'Instagram Stories are not supported. Please paste a public Reel, Post, or Carousel link.'
    };
  }

  if (/instagram\.com\/(?:direct|explore|accounts|reels\/?$)/i.test(trimmed)) {
    return {
      valid: false,
      reason: 'This is a general Instagram page, not a specific post or Reel. Open a post, copy its link, and paste it here.'
    };
  }

  const urlMatch = trimmed.match(
    /(https?:\/\/(?:www\.)?(?:instagram\.com|instagr\.am|vxinstagram\.com)\/[^\s]+)/i
  );
  const candidate = urlMatch ? urlMatch[1] : trimmed;

  const regex =
    /(?:https?:\/\/)?(?:www\.)?(?:instagram\.com|instagr\.am|vxinstagram\.com)\/(?:[A-Za-z0-9_.]+\/)?(reel|reels|p|tv)\/([A-Za-z0-9_-]{5,25})/i;
  const match = candidate.match(regex);

  if (!match) {
    return {
      valid: false,
      reason: 'Link is not correct or points to a profile page. Please paste a direct link to a Reel (/reel/), Post (/p/), or Video (/tv/).'
    };
  }

  const rawType = match[1].toLowerCase();
  const normalizedType = rawType === 'reels' ? 'reel' : rawType;

  return {
    valid: true,
    type: normalizedType,
    shortcode: match[2],
    cleanUrl: `https://www.instagram.com/${normalizedType}/${match[2]}/`
  };
}