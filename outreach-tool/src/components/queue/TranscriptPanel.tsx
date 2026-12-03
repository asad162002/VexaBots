'use client';

import { useEffect, useRef, useState } from 'react';
import { Copy, Check, X, Radio, ChevronDown, ChevronUp, Square } from 'lucide-react';
import type { TranscriptLine, TranscriptStatus } from '@/hooks/use-live-transcript';

interface TranscriptPanelProps {
  /** True while a call is connected. Decides whether the body is open. */
  active: boolean;
  lines: TranscriptLine[];
  status: TranscriptStatus;
  error: string | null;
  remainingSeconds: number | null;
  sentSeconds: number;
  canCopy: boolean;
  copied: boolean;
  onCopy: () => void;
  onClear: () => void;
  onHide: () => void;
}

const clock = (at: number) =>
  new Date(at).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

/**
 * The live transcript for the call in progress.
 *
 * Sits under the call controls because that is where the operator is already looking. It is
 * always on screen so it can be found without first making a call, but until a call
 * connects it is only a header and one line of hint text, so it costs about 34px instead of
 * pushing the lead details down for nothing. When the call connects it opens itself.
 */
export default function TranscriptPanel({
  active,
  lines,
  status,
  error,
  remainingSeconds,
  sentSeconds,
  canCopy,
  copied,
  onCopy,
  onClear,
  onHide,
}: TranscriptPanelProps) {
  const [userCollapsed, setUserCollapsed] = useState(false);
  const [pinned, setPinned] = useState(true);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  // Open for a call, and stay open afterwards so the text can be pushed into the notes.
  // A manual collapse is respected for the rest of that call.
  const expanded = (active || lines.length > 0) && !userCollapsed;

  // Follow the newest line, but stop following the moment the operator scrolls up to
  // re-read something. Jumping back down mid-read is worse than lagging behind.
  useEffect(() => {
    if (!pinned || !expanded) return;
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines, pinned, expanded]);

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
    setPinned(atBottom);
  };

  const budgetMinutes =
    remainingSeconds == null ? null : Math.max(0, Math.floor(remainingSeconds / 60));

  return (
    <div className="panel">
      <div className="panel-head">
        <div className="flex items-center gap-2 min-w-0">
          <Radio
            className={`w-3.5 h-3.5 shrink-0 ${
              status === 'listening'
                ? 'text-lime'
                : status === 'error' || status === 'capped'
                  ? 'text-red'
                  : 'text-ink-3'
            }`}
          />
          <h2 className="text-[12px] font-bold text-foreground">transcript</h2>
          <span className="text-[10px] tracking-[0.12em] uppercase text-ink-2">
            {status === 'listening'
              ? 'live'
              : status === 'capped'
                ? 'allowance spent'
                : status === 'error'
                  ? 'off'
                  : 'idle'}
          </span>
          {status === 'listening' && (
            <span className="w-1.5 h-1.5 rounded-full bg-lime animate-pulse shrink-0" />
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {budgetMinutes != null && (
            <span
              className="text-[10px] text-ink-2 hidden sm:inline"
              title="Free Groq audio-seconds left in this rolling hour"
            >
              {budgetMinutes} min left
            </span>
          )}
          {sentSeconds > 0 && (
            <span className="text-[10px] text-ink-3 hidden md:inline">
              {Math.round(sentSeconds)}s sent
            </span>
          )}
          <button
            onClick={onCopy}
            disabled={!canCopy}
            className="flex items-center gap-1 text-[10.5px] text-ink-2 hover:text-primary disabled:text-ink-3 disabled:cursor-not-allowed transition-colors"
            title="Copy the transcript into the notes box"
          >
            {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
            {copied ? 'copied' : 'to notes'}
          </button>
          <button
            onClick={() => setUserCollapsed((v) => !v)}
            disabled={!expanded && !active && lines.length === 0}
            className="text-ink-2 hover:text-foreground disabled:text-ink-3 disabled:cursor-not-allowed transition-colors"
            title={expanded ? 'Collapse' : 'Expand'}
          >
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
          <button
            onClick={onHide}
            className="text-ink-2 hover:text-red transition-colors"
            title="Hide for this call"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {expanded ? (
        <>
          {error && (
            <p className="px-4 py-2 text-[10.5px] text-red border-b border-border">{error}</p>
          )}

          <div
            ref={scrollRef}
            onScroll={onScroll}
            className="h-[168px] overflow-y-auto px-4 py-3 space-y-2"
          >
            {lines.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center gap-1.5 text-center">
                <Square className="w-3.5 h-3.5 text-ink-3" />
                <p className="text-[11px] text-ink-2">listening, waiting for speech</p>
                <p className="text-[10px] text-ink-3">
                  about 10 seconds behind the conversation
                </p>
              </div>
            ) : (
              lines.map((line) => (
                <div key={line.id} className="flex gap-2.5">
                  <span
                    className={`shrink-0 w-[34px] text-[9.5px] tracking-[0.1em] uppercase pt-[2px] ${
                      line.speaker === 'you' ? 'text-lime' : 'text-ink'
                    }`}
                  >
                    {line.speaker === 'you' ? 'you' : 'them'}
                  </span>
                  <p className="flex-1 min-w-0 text-[11.5px] text-ink-2 leading-relaxed break-words">
                    {line.text}
                  </p>
                  <span className="shrink-0 text-[9.5px] text-ink-3 pt-[2px] tabular-nums">
                    {clock(line.at)}
                  </span>
                </div>
              ))
            )}
          </div>

          {lines.length > 0 && (
            <div className="flex items-center justify-between gap-3 px-4 py-1.5 border-t border-border">
              <span className="text-[10px] text-ink-3">
                {lines.length} line{lines.length === 1 ? '' : 's'}
              </span>
              <button
                onClick={onClear}
                className="text-[10px] text-ink-3 hover:text-foreground transition-colors"
              >
                clear
              </button>
            </div>
          )}
        </>
      ) : (
        <p className="px-4 py-2 text-[10.5px] text-ink-2 border-t border-border">
          {active ? 'listening, waiting for speech' : 'opens when the call connects'}
        </p>
      )}
    </div>
  );
}
