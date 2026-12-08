import React from 'react';
import { ShieldCheck, X } from 'lucide-react';

export default function LegalModal({ activeModal, onClose }) {
  if (!activeModal) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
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
            onClick={onClose}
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
              <h4 className="font-bold text-sm text-[#E8DCC4] pt-2">1. Anonymous Technical Telemetry</h4>
              <p>
                We do not require user registration or collect personal identity details. Standard
                non-identifiable technical metadata may be processed automatically to maintain server
                speed and reliability.
              </p>
              <h4 className="font-bold text-sm text-[#E8DCC4] pt-2">2. Cookies &amp; Advertising Partners</h4>
              <p>
                Our web application may utilize essential browser storage and third-party advertising
                cookies to keep the service free of charge. You can disable cookies in your browser
                settings at any time.
              </p>
              <h4 className="font-bold text-sm text-[#E8DCC4] pt-2">3. Intellectual Property &amp; Direct Streaming</h4>
              <p>
                We do not host, cache, or redistribute copyrighted media on our servers. All video
                and photo streams are delivered in real time from public CDN servers to your device.
              </p>
            </>
          ) : (
            <>
              <p>
                <strong>Free Instagram Video Downloader</strong> is an independent web utility built
                to help users save public Reels, videos, carousels, and high-resolution images in
                their original unwatermarked quality.
              </p>
              <p>
                We never store media on our servers or require account logins—every download streams
                directly to your device.
              </p>
            </>
          )}
        </div>

        <div className="px-6 py-3.5 bg-[#162D1F] border-t border-[#E8DCC4]/15 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-full bg-[#8B5CF6] text-white font-semibold text-xs hover:bg-[#7c4dff] transition cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}