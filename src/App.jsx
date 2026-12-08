
import React, { useState, useRef, useEffect } from 'react';
import {
  Download,
  Sparkles,
  AlertCircle,
  Loader2,
  ClipboardPaste,
  RotateCcw,
  ShieldCheck,
  ChevronDown,
  Smartphone,
  Monitor,
  CheckCircle2,
  Play,
  X
} from 'lucide-react';
 
// ============================================================================
// ISOLATED ADSTERRA BANNER COMPONENT (Prevents atOptions Global Collisions)
// ============================================================================
function AdsterraBanner({ adKey, width, height, scriptSrc }) {
  const srcDoc = `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      html, body { margin: 0; padding: 0; background: transparent; overflow: hidden; display: flex; justify-content: center; align-items: center; }
    </style>
  </head>
  <body>
    <script>
      atOptions = {
        'key' : '${adKey}',
        'format' : 'iframe',
        'height' : ${height},
        'width' : ${width},
        'params' : {}
      };
    </script>
    <script data-cfasync="false" src="${scriptSrc}"></script>
  </body>
</html>`;
 
  return (
    <div
      className="overflow-hidden rounded-xl flex items-center justify-center"
      style={{ width: `${width}px`, height: `${height}px`, maxWidth: '100%' }}
    >
      <iframe
        title={`ad-banner-${adKey}`}
        srcDoc={srcDoc}
        loading="lazy"
        width={width}
        height={height}
        scrolling="no"
        frameBorder="0"
        style={{ border: 'none', overflow: 'hidden', width: `${width}px`, height: `${height}px` }}
      />
    </div>
  );
}
 
