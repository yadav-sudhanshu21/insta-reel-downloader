import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';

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

export default function FaqSection() {
  const [openFaqIndex, setOpenFaqIndex] = useState(0);

  return (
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
                <span className="font-bold text-sm sm:text-base text-[#E8DCC4]">{item.q}</span>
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
  );
}