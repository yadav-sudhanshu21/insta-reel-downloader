import React, { useState, useRef } from 'react';
import {
  Download,
  AlertCircle,
  Loader2,
  ClipboardPaste,
  RotateCcw,
  Smartphone,
  Monitor,
  CheckCircle2
} from 'lucide-react';
import { parseInstagramUrl } from './utils/instagramUrl';
import { extractInstagramMedia, triggerVerifiedDownload } from './services/mediaApi';
import AdsterraBanner from './components/AdsterraBanner';
import MediaCard from './components/MediaCard';
import FaqSection from './components/FaqSection';
import LegalModal from './components/LegalModal';

export default function App() {
  const [urlInput, setUrlInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [downloadingId, setDownloadingId] = useState(null);
  const [activeModal, setActiveModal] = useState(null);

  const extractorRef = useRef(null);
  const resultSectionRef = useRef(null);
  const inputRef = useRef(null);
  const activeShortcodeRef = useRef(null);

  const handleExtract = async (e, customUrl) => {
    if (e) e.preventDefault();
    const targetUrl = (customUrl ?? urlInput).trim();
    setError('');

    const parsed = parseInstagramUrl(targetUrl);
    if (!parsed.valid) {
      setResult(null);
      setError(parsed.reason);
      return;
    }

    if (loading && activeShortcodeRef.current === parsed.shortcode) return;
    activeShortcodeRef.current = parsed.shortcode;
    setLoading(true);

    try {
      const data = await extractInstagramMedia(parsed);
      setResult(data);
      setTimeout(() => {
        resultSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 150);
    } catch (err) {
      setResult(null);
      setError(err.message || 'Could not extract this link. Please check the URL and try again.');
    } finally {
      setLoading(false);
      activeShortcodeRef.current = null;
    }
  };

  const handleInputChange = (e) => {
    const val = e.target.value;
    setUrlInput(val);
    setError('');
    const parsed = parseInstagramUrl(val);
    if (parsed.valid && !loading) {
      handleExtract(null, val);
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

  const handleDownload = async (mediaItem) => {
    setDownloadingId(mediaItem.id);
    setError('');
    const outcome = await triggerVerifiedDownload(mediaItem, result?.shortcode);
    if (!outcome.ok) {
      setError(outcome.error);
    }
    setTimeout(() => setDownloadingId(null), 900);
  };

  return (
    <div className="min-h-screen bg-[#1F3D2B] text-[#E8DCC4] font-sans selection:bg-[#8B5CF6] selection:text-white overflow-x-hidden">
      {/* HERO SECTION */}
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

        <header className="relative z-20 max-w-6xl w-full mx-auto px-6 pt-7 flex items-center justify-between">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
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

          <form
            onSubmit={handleExtract}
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
                onClick={() => (urlInput.trim() ? handleExtract(null, urlInput) : handlePasteClipboard())}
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

      {/* MAIN CONTENT */}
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
                        await handleDownload(item);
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
                {result.mediaItems.map((mediaItem, idx) => (
                  <MediaCard
                    key={mediaItem.id}
                    mediaItem={mediaItem}
                    itemIdx={idx}
                    totalCount={result.mediaItems.length}
                    isDownloading={downloadingId === mediaItem.id}
                    onDownload={handleDownload}
                  />
                ))}
              </div>

              <div className="mt-6 text-center">
                <button
                  type="button"
                  onClick={() => {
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

          {/* TOP ADSTERRA LEADERBOARD */}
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
            <div className="flex md:hidden justify-center">
              <AdsterraBanner
                adKey="d0653ff3810e47ac4b019da956724597"
                width={300}
                height={250}
                scriptSrc="https://bellnewyork.org/22/d0653ff3810e47ac4b019da956724597"
              />
            </div>
          </div>

          {/* HOW IT WORKS */}
          <div className="pt-6">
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
              {[
                {
                  num: '01',
                  title: 'Copy Link',
                  desc: 'Tap Share on any public Instagram Reel, video, or post and copy the link.'
                },
                {
                  num: '02',
                  title: 'Paste Link (Auto-Submit)',
                  desc: 'Paste the link in the box above. Videos and photos load automatically.'
                },
                {
                  num: '03',
                  title: 'One-Click Download',
                  desc: 'Tap the Download button to save the highest original quality MP4 or photo directly to your device.'
                }
              ].map((step) => (
                <div
                  key={step.num}
                  className="p-7 rounded-3xl bg-[#1F3D2B] text-[#E8DCC4] flex flex-col justify-between shadow-lg"
                >
                  <div className="w-10 h-10 rounded-full bg-[#8B5CF6]/20 border border-[#8B5CF6]/40 flex items-center justify-center text-[#8B5CF6] font-bold text-sm mb-6">
                    {step.num}
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-[#E8DCC4]">{step.title}</h3>
                    <p className="text-xs text-[#E8DCC4]/75 mt-2 leading-relaxed">{step.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* SEO PLATFORM GUIDE */}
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
                Open Instagram on your iPhone or Android phone, tap <strong>Share</strong> on any public Reel, and choose <strong>Copy Link</strong>. Paste it above and tap <strong>Download</strong> to save the clean MP4 straight to your device.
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
                Our multi-server extraction engine resolves the highest bitrate MP4 and high-resolution JPG streams in milliseconds—with auto-submit on paste and direct edge streaming so your file downloads cleanly in one tap.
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

          <FaqSection />
        </div>
      </main>

      {/* FOOTER */}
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
                Our platform operates strictly as a real-time media indexing tool. We never store, archive, or host third-party videos or images on our infrastructure.
              </p>
              <p className="text-[#E8DCC4]/50 text-[11px]">
                &copy; {new Date().getFullYear()} Free Instagram Video Downloader. All rights reserved.
              </p>
            </div>

            <div className="md:col-span-3 space-y-2.5">
              <h4 className="font-bold text-[#E8DCC4] uppercase tracking-wider text-[11px]">Links</h4>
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
                    href="https://www.freetwittervideodownloader.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-[#8B5CF6] transition"
                  >
                    Free Twitter Video Downloader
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

      <LegalModal activeModal={activeModal} onClose={() => setActiveModal(null)} />
    </div>
  );
}