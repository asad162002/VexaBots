'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/*
 * Live two-sided transcription for the queue call panel.
 *
 * Both sides of a WebRTC call are already in this browser: the local microphone and the
 * remote party's audio. Nothing is recorded to disk and no audio is kept; each window is
 * posted to our own /api/transcribe route, turned into one line of text, and discarded.
 *
 * Groq is charged in audio seconds and gives 20 requests a minute on the free plan, so the
 * windows are 10 seconds long per side, which is 12 requests a minute for a two-party
 * call. Windows that are silence are never sent at all, which is free and saves the
 * allowance for the parts of the call where somebody is actually talking.
 */

export interface TranscriptLine {
  id: number;
  speaker: 'you' | 'them';
  text: string;
  /** Wall clock time the window closed, for the timestamp column. */
  at: number;
  /** Audio seconds actually sent for this line. */
  seconds: number;
}

export type TranscriptStatus = 'idle' | 'listening' | 'error' | 'capped';

const WINDOW_MS = 10_000;
/** Below this RMS a window is treated as silence and skipped. */
const VAD_RMS = 0.005;
const MAX_LINES = 400;

function encodeWav(samples: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const write = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
  };
  write(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  write(8, 'WAVE');
  write(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  let offset = 44;
  for (let i = 0; i < samples.length; i += 1, offset += 2) {
    const sample = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
  }
  return new Blob([view], { type: 'audio/wav' });
}

function rms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i += 1) sum += samples[i] * samples[i];
  return Math.sqrt(sum / samples.length);
}

interface Side {
  source: MediaStreamAudioSourceNode;
  processor: ScriptProcessorNode;
  sink: GainNode;
  chunks: Float32Array[];
  frames: number;
  sampleRate: number;
}

/**
 * @param active      transcription should run while this is true
 * @param getStreams  returns the two live streams; call it when the call is established
 */