// ==========================================
// INSTAGRAM URL PARSER & SHORTCODE EXTRACTOR
// ==========================================
function parseInstagramUrl(input) {
  if (!input || typeof input !== 'string') {
    return { valid: false, reason: 'Please paste an Instagram Reel, Post, or Carousel link.' };
  }
  const trimmed = input.trim();
 
  // Check if it's even a URL or Instagram domain
  if (!/(instagram\.com|instagr\.am|vxinstagram\.com)/i.test(trimmed)) {
    return {
      valid: false,
      reason: 'Link is not correct. Please paste a valid Instagram URL (e.g., https://www.instagram.com/reel/...).'
    };
  }
 
  // Catch non-downloadable Instagram links specifically
  if (/instagram\.com\/stories\//i.test(trimmed)) {
    return {
      valid: false,
      reason: 'Instagram Stories expire and require login, so they cannot be downloaded. Please paste a public Reel or Post link.'
    };
  }
  if (/instagram\.com\/(?:direct|explore|accounts|reels\/?$)/i.test(trimmed)) {
    return {
      valid: false,
      reason: 'This is a general Instagram page, not a specific post or Reel. Open a specific post, copy its link, and paste it here.'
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
      reason: 'Link is not correct or points to a profile page. Please paste a direct link to an Instagram Reel (/reel/), Post (/p/), or Video (/tv/).'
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
 
// ============================================================================
// SAFE THUMBNAIL + VIDEO PREVIEW PLAYER (Fixes Safari Black Screen)
// ============================================================================
function MediaPreviewPlayer({ mediaItem }) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [imgStage, setImgStage] = useState(0);
  const [videoFailed, setVideoFailed] = useState(false);
 
  const isPhoto = mediaItem.type === 'photo';
 
  const rawThumb = isPhoto
    ? mediaItem.thumbnail || mediaItem.previewUrl || ''
    : mediaItem.thumbnail || '';
 
  const proxiedThumb =
    rawThumb && rawThumb.startsWith('http')
      ? `/api/instagram?proxyImage=${encodeURIComponent(rawThumb)}`
      : '';
 
  const activeImgSrc =
    imgStage === 0
      ? rawThumb
      : imgStage === 1
        ? proxiedThumb
        : '';
 
  const handleImgError = () => {
    setImgStage((prev) => Math.min(prev + 1, 2));
  };
 
  // PHOTO MODE
  if (isPhoto) {
    return (
      <div className="w-full h-full relative flex items-center justify-center bg-[#162D1F] overflow-hidden">
        {activeImgSrc ? (
          <img
            key={activeImgSrc}
            src={activeImgSrc}
            alt="Instagram Photo Preview"
            referrerPolicy="no-referrer"
            loading="eager"
            onError={handleImgError}
            className="w-full h-full object-contain"
          />
        ) : (
          <div className="flex flex-col items-center justify-center text-[#E8DCC4]/80 p-4 text-center">
            <Sparkles className="w-7 h-7 text-[#8B5CF6] mb-2" />
            <span className="text-xs font-semibold">
              High-Res Photo Ready
            </span>
          </div>
        )}
 
        <span className="absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-md bg-black/75 text-[#E8DCC4] text-[10px] font-bold tracking-wider uppercase">
          PHOTO • JPG
        </span>
      </div>
    );
  }
 
  // VIDEO PLAYER MODE
  if (isPlaying && !videoFailed && mediaItem.previewUrl) {
    return (
      <video
        key={mediaItem.previewUrl}
        src={mediaItem.previewUrl}
        poster={activeImgSrc || undefined}
        referrerPolicy="no-referrer"
        controls
        autoPlay
        playsInline
        onError={() => {
          setVideoFailed(true);
          setIsPlaying(false);
        }}
        className="w-full h-full object-contain bg-black"
      />
    );
  }
 
  // VIDEO THUMBNAIL MODE
  return (
    <div
      onClick={() => {
        if (!videoFailed && mediaItem.previewUrl) {
          setIsPlaying(true);
        }
      }}
      className="w-full h-full relative flex items-center justify-center bg-[#162D1F] cursor-pointer group overflow-hidden"
    >
      {activeImgSrc ? (
        <img
          key={activeImgSrc}
          src={activeImgSrc}
          alt="Instagram Video Poster"
          referrerPolicy="no-referrer"
          loading="eager"
          onError={handleImgError}
          className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
        />
      ) : mediaItem.previewUrl && !videoFailed ? (
        <video
          src={`${mediaItem.previewUrl}#t=0.1`}
          referrerPolicy="no-referrer"
          preload="metadata"
          muted
          playsInline
          onError={() => setVideoFailed(true)}
          className="w-full h-full object-cover pointer-events-none"
        />
      ) : (
        <div className="flex flex-col items-center justify-center text-[#E8DCC4]/80 p-4 text-center">
          <Sparkles className="w-7 h-7 text-[#8B5CF6] mb-2" />
          <span className="text-xs font-semibold">
            Instagram HD Video Ready
          </span>
        </div>
      )}
 
      <div className="absolute inset-0 bg-black/25 group-hover:bg-black/35 transition flex items-center justify-center">
        <div className="w-14 h-14 rounded-full bg-[#8B5CF6] group-hover:bg-[#7c4dff] text-white flex items-center justify-center shadow-2xl transition-transform group-hover:scale-105">
          <Play className="w-6 h-6 fill-white ml-0.5" />
        </div>
      </div>
 
      <span className="absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-md bg-black/75 text-[#E8DCC4] text-[10px] font-bold tracking-wider uppercase">
        {mediaItem.qualityLabel || 'VIDEO • MP4'}
      </span>
    </div>
  );
}
 
const FAQ_ITEMS = [
  {
    q: 'Is Free Instagram Video Downloader completely free to use?',
    a: 'Yes, our tool is 100% free with no daily download limits, hidden subscriptions, or account registration required. You can save as many public Instagram Reels, videos, carousels, and photos as you want.'
  },
  {
    q: 'What video quality will be downloaded?',
    a: 'Our multi-server extraction engine automatically retrieves the highest original MP4 resolution uploaded by the creator (up to 1080p Full HD) with original audio and zero watermarks.'
  },
  {
    q: 'Does this tool work on iPhone (iOS), Android, and PC?',
    a: 'Yes! Free Instagram Video Downloader works directly inside Safari, Chrome, Brave, Edge, and Firefox on iPhone, iPad, Android phones, Mac, and Windows PCs without installing any app or browser extension.'
  },
  {
    q: 'Can I download Reels or videos from private Instagram accounts?',
    a: 'No. To respect user privacy and platform security, our tool only processes links from public Instagram accounts. Private or restricted posts cannot be accessed.'
  },
  {
    q: 'Where do my downloaded Instagram videos get saved?',
    a: 'All MP4 videos and JPG photos are saved directly into the "Downloads" folder on your computer or phone, and appear automatically in your mobile gallery or Files app.'
  },
  {
    q: 'Do you store copies of the Reels or links I download?',
    a: 'Never. We do not keep download history or store any user videos on our servers. Every file is streamed in real time directly to your device.'
  }
];
 
export default function App() {
  const [urlInput, setUrlInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [downloadingId, setDownloadingId] = useState(null);
  const [activeModal, setActiveModal] = useState(null);
  const [openFaqIndex, setOpenFaqIndex] = useState(0);
 
  const extractorRef = useRef(null);
  const resultSectionRef = useRef(null);
  const howItWorksRef = useRef(null);
  const inputRef = useRef(null);
 
  // Latest-request-wins guard + debounce timer for auto-submit
  const requestIdRef = useRef(0);
  const debounceRef = useRef(null);
 
  useEffect(() => {
    return () => clearTimeout(debounceRef.current);
  }, []);
 
  // Cancels any in-flight / pending extraction so it cannot repopulate the page
  const cancelPendingExtraction = () => {
    clearTimeout(debounceRef.current);
    requestIdRef.current += 1;
    setLoading(false);
  };
 
  // ==========================================
  // MULTI-SERVER INSTAGRAM EXTRACTION ENGINE
  // ==========================================
  const fetchLiveInstagramMedia = async (parsed) => {
    const { shortcode, type } = parsed;
 
    // ENGINE 1: own API route (with timeout so we can reach the fallback)
    const apiController = new AbortController();
    const apiTimer = setTimeout(() => apiController.abort(), 12000);
    try {
      const apiRes = await fetch(
        `/api/instagram?shortcode=${encodeURIComponent(shortcode)}&type=${encodeURIComponent(type)}`,
        { signal: apiController.signal }
      );
      clearTimeout(apiTimer);
      if (apiRes.ok) {
        const data = await apiRes.json();
        if (data && data.status === 'ok' && Array.isArray(data.items) && data.items.length > 0) {
          const rawItems = type === 'reel' || type === 'tv' ? [data.items[0]] : data.items;
          const mediaItems = rawItems.map((item, idx) => {
            const isVid = item.type === 'video';
            const primaryStream = isVid ? item.videoUrl : item.imageUrl;
            const secondaryStream = item.server2Url || primaryStream;
            return {
              index: idx,
              id: `ig-${shortcode}-${idx}`,
              type: isVid ? 'video' : 'photo',
              thumbnail: item.thumbnail || (!isVid ? primaryStream : ''),
              previewUrl: primaryStream,
              downloadUrl: secondaryStream || primaryStream,
              ext: isVid ? 'MP4' : 'JPG'
            };
          });
 
          return {
            shortcode,
            postType: mediaItems.length > 1 ? 'CAROUSEL' : type.toUpperCase(),
            authorHandle: data.authorHandle || 'instagram',
            mediaItems
          };
        }
      }
    } catch (e) {
      clearTimeout(apiTimer);
      // Continue to Engine 2
    }
 
    // ENGINE 2: public embed / mirror pages through CORS proxies
    const embedCaptionedUrl = `https://www.instagram.com/${type}/${shortcode}/embed/captioned/`;
    const kkUrl = `https://kkinstagram.com/${type}/${shortcode}`;
 
    const fetchTextWithTimeout = async (url, timeoutMs = 6500) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(url, { signal: controller.signal });
        clearTimeout(timer);
        if (!res.ok) return null;
        return await res.text();
      } catch (e) {
        clearTimeout(timer);
        return null;
      }
    };
 
    const responses = await Promise.allSettled([
      fetchTextWithTimeout(`https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(embedCaptionedUrl)}`),
      fetchTextWithTimeout(`https://api.allorigins.win/raw?url=${encodeURIComponent(embedCaptionedUrl)}`),
      fetchTextWithTimeout(`https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(kkUrl)}`)
    ]);
 
    const decodeEscapes = (str) =>
      str
        .replace(/\\u0026/g, '&')
        .replace(/\\u0025/g, '%')
        .replace(/\\\//g, '/')
        .replace(/&amp;/g, '&');
 
    let fallbackHandle = 'instagram';
 
    for (const r of responses) {
      if (r.status !== 'fulfilled' || !r.value) continue;
      const html = r.value;
      const videos = [];
      const images = [];
 
      for (const m of html.matchAll(/\\?"video_url\\?"\s*:\s*\\?"([^"\\]+)\\?"/g)) {
        videos.push(decodeEscapes(m[1]));
      }
      for (const m of html.matchAll(/"video_url"\s*:\s*"([^"]+)"/g)) {
        videos.push(decodeEscapes(m[1]));
      }
      const ogVideo =
        html.match(/property="og:video(?::secure_url)?"\s+content="([^"]+)"/i) ||
        html.match(/content="([^"]+)"\s+property="og:video(?::secure_url)?"/i);
      if (ogVideo?.[1]) videos.push(decodeEscapes(ogVideo[1]));
 
      for (const m of html.matchAll(/\\?"display_url\\?"\s*:\s*\\?"([^"\\]+)\\?"/g)) {
        images.push(decodeEscapes(m[1]));
      }
      const embedImgMatch = html.match(/class="EmbeddedMediaImage"[^>]+src="([^"]+)"/);
      if (embedImgMatch?.[1]) images.push(decodeEscapes(embedImgMatch[1]));
 
      const userMatch =
        html.match(/\\?"username\\?"\s*:\s*\\?"([^"\\]+)\\?"/) ||
        html.match(/class="UsernameText"[^>]*>([^<]+)</);
      if (userMatch) fallbackHandle = userMatch[1].trim();
 
      const uniqueVideos = [...new Set(videos)].filter((u) => u.startsWith('http'));
      const uniqueImages = [...new Set(images)].filter((u) => u.startsWith('http'));
 
      if (uniqueVideos.length > 0 || (type === 'p' && uniqueImages.length > 0)) {
        const isVid = uniqueVideos.length > 0;
        const primaryUrl = uniqueVideos[0] || uniqueImages[0];
        return {
          shortcode,
          postType: type.toUpperCase(),
          authorHandle: fallbackHandle,
          mediaItems: [
            {
              index: 0,
              id: `ig-${shortcode}-0`,
              type: isVid ? 'video' : 'photo',
              thumbnail: uniqueImages[0] || (!isVid ? primaryUrl : ''),
              previewUrl: primaryUrl,
              downloadUrl: uniqueVideos[1] || primaryUrl,
              ext: isVid ? 'MP4' : 'JPG'
            }
          ]
        };
      }
    }
 
    throw new Error(
      'Could not extract this link. Please make sure the Instagram Reel or post is public and try again.'
    );
  };
 
  const handleExtract = async (e, customUrl) => {
    if (e) e.preventDefault();
    clearTimeout(debounceRef.current);
    const targetUrl = (customUrl ?? urlInput).trim();
    setError('');
 
    const parsed = parseInstagramUrl(targetUrl);
    if (!parsed.valid) {
      requestIdRef.current += 1;
      setLoading(false);
      setResult(null);
      setError(parsed.reason);
      return;
    }
 
    const myId = ++requestIdRef.current; // latest request wins
    setLoading(true);
    try {
      const data = await fetchLiveInstagramMedia(parsed);
      if (myId !== requestIdRef.current) return;
      setResult(data);
      setTimeout(() => {
        resultSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 150);
    } catch (err) {
      if (myId !== requestIdRef.current) return;
      setResult(null);
      setError(
        err.message ||
          'Link is not correct or the post is private. Please check the URL and make sure the account is public.'
      );
    } finally {
      if (myId === requestIdRef.current) setLoading(false);
    }
  };
 
  const handleInputChange = (e) => {
    const val = e.target.value;
    setUrlInput(val);
    setError('');
    clearTimeout(debounceRef.current);
    if (parseInstagramUrl(val).valid) {
      // Debounce so half-typed or edited links don't fire partial requests
      debounceRef.current = setTimeout(() => handleExtract(null, val), 400);
    }
  };
 
  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setUrlInput(text);
        setError('');
        handleExtract(null, text);
      }
    } catch {
      inputRef.current?.focus();
    }
  };
 
  // ==========================================================
  // DIRECT STREAM DOWNLOAD HANDLER (SAFARI SAFE)
  // Returns a promise so "Download All" can run files one by one.
  // ==========================================================
