import React, { useState } from 'react';
import { Download, Loader2, Play, Sparkles } from 'lucide-react';
import { buildImageProxyUrl } from '../services/mediaApi';
import AdsterraBanner from './AdsterraBanner';

export default function MediaCard({
  mediaItem,
  itemIdx,
  totalCount,
  isDownloading,
  onDownload
}) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [imgStage, setImgStage] = useState(0); // 0 = direct CDN, 1 = Edge proxy, 2 = fallback
  const [videoFailed, setVideoFailed] = useState(false);

  const isPhoto = mediaItem.type === 'photo';
  const rawThumb = isPhoto
    ? mediaItem.thumbnail || mediaItem.previewUrl || ''
    : mediaItem.thumbnail || '';
  const proxiedThumb = buildImageProxyUrl(rawThumb);

  const activeImgSrc =
    imgStage === 0 ? rawThumb : imgStage === 1 ? proxiedThumb : '';

  const handleImgError = () => setImgStage((prev) => prev + 1);

  return (
    <div className="w-full rounded-3xl bg-[#1F3D2B] text-[#E8DCC4] p-5 shadow-2xl border border-[#E8DCC4]/20 flex flex-col items-center">
      {totalCount > 1 && (
        <div className="mb-3 self-start px-3 py-1 rounded-full bg-[#8B5CF6]/20 border border-[#8B5CF6]/40 text-xs font-semibold text-[#E8DCC4]">
          Media #{itemIdx + 1} ({mediaItem.type.toUpperCase()})
        </div>
      )}

      <div className="w-full rounded-2xl overflow-hidden bg-black border border-[#E8DCC4]/15 aspect-[9/14] max-h-[420px] relative flex items-center justify-center shadow-inner">
        {isPhoto ? (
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
                <span className="text-xs font-semibold">High-Res Photo Ready</span>
              </div>
            )}
            <span className="absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-md bg-black/75 text-[#E8DCC4] text-[10px] font-bold tracking-wider uppercase backdrop-blur-xs">
              PHOTO • JPG
            </span>
          </div>
        ) : isPlaying && !videoFailed && mediaItem.previewUrl ? (
          <video
            key={mediaItem.previewUrl}
            src={mediaItem.previewUrl}
            poster={activeImgSrc || undefined}
            controls
            autoPlay
            playsInline
            onError={() => {
              setVideoFailed(true);
              setIsPlaying(false);
            }}
            className="w-full h-full object-contain bg-black"
          />
        ) : (
          <div
            onClick={() => {
              if (!videoFailed && mediaItem.previewUrl) setIsPlaying(true);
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
                preload="metadata"
                muted
                playsInline
                onError={() => setVideoFailed(true)}
                className="w-full h-full object-cover pointer-events-none"
              />
            ) : (
              <div className="flex flex-col items-center justify-center text-[#E8DCC4]/80 p-4 text-center">
                <Sparkles className="w-7 h-7 text-[#8B5CF6] mb-2" />
                <span className="text-xs font-semibold">Instagram HD Video Ready</span>
              </div>
            )}

            <div className="absolute inset-0 bg-black/25 group-hover:bg-black/35 transition flex items-center justify-center">
              <div className="w-14 h-14 rounded-full bg-[#8B5CF6] group-hover:bg-[#7c4dff] text-white flex items-center justify-center shadow-2xl transition-transform group-hover:scale-105">
                <Play className="w-6 h-6 fill-white ml-0.5" />
              </div>
            </div>

            <span className="absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-md bg-black/75 text-[#E8DCC4] text-[10px] font-bold tracking-wider uppercase backdrop-blur-xs">
              {mediaItem.qualityLabel || 'VIDEO • MP4'}
            </span>
          </div>
        )}
      </div>

      <div className="mt-4 w-full">
        <button
          type="button"
          onClick={() => onDownload(mediaItem)}
          disabled={isDownloading}
          className="w-full py-3.5 px-5 rounded-xl bg-[#8B5CF6] hover:bg-[#7c4dff] text-white font-bold text-xs sm:text-sm tracking-wide uppercase transition flex items-center justify-center gap-2.5 shadow-lg cursor-pointer disabled:opacity-60"
        >
          {isDownloading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>PREPARING DOWNLOAD...</span>
            </>
          ) : (
            <>
              <Download className="w-4 h-4" />
              <span>{isPhoto ? 'DOWNLOAD PHOTO' : 'DOWNLOAD VIDEO'}</span>
            </>
          )}
        </button>
      </div>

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
  );
}