export function useLiveTranscript(
  active: boolean,
  getStreams: () => { local: MediaStream | null; remote: MediaStream | null }
) {
  const [lines, setLines] = useState<TranscriptLine[]>([]);
  const [status, setStatus] = useState<TranscriptStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);

  const contextRef = useRef<AudioContext | null>(null);
  const sidesRef = useRef<Record<'you' | 'them', Side | null>>({ you: null, them: null });
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  const idRef = useRef(0);
  const stoppedRef = useRef(false);

  /** Requests run one at a time so the panel's lines stay in order and we never burst. */
  const enqueue = useCallback((task: () => Promise<void>) => {
    queueRef.current = queueRef.current.then(task).catch(() => undefined);
  }, []);

  const postWindow = useCallback(
    async (speaker: 'you' | 'them', samples: Float32Array, sampleRate: number) => {
      const seconds = samples.length / sampleRate;
      if (seconds < 1) return;
      if (rms(samples) < VAD_RMS) return; // silence costs nothing because it is never sent

      const form = new FormData();
      form.append('audio', encodeWav(samples, sampleRate), `${speaker}.wav`);

      const res = await fetch('/api/transcribe', { method: 'POST', body: form });
      const payload = (await res.json().catch(() => ({}))) as {
        text?: string;
        error?: string;
        remainingAudioSeconds?: string | null;
      };

      const remainingRaw = payload.remainingAudioSeconds;
      if (remainingRaw != null) {
        const remaining = Number(remainingRaw);
        if (Number.isFinite(remaining)) setRemainingSeconds(remaining);
      }

      if (!res.ok) {
        if (res.status === 429) {
          setStatus('capped');
          setError('Free transcription allowance for this hour is spent.');
        } else {
          setError(payload.error || 'Transcription request failed.');
        }
        return;
      }

      const text = (payload.text ?? '').trim();
      if (!text || stoppedRef.current) return;

      idRef.current += 1;
      const line: TranscriptLine = {
        id: idRef.current,
        speaker,
        text,
        at: Date.now(),
        seconds,
      };
      setLines((prev) => [...prev, line].slice(-MAX_LINES));
      setError(null);
    },
    []
  );

  const flush = useCallback(
    (speaker: 'you' | 'them') => {
      const side = sidesRef.current[speaker];
      if (!side || side.frames === 0) return;
      const merged = new Float32Array(side.frames);
      let offset = 0;
      for (const chunk of side.chunks) {
        merged.set(chunk, offset);
        offset += chunk.length;
      }
      side.chunks = [];
      side.frames = 0;
      const sampleRate = side.sampleRate;
      enqueue(() => postWindow(speaker, merged, sampleRate));
    },
    [enqueue, postWindow]
  );

  const attach = useCallback(
    (speaker: 'you' | 'them', stream: MediaStream | null) => {
      const ctx = contextRef.current;
      if (!ctx || !stream || stream.getAudioTracks().length === 0) return;
      // A stream already wired up is not wired twice.
      if (sidesRef.current[speaker]) return;

      const source = ctx.createMediaStreamSource(stream);
      const processor = ctx.createScriptProcessor(4096, 1, 1);
      // A silent sink keeps the processor ticking without adding a second copy of the
      // call audio to what the operator hears.
      const sink = ctx.createGain();
      sink.gain.value = 0;

      const side: Side = {
        source,
        processor,
        sink,
        chunks: [],
        frames: 0,
        sampleRate: ctx.sampleRate,
      };

      processor.onaudioprocess = (event) => {
        if (stoppedRef.current) return;
        const input = event.inputBuffer.getChannelData(0);
        side.chunks.push(new Float32Array(input));
        side.frames += input.length;
      };

      source.connect(processor);
      processor.connect(sink);
      sink.connect(ctx.destination);

      sidesRef.current[speaker] = side;
    },
    []
  );

  const teardown = useCallback(() => {
    stoppedRef.current = true;
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    // Whatever was buffered when the call ended still gets transcribed.
    flush('you');
    flush('them');

    (['you', 'them'] as const).forEach((speaker) => {
      const side = sidesRef.current[speaker];
      if (!side) return;
      try {
        side.processor.onaudioprocess = null;
        side.source.disconnect();
        side.processor.disconnect();
        side.sink.disconnect();
      } catch {
        // Already torn down.
      }
      sidesRef.current[speaker] = null;
    });

    if (contextRef.current) {
      void contextRef.current.close().catch(() => undefined);
      contextRef.current = null;
    }
  }, [flush]);

  useEffect(() => {
    if (!active) {
      teardown();
      return;
    }

    // A new call starts on a clean panel. Cleared in a microtask rather than straight in
    // the effect body, which would be a cascading render on the render this effect has
    // already caused.
    queueMicrotask(() => setLines([]));

    // 16 kHz is what the speech model wants, so encoding here avoids uploading 48 kHz
    // that the server would only downsample again.
    let ctx: AudioContext;
    try {
      ctx = new AudioContext({ sampleRate: 16000 });
    } catch {
      ctx = new AudioContext();
    }
    contextRef.current = ctx;
    void ctx.resume().catch(() => undefined);
    stoppedRef.current = false;

    const streams = getStreams();
    attach('you', streams.local);
    attach('them', streams.remote);

    const attached = sidesRef.current.you || sidesRef.current.them;
    if (!attached) {
      setStatus('error');
      setError('No call audio available yet.');
    } else {
      setStatus('listening');
      setError(null);
    }

    // A remote track can arrive a moment after the call goes active, so keep trying for
    // the first few seconds rather than giving up on the first look.
    let tries = 0;
    const late = setInterval(() => {
      tries += 1;
      const next = getStreams();
      attach('you', next.local);
      attach('them', next.remote);
      if ((sidesRef.current.you && sidesRef.current.them) || tries > 10) clearInterval(late);
      if (sidesRef.current.you || sidesRef.current.them) setStatus('listening');
    }, 1000);

    timerRef.current = setInterval(() => {
      flush('you');
      flush('them');
    }, WINDOW_MS);

    return () => {
      clearInterval(late);
      teardown();
    };
    // getStreams is a stable ref reader on the caller's side; re-running on it would
    // rebuild the audio graph on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  const clear = useCallback(() => {
    setLines([]);
    setError(null);
  }, []);

  return {
    lines,
    status: active ? status : ('idle' as TranscriptStatus),
    error,
    remainingSeconds,
    /** Audio seconds actually sent for this call. Derived, so it needs no reset of its own. */
    sentSeconds: lines.reduce((total, line) => total + line.seconds, 0),
    clear,
    /** Everything transcribed so far, for the copy-to-notes button. */
    text: lines
      .map((line) => `${line.speaker === 'you' ? 'You' : 'Them'}: ${line.text}`)
      .join('\n'),
  };
}