const handleDownloadFile = async (mediaItem) => {
    const isVideo = mediaItem.type === 'video';
    const ext = isVideo ? 'mp4' : 'jpg';
    const baseFilename = `Free_Instagram_Media_${result?.shortcode || 'post'}_${(mediaItem.index ?? 0) + 1}`;
    const candidates = [
      mediaItem?.downloadUrl,
      mediaItem?.previewUrl,
      !isVideo ? mediaItem?.thumbnail : null
    ].filter((u, idx, arr) => u && arr.indexOf(u) === idx);

    if (candidates.length === 0) return;

    setDownloadingId(mediaItem.id);
    setError('');

    let validProxyUrl = null;

    // Preflight check: verify the stream is real MP4/JPG before triggering download
    for (const streamUrl of candidates) {
      const checkUrl = `/api/download?check=1&downloadUrl=${encodeURIComponent(
        streamUrl
      )}&filename=${encodeURIComponent(`${baseFilename}.${ext}`)}`;
      try {
        const res = await fetch(checkUrl);
        if (res.ok) {
          validProxyUrl = `/api/download?downloadUrl=${encodeURIComponent(
            streamUrl
          )}&filename=${encodeURIComponent(`${baseFilename}.${ext}`)}`;
          break;
        }
      } catch {
        continue;
      }
    }

    if (validProxyUrl) {
      const a = document.createElement('a');
      a.href = validProxyUrl;
      a.download = `${baseFilename}.${ext}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } else {
      // Vercel IP was blocked by the CDN — fall back to direct browser download (user's residential IP)
      const directUrl = candidates[0];
      const a = document.createElement('a');
      a.href = directUrl;
      a.download = `${baseFilename}.${ext}`;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }

    setTimeout(() => setDownloadingId(null), 1000);
  };
  return (
    <div className="min-h-screen bg-[#1F3D2B] text-[#E8DCC4] font-sans selection:bg-[#8B5CF6] selection:text-white overflow-x-hidden">
      {/* ================================================================= */}
      {/* HERO SECTION WITH FERNWOOD DOT MATRIX + SAND BEIGE HORIZON MIST   */}
      {/* ================================================================= */}
      <section className="relative min-h-[82vh] flex flex-col justify-between overflow-hidden">
        <div
          className="pointer-events-none absolute inset-0 opacity-25"
          style={{
            backgroundImage: 'radial-gradient(#E8DCC4 1.15px, transparent 1.15px)',
            backgroundSize: '20px 20px'
          }}
        />
 
        <div
          className="pointer-events-none absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[560px] h-[260px] rounded-full blur-[130px] opacity-20"
          style={{ background: '#8B5CF6' }}
        />
 
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-72"
          style={{
            background:
              'linear-gradient(to bottom, rgba(31, 61, 43, 0) 0%, rgba(139, 146, 118, 0.42) 52%, #E8DCC4 100%)'
          }}
        />
 
        {/* CLEAN TOP HEADER */}
        <header className="relative z-20 max-w-6xl w-full mx-auto px-6 pt-7 flex items-center justify-between">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              cancelPendingExtraction();
              setResult(null);
              setError('');
              setUrlInput('');
            }}
            className="flex items-center gap-2.5 text-[#E8DCC4] hover:opacity-90 transition"
          >
            <span className="w-7 h-7 rounded-full bg-[#E8DCC4]/15 border border-[#E8DCC4]/30 flex items-center justify-center">
              <Download className="w-3.5 h-3.5 text-[#8B5CF6]" />
            </span>
            <span className="font-bold tracking-tight text-lg text-[#E8DCC4]">
              Free Instagram Video Downloader
            </span>
          </a>
 
          <button
            type="button"
            onClick={handlePasteClipboard}
            className="px-4 py-2 rounded-full text-xs font-medium border border-[#E8DCC4]/30 bg-[#1F3D2B]/60 hover:border-[#8B5CF6] hover:bg-[#8B5CF6]/20 text-[#E8DCC4] transition flex items-center gap-1.5 cursor-pointer"
          >
            <ClipboardPaste className="w-3.5 h-3.5 text-[#8B5CF6]" />
            <span>Paste link</span>
          </button>
        </header>
 
        {/* CENTER HERO CONTENT */}
        <div
          ref={extractorRef}
          className="relative z-20 max-w-4xl w-full mx-auto px-6 pt-14 pb-28 text-center flex flex-col items-center"
        >
          <h1 className="text-4xl sm:text-6xl md:text-[64px] font-bold tracking-tight text-[#E8DCC4] leading-[1.08] max-w-3xl">
            Instagram Video Download
          </h1>
 
          <p className="mt-5 text-base sm:text-lg text-[#E8DCC4]/85 max-w-xl leading-relaxed font-normal">
            just paste the link and download in highest quality with one click
          </p>
 
          {/* AUTO-SUBMIT INPUT BAR */}
          <form
            onSubmit={(e) => handleExtract(e)}
            className={`mt-9 w-full max-w-2xl bg-[#162D1F]/95 backdrop-blur-md border ${
              error ? 'border-red-400' : 'border-[#E8DCC4]/25 focus-within:border-[#8B5CF6]'
            } rounded-full p-2 flex items-center shadow-2xl transition-all`}
          >
            <input
              ref={inputRef}
              type="text"
              value={urlInput}
              onChange={handleInputChange}
              placeholder="Paste Instagram link here..."
              className="w-full bg-transparent px-5 py-2.5 text-sm text-[#E8DCC4] placeholder-[#E8DCC4]/45 focus:outline-none"
            />
 
            {urlInput && (
              <button
                type="button"
                onClick={() => {
                  cancelPendingExtraction();
                  setUrlInput('');
                  setError('');
                  setResult(null);
                  inputRef.current?.focus();
                }}
                className="px-3 py-1.5 mr-1 rounded-full text-xs font-semibold text-[#E8DCC4]/75 hover:text-[#E8DCC4] hover:bg-[#E8DCC4]/10 transition cursor-pointer shrink-0"
              >
                Clear
              </button>
            )}
 
            {loading ? (
              <div className="shrink-0 px-6 py-3 rounded-full bg-[#8B5CF6] text-white font-semibold text-xs sm:text-sm flex items-center gap-2 shadow-md">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Loading...</span>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (urlInput.trim()) {
                    handleExtract(null, urlInput);
                  } else {
                    handlePasteClipboard();
                  }
                }}
                className="shrink-0 px-6 py-2.5 rounded-full bg-[#E8DCC4] hover:bg-white text-[#1F3D2B] transition flex items-center gap-2.5 shadow-md cursor-pointer"
              >
                <ClipboardPaste className="w-4 h-4 text-[#8B5CF6]" />
                <div className="text-left leading-tight">
                  <div className="font-bold text-xs sm:text-sm">
                    {urlInput.trim() ? 'Download' : 'Paste link'}
                  </div>
                  <div className="text-[10px] text-[#1F3D2B]/70 font-medium">auto-submit</div>
                </div>
              </button>
            )}
          </form>
 
          {error && (
            <div className="mt-5 max-w-xl w-full px-5 py-3 rounded-2xl bg-[#162D1F]/95 border border-[#8B5CF6]/60 text-[#E8DCC4] text-xs flex items-center justify-center gap-2.5 shadow-lg">
              <AlertCircle className="w-4 h-4 text-[#8B5CF6] shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>
 
        <div className="h-4" />
      </section>
 
      {/* ================================================================= */}
      {/* SAND BEIGE SURFACE SECTION: MEDIA CARD, AD SLOTS, SEO GUIDE & FAQ */}
      {/* ================================================================= */}
      <main className="bg-[#E8DCC4] text-[#1F3D2B] relative z-20 pb-24 pt-4">
        <div ref={resultSectionRef} className="max-w-5xl mx-auto px-6">
          {result && result.mediaItems?.length > 0 && (
            <div className="-mt-20 mb-14">
              {result.mediaItems.length > 1 && (
                <div className="mb-5 flex flex-wrap items-center justify-center gap-3">
                  <span className="px-4 py-1.5 rounded-full bg-[#1F3D2B] text-[#E8DCC4] text-xs font-bold border border-[#E8DCC4]/20 shadow-md">
                    Carousel Detected: {result.mediaItems.length} Items
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      for (const item of result.mediaItems) {
                        await handleDownloadFile(item);
                      }
                    }}
                    disabled={downloadingId !== null}
                    className="px-5 py-2 rounded-full bg-[#8B5CF6] hover:bg-[#7c4dff] text-white text-xs font-bold uppercase tracking-wider shadow-lg transition flex items-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download All ({result.mediaItems.length} Files)</span>
                  </button>
                </div>
              )}
              <div
                className={`grid gap-6 justify-center ${
                  result.mediaItems.length === 1
                    ? 'grid-cols-1 max-w-[380px] mx-auto'
                    : 'grid-cols-1 md:grid-cols-2 max-w-4xl mx-auto'
                }`}
              >
                {result.mediaItems.map((mediaItem, itemIdx) => (
                  <div
                    key={mediaItem.id}
                    className="w-full rounded-3xl bg-[#1F3D2B] text-[#E8DCC4] p-5 shadow-2xl border border-[#E8DCC4]/20 flex flex-col items-center"
                  >
                    {result.mediaItems.length > 1 && (
                      <div className="mb-3 self-start px-3 py-1 rounded-full bg-[#8B5CF6]/20 border border-[#8B5CF6]/40 text-xs font-semibold text-[#E8DCC4]">
                        Media #{itemIdx + 1} ({mediaItem.type.toUpperCase()})
                      </div>
                    )}
 
                    <div className="w-full rounded-2xl overflow-hidden bg-black border border-[#E8DCC4]/15 aspect-[9/14] max-h-[420px] relative flex items-center justify-center shadow-inner">
                      <MediaPreviewPlayer mediaItem={mediaItem} />
                    </div>
 
                    <div className="mt-4 w-full">
                      <button
                        type="button"
                        onClick={() => handleDownloadFile(mediaItem)}
                        disabled={downloadingId === mediaItem.id}
                        className="w-full py-3.5 px-5 rounded-xl bg-[#8B5CF6] hover:bg-[#7c4dff] text-white font-bold text-xs sm:text-sm tracking-wide uppercase transition flex items-center justify-center gap-2.5 shadow-lg cursor-pointer disabled:opacity-60"
                      >
                        {downloadingId === mediaItem.id ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>DOWNLOADING...</span>
                          </>
                        ) : (
                          <>
                            <Download className="w-4 h-4" />
                            <span>{mediaItem.type === 'photo' ? 'DOWNLOAD PHOTO' : 'DOWNLOAD VIDEO'}</span>
                          </>
                        )}
                      </button>
                    </div>
 
                    {/* 300x250 ADSTERRA BANNER INSIDE RESULT CARD (BELOW DOWNLOAD BUTTON) */}
                    {itemIdx === 0 && (
                      <div className="mt-4 pt-3 border-t border-[#E8DCC4]/10 w-full flex flex-col items-center">
                        <span className="text-[9px] uppercase tracking-widest text-[#E8DCC4]/40 mb-1.5">
                          Advertisement
                        </span>
                        <AdsterraBanner
                          adKey="d0653ff3810e47ac4b019da956724597"
                          width={300}
                          height={250}
                          scriptSrc="https://bellnewyork.org/22/d0653ff3810e47ac4b019da956724597"
                        />
                      </div>
                    )}
                  </div>
                ))}
              </div>
 
              <div className="mt-6 text-center">
                <button
                  type="button"
                  onClick={() => {
                    cancelPendingExtraction();
                    setResult(null);
                    setUrlInput('');
                    setError('');
                    extractorRef.current?.scrollIntoView({ behavior: 'smooth' });
                    setTimeout(() => inputRef.current?.focus(), 300);
                  }}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-[#1F3D2B] text-[#E8DCC4] text-xs font-semibold hover:bg-[#284d37] transition shadow-md cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-[#8B5CF6]" />
                  <span>Download Another Reel or Photo</span>
                </button>
              </div>
            </div>
          )}
 
          {/* TOP ADSTERRA LEADERBOARD (728x90 ON DESKTOP, 300x250 ON MOBILE) */}
          <div className="pt-2 pb-6 flex flex-col items-center">
            <span className="text-[10px] uppercase tracking-widest text-[#1F3D2B]/45 mb-2">
              Advertisement
            </span>
            <div className="hidden md:flex justify-center">
              <AdsterraBanner
                adKey="a9b7ff6e8cc0b3c29e34836b5476473a"
                width={728}
                height={90}
                scriptSrc="https://bellnewyork.org/22/a9b7ff6e8cc0b3c29e34836b5476473a"
              />
            </div>
            {/* Mobile slot is skipped while a result card is on screen, because the card
                already shows this same 300x250 unit (avoids two identical units at once). */}
            {!result && (
              <div className="flex md:hidden justify-center">
                <AdsterraBanner
                  adKey="d0653ff3810e47ac4b019da956724597"
                  width={300}
                  height={250}
                  scriptSrc="https://bellnewyork.org/22/d0653ff3810e47ac4b019da956724597"
                />
              </div>
            )}
          </div>
 
          {/* HOW IT WORKS — MINIMALIST 3-CARD GRID */}
          <div ref={howItWorksRef} className="pt-6">
            <div className="flex flex-col md:flex-row md:items-end justify-between mb-10 gap-4">
              <div>
                <span className="text-xs font-semibold uppercase tracking-widest text-[#8B5CF6]">
                  → Minimalist Workflow
                </span>
                <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#1F3D2B] mt-1">
                  Steps for Free Instagram Video Download.
                </h2>
              </div>
              <p className="text-sm text-[#1F3D2B]/75 max-w-md">
                Original quality without watermark. Save Reels, videos, carousels, and photos in highest resolution directly to your device.
              </p>
            </div>
 
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div className="p-7 rounded-3xl bg-[#1F3D2B] text-[#E8DCC4] flex flex-col justify-between shadow-lg">
                <div className="w-10 h-10 rounded-full bg-[#8B5CF6]/20 border border-[#8B5CF6]/40 flex items-center justify-center text-[#8B5CF6] font-bold text-sm mb-6">
                  01
                </div>
                <div>
                  <h3 className="text-lg font-bold text-[#E8DCC4]">Copy Link</h3>
                  <p className="text-xs text-[#E8DCC4]/75 mt-2 leading-relaxed">
                    Tap Share on any public Instagram Reel, video, or post and copy the link.
                  </p>
                </div>
              </div>
 
              <div className="p-7 rounded-3xl bg-[#1F3D2B] text-[#E8DCC4] flex flex-col justify-between shadow-lg">
                <div className="w-10 h-10 rounded-full bg-[#8B5CF6]/20 border border-[#8B5CF6]/40 flex items-center justify-center text-[#8B5CF6] font-bold text-sm mb-6">
                  02
                </div>
                <div>
                  <h3 className="text-lg font-bold text-[#E8DCC4]">Paste Link (Auto-Submit)</h3>
                  <p className="text-xs text-[#E8DCC4]/75 mt-2 leading-relaxed">
                    Paste the link in the box above. Videos and photos load automatically.
                  </p>
                </div>
              </div>
 
              <div className="p-7 rounded-3xl bg-[#1F3D2B] text-[#E8DCC4] flex flex-col justify-between shadow-lg">
                <div className="w-10 h-10 rounded-full bg-[#8B5CF6]/20 border border-[#8B5CF6]/40 flex items-center justify-center text-[#8B5CF6] font-bold text-sm mb-6">
                  03
                </div>
                <div>
                  <h3 className="text-lg font-bold text-[#E8DCC4]">One-Click Download</h3>
                  <p className="text-xs text-[#E8DCC4]/75 mt-2 leading-relaxed">
                    Tap the Download button to save the highest original quality MP4 or photo directly to your device.
                  </p>
                </div>
              </div>
            </div>
          </div>
 
          {/* SEO PLATFORM GUIDE SECTION */}
          <div className="pt-12 grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="p-7 rounded-3xl bg-[#1F3D2B] text-[#E8DCC4] shadow-lg space-y-4">
              <div className="flex items-center gap-2.5 text-[#8B5CF6]">
                <Smartphone className="w-5 h-5" />
                <span className="text-xs font-bold uppercase tracking-wider">Mobile Guide</span>
              </div>
              <h3 className="text-xl font-bold text-[#E8DCC4]">
                Download Instagram Reels on iPhone &amp; Android
              </h3>
              <p className="text-xs text-[#E8DCC4]/75 leading-relaxed">
                Instagram does not let you save other creators&apos; Reels directly to your phone camera roll without watermarks. With <strong>Free Instagram Video Downloader</strong>, open Instagram on your iPhone or Android phone, tap the <strong>Share</strong> icon on any public Reel, and choose <strong>Copy Link</strong>. Paste it into our box above and tap <strong>Download</strong> to save the clean MP4 straight to your device.
              </p>
              <ul className="space-y-2 pt-1 text-xs text-[#E8DCC4]/85">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#8B5CF6] shrink-0" />
                  <span>Full HD 1080p MP4 Reels with crisp original audio</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#8B5CF6] shrink-0" />
                  <span>Works directly in Safari and Chrome with zero apps needed</span>
                </li>
              </ul>
            </div>
 
            <div className="p-7 rounded-3xl bg-[#1F3D2B] text-[#E8DCC4] shadow-lg space-y-4">
              <div className="flex items-center gap-2.5 text-[#8B5CF6]">
                <Monitor className="w-5 h-5" />
                <span className="text-xs font-bold uppercase tracking-wider">Desktop &amp; Web Utility</span>
              </div>
              <h3 className="text-xl font-bold text-[#E8DCC4]">
                Why Use FreeInstagramVideoDownloader.com?
              </h3>
              <p className="text-xs text-[#E8DCC4]/75 leading-relaxed">
                Many online Reel savers compress video quality or bounce you across pop-up redirect pages. Our multi-server extraction engine resolves the highest bitrate MP4 and high-resolution JPG streams in milliseconds—with auto-submit on paste and direct server-side streaming so your file downloads cleanly in one tap.
              </p>
              <ul className="space-y-2 pt-1 text-xs text-[#E8DCC4]/85">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#8B5CF6] shrink-0" />
                  <span>Supports Reels, IGTV videos, single posts, and carousel slides</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#8B5CF6] shrink-0" />
                  <span>100% free, no watermark, and no Instagram login required</span>
                </li>
              </ul>
            </div>
          </div>
 
          {/* INTERACTIVE FAQ ACCORDION */}
          <div className="pt-14">
            <div className="mb-8">
              <span className="text-xs font-semibold uppercase tracking-widest text-[#8B5CF6]">
                → Help &amp; Support
              </span>
              <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#1F3D2B] mt-1">
                Frequently Asked Questions.
              </h2>
            </div>
 
            <div className="space-y-3">
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaqIndex === idx;
                return (
                  <div
                    key={idx}
                    className="rounded-2xl bg-[#1F3D2B] text-[#E8DCC4] border border-[#1F3D2B]/15 overflow-hidden shadow-md"
                  >
                    <button
                      type="button"
                      onClick={() => setOpenFaqIndex(isOpen ? -1 : idx)}
                      className="w-full px-6 py-4 text-left flex items-center justify-between gap-4 cursor-pointer hover:bg-[#264934] transition"
                    >
                      <span className="font-bold text-sm sm:text-base text-[#E8DCC4]">
                        {item.q}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-[#8B5CF6] shrink-0 transition-transform duration-200 ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div className="px-6 pb-5 pt-1 text-xs sm:text-sm text-[#E8DCC4]/75 leading-relaxed border-t border-[#E8DCC4]/10">
                        {item.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </main>
 
      {/* ================================================================= */}
      {/* PROFESSIONAL GLOBAL-BRAND FOOTER & LEGAL COMPLIANCE               */}
      {/* ================================================================= */}
      <footer className="bg-[#1F3D2B] text-[#E8DCC4]/80 border-t border-[#E8DCC4]/15 pt-14 pb-10 px-6 text-xs">
        <div className="max-w-5xl mx-auto">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-10 pb-10 border-b border-[#E8DCC4]/10">
            <div className="md:col-span-6 space-y-3">
              <div className="flex items-center gap-2.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#8B5CF6]" />
                <span className="font-bold text-base text-[#E8DCC4]">
                  Free Instagram Video Downloader
                </span>
              </div>
              <p className="text-[#E8DCC4]/65 leading-relaxed max-w-md">
                Our platform operates strictly as a real-time media indexing tool. We never store, archive, or host third-party videos or images on our infrastructure—every file is fetched in real time directly from official public content delivery networks (CDNs) to your device.
              </p>
              <p className="text-[#E8DCC4]/50 text-[11px]">
                &copy; {new Date().getFullYear()} Free Instagram Video Downloader. All rights reserved.
              </p>
            </div>
 
            <div className="md:col-span-3 space-y-2.5">
              <h4 className="font-bold text-[#E8DCC4] uppercase tracking-wider text-[11px]">
                Links
              </h4>
              <ul className="space-y-2 text-[#E8DCC4]/70">
                <li>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveModal(null);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="hover:text-[#E8DCC4] transition cursor-pointer"
                  >
                    Home
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setActiveModal('about')}
                    className="hover:text-[#E8DCC4] transition cursor-pointer"
                  >
                    About
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setActiveModal('privacy')}
                    className="hover:text-[#E8DCC4] transition cursor-pointer"
                  >
                    Privacy Policy
                  </button>
                </li>
              </ul>
            </div>
 
            <div className="md:col-span-3 space-y-2.5">
              <h4 className="font-bold text-[#E8DCC4] uppercase tracking-wider text-[11px]">
                Related Sites
              </h4>
              <ul className="space-y-2 text-[#E8DCC4]/70">
                <li>
                  <a
                    href="https://freetwittervideodownloader.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-[#8B5CF6] transition flex items-center gap-1.5"
                  >
                    <span>Free Twitter Video Downloader</span>
                  </a>
                </li>
              </ul>
            </div>
          </div>
 
          <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-[#E8DCC4]/50 text-[11px]">
            <span>Independent web utility. Not affiliated with Instagram or Meta Platforms, Inc.</span>
            <button
              type="button"
              onClick={() => setActiveModal('privacy')}
              className="hover:text-[#E8DCC4] underline transition cursor-pointer"
            >
              View Full Privacy Policy &amp; Terms
            </button>
          </div>
        </div>
      </footer>
 
      {/* ================================================================= */}
      {/* CLEAN PRIVACY POLICY & ABOUT MODAL                                */}
      {/* ================================================================= */}
      {activeModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#1F3D2B] border border-[#E8DCC4]/25 text-[#E8DCC4] rounded-3xl max-w-2xl w-full max-h-[82vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="px-6 py-4 bg-[#162D1F] border-b border-[#E8DCC4]/15 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#8B5CF6]" />
                <h3 className="font-bold text-sm sm:text-base">
                  {activeModal === 'privacy'
                    ? 'Privacy Policy & Terms of Use'
                    : 'About Free Instagram Video Downloader'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="p-1.5 rounded-full hover:bg-[#E8DCC4]/10 text-[#E8DCC4]/70 hover:text-[#E8DCC4] transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
 
            <div className="p-6 overflow-y-auto space-y-4 text-xs leading-relaxed text-[#E8DCC4]/80">
              {activeModal === 'privacy' ? (
                <>
                  <p>
                    This Privacy &amp; Data Protection Notice explains how{' '}
                    <strong>Free Instagram Video Downloader</strong> handles visitor data when you
                    access or use our web application.
                  </p>
 
                  <h4 className="font-bold text-sm text-[#E8DCC4] pt-2">
                    1. Anonymous Technical Telemetry
                  </h4>
                  <p>
                    We do not require user registration or collect personal identity details. When
                    you visit our website, standard non-identifiable technical metadata—such as
                    device category, browser version, operating system, and general regional
                    analytics—may be processed automatically to maintain server speed and
                    reliability.
                  </p>
 
                  <h4 className="font-bold text-sm text-[#E8DCC4] pt-2">
                    2. Cookies &amp; Advertising Partners
                  </h4>
                  <p>
                    Our web application may utilize essential browser storage and third-party
                    advertising cookies to keep the service free of charge. You can disable or
                    clear cookies at any time through your browser settings without losing access
                    to our core download tools.
                  </p>
 
                  <h4 className="font-bold text-sm text-[#E8DCC4] pt-2">
                    3. Purpose of Data Processing
                  </h4>
                  <ul className="list-disc pl-5 space-y-1.5">
                    <li>
                      <strong>Service Delivery:</strong> Processing public post links you submit in
                      real time to locate direct media streams.
                    </li>
                    <li>
                      <strong>Performance Optimization:</strong> Monitoring error rates and load
                      times to keep media extraction fast across mobile and desktop devices.
                    </li>
                  </ul>
 
                  <h4 className="font-bold text-sm text-[#E8DCC4] pt-2">
                    4. Intellectual Property &amp; Direct CDN Streaming
                  </h4>
                  <p>
                    We do not host, cache, or redistribute copyrighted media on our servers. All
                    video and photo streams are delivered directly from the original platform&apos;s
                    public CDN servers to the end user&apos;s browser. Users are solely responsible
                    for ensuring they have the right to save and use any downloaded content for
                    personal or authorized purposes.
                  </p>
 
                  <h4 className="font-bold text-sm text-[#E8DCC4] pt-2">5. Consent to Terms</h4>
                  <p>
                    By using this web tool, you agree to the practices described in this notice and
                    our terms of service. If you do not agree, please discontinue use of the
                    website.
                  </p>
                </>
              ) : (
                <>
                  <p>
                    <strong>Free Instagram Video Downloader</strong> is an independent web utility
                    built to help users save public Reels, videos, carousels, and high-resolution
                    images in their original unwatermarked quality.
                  </p>
                  <p>
                    We never store media on our servers or require account logins—every download
                    streams directly from the source CDN to your device.
                  </p>
                </>
              )}
            </div>
 
            <div className="px-6 py-3.5 bg-[#162D1F] border-t border-[#E8DCC4]/15 flex justify-end">
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="px-5 py-2 rounded-full bg-[#8B5CF6] text-white font-semibold text-xs hover:bg-[#7c4dff] transition cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}