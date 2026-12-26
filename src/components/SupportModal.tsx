import { useEffect, useState } from 'react';
import { Check, Copy, Mail, X } from 'lucide-react';

const SUPPORT_EMAIL = 'tomas.korinek@jergym.cz';
const MAILTO_URL = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('Kora Support')}`;

interface SupportModalProps {
  onClose: () => void;
}

export function SupportModal({ onClose }: SupportModalProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(SUPPORT_EMAIL);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-md"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="kora-support-title"
    >
      <div
        className="w-full max-w-[400px] rounded-[24px] liquid-glass p-5 sm:p-6 text-white"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl liquid-glass-btn flex items-center justify-center shrink-0 text-white/90">
              <Mail className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="kora-support-title"
                className="font-display text-[17px] font-semibold tracking-tight text-white"
              >
                Support
              </h2>
              <p className="text-xs text-white/55 mt-0.5">
                Reach out with feedback or issues
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl liquid-glass-btn flex items-center justify-center text-white/70 hover:text-white cursor-pointer shrink-0"
            aria-label="Close support dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-[13.5px] leading-relaxed text-white/75 mt-4">
          Have a question, idea, or ran into a bug? Send an email directly to Tomáš Kořínek and you&apos;ll hear back as soon as possible.
        </p>

        <div className="mt-4 px-3.5 py-2.5 rounded-xl bg-white/[0.06] border border-white/[0.12] flex items-center justify-between gap-2">
          <span className="font-mono text-[12.5px] text-white/90 truncate select-all">
            {SUPPORT_EMAIL}
          </span>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1 text-xs font-medium text-white/70 hover:text-white cursor-pointer shrink-0"
            aria-label="Copy support email address"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-300" />
                <span className="text-emerald-300">Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>

        <div className="mt-5 flex items-center gap-2.5">
          <a
            href={MAILTO_URL}
            className="flex-1 h-10 rounded-xl liquid-glass-btn flex items-center justify-center gap-2 text-[13.5px] font-medium text-white hover:border-white/30"
          >
            <Mail className="w-4 h-4" />
            <span>Open email app</span>
          </a>
        </div>
      </div>
    </div>
  );
}
