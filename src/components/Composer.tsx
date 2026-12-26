import { useEffect, useRef } from 'react';
import { ArrowUp, Square } from 'lucide-react';

interface ComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onStop: () => void;
  busy: boolean;
  disabled?: boolean;
  centered?: boolean;
}

export function Composer({
  value,
  onChange,
  onSubmit,
  onStop,
  busy,
  disabled,
  centered = false,
}: ComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    if (!value) {
      el.style.height = '24px';
      return;
    }
    el.style.height = '24px';
    el.style.height = `${Math.min(el.scrollHeight, 152)}px`;
  }, [value]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!busy && !disabled && value.trim()) {
        onSubmit();
      }
    }
  };

  const isMultiLine = value.includes('\n') || value.length > 68;
  const canSend = !busy && !disabled && value.trim().length > 0;

  return (
    <div
      className={`w-full mx-auto px-4 ${
        centered ? 'max-w-[620px]' : 'max-w-[680px] pb-5 pt-2'
      }`}
    >
      <div
        className={`liquid-glass-pill min-h-[50px] flex gap-2 pl-5 pr-2 py-2 ${
          isMultiLine ? 'items-end' : 'items-center'
        }`}
      >
        <textarea
          ref={textareaRef}
          rows={1}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={disabled}
          placeholder="Message Kora..."
          aria-label="Message Kora"
          className="flex-1 min-w-0 resize-none bg-transparent h-6 text-[14.5px] leading-6 text-white placeholder:text-white/45 focus:outline-none max-h-[152px] kora-scroll overflow-y-auto"
        />

        {busy ? (
          <button
            type="button"
            onClick={onStop}
            className="w-8 h-8 rounded-full bg-white text-[#080A10] flex items-center justify-center hover:opacity-85 transition-opacity cursor-pointer shrink-0"
            aria-label="Stop generating"
            title="Stop"
          >
            <Square className="w-2.5 h-2.5 fill-current" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onSubmit}
            disabled={!canSend}
            className={`w-8 h-8 rounded-full flex items-center justify-center transition-all shrink-0 ${
              canSend
                ? 'bg-white text-[#080A10] hover:scale-105 cursor-pointer shadow-[0_0_20px_rgba(255,255,255,0.28)]'
                : 'bg-white/12 text-white/35 cursor-not-allowed'
            }`}
            aria-label="Send message"
            title="Send"
          >
            <ArrowUp className="w-4 h-4" strokeWidth={2.2} />
          </button>
        )}
      </div>
    </div>
  );
}
