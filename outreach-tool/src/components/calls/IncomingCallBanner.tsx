'use client';

import { Phone, PhoneOff, Mic, MicOff } from 'lucide-react';
import { useCall } from '@/components/queue/CallProvider';

// A call arriving on the shared number.
//
// Mounted once in the dashboard layout so it is available on every page: a callback
// does not care whether the rep is looking at My Queue, Leads or Settings. The call
// panel inside My Queue shows the same state through the same hook, so this is not a
// second implementation, just a second view of one phone line.
export default function IncomingCallBanner() {
  const {
    incoming,
    inboundActive,
    status,
    isMuted,
    durationSeconds,
    answerIncoming,
    rejectIncoming,
    endCall,
    toggleMute,
  } = useCall();

  const answered = inboundActive && (status === 'in-call' || status === 'held');

  if (!incoming && !answered) return null;

  const clock = `${Math.floor(durationSeconds / 60)}:${String(durationSeconds % 60).padStart(2, '0')}`;
  const headline = incoming?.leadName || incoming?.from || 'Unknown number';

  const ghostBtn =
    'flex-1 flex items-center justify-center gap-2 rounded-[3px] px-3 py-2 text-[11.5px] border border-border bg-[var(--panel-3)] text-ink-2 hover:text-foreground hover:border-[var(--line-2)] transition';

  return (
    <div className="fixed bottom-10 right-6 z-50 w-[340px] rounded-[3px] border border-[var(--line-2)] bg-secondary">
      <div className="flex items-center gap-2 px-4 pt-3">
        <span
          className={`w-1.5 h-1.5 rounded-full ${answered ? 'bg-primary shadow-[0_0_8px_var(--lime)]' : 'bg-amber'}`}
        />
        <span className={`text-[10px] uppercase tracking-[0.18em] ${answered ? 'text-primary' : 'text-amber'}`}>
          {answered ? `inbound call ${clock}` : 'incoming call'}
        </span>
      </div>

      <div className="px-4 pt-2 pb-3">
        <p className="text-[14px] font-bold truncate text-foreground">{headline}</p>
        {incoming?.leadName && <p className="text-[11px] mt-0.5 text-ink-2">{incoming.from}</p>}
        {incoming?.lastCallerName && (
          <p className="text-[11px] mt-1 text-ink-2">last called by {incoming.lastCallerName}</p>
        )}
        {!incoming?.lastCallerName && incoming?.ownerName && (
          <p className="text-[11px] mt-1 text-ink-2">owner: {incoming.ownerName}</p>
        )}
      </div>

      <div className="flex gap-2 px-4 pb-4">
        {answered ? (
          <>
            <button onClick={toggleMute} className={ghostBtn}>
              {isMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              {isMuted ? 'unmute' : 'mute'}
            </button>
            <button
              onClick={endCall}
              className="flex-1 flex items-center justify-center gap-2 rounded-[3px] px-3 py-2 text-[11.5px] font-bold bg-red text-on-fill hover:brightness-110 transition"
            >
              <PhoneOff className="w-3.5 h-3.5" />
              end call
            </button>
          </>
        ) : (
          <>
            <button onClick={rejectIncoming} className={ghostBtn}>
              <PhoneOff className="w-3.5 h-3.5" />
              reject
            </button>
            <button
              onClick={answerIncoming}
              className="flex-1 flex items-center justify-center gap-2 rounded-[3px] px-3 py-2 text-[11.5px] font-bold bg-primary text-primary-foreground hover:brightness-110 transition"
            >
              <Phone className="w-3.5 h-3.5" />
              answer
            </button>
          </>
        )}
      </div>
    </div>
  );
}
