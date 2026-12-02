'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '@/lib/auth-context';
import { type Lead, type CallLog } from '@/lib/types';
import {
  Phone,
  AlertCircle,
  Clock,
  Loader2,
  CheckCircle,
  Mic,
  MicOff,
  Volume2,
  PhoneOff,
  Play,
  Pause,
  Keyboard,
} from 'lucide-react';
import { useCall } from '@/components/queue/CallProvider';
import DialPad from '@/components/call/DialPad';

interface CallDialerProps {
  lead: Lead;
  onCallEnd?: (callLog: CallLog) => void;
}

// Format phone for display: +1 916-555-0199
export default function CallDialer({ lead, onCallEnd }: CallDialerProps) {
  const { callerNumber: hookCallerNumber, user } = useAuth();
  const [callEnded, setCallEnded] = useState(false);
  const [altPhone, setAltPhone] = useState('');
  const [showKeypad, setShowKeypad] = useState(false);
  const [lastDigit, setLastDigit] = useState<string | null>(null);

  const {
    status,
    message,
    durationSeconds,
    isMuted,
    isHeld,
    callLogId,
    remoteVolume,
    micVolume,
    callInProgress,
    startCall,
    endCall,
    toggleMute,
    toggleHold,
    setVolume,
    setMicVolume,
    sendDTMF,
  } = useCall();

  const isCalling = ['connecting', 'ringing', 'in-call', 'held'].includes(status);
  const inCall = status === 'ringing' || status === 'in-call' || status === 'held';
  // A finished call must not take the button away: the queue dials the next lead
  // from this same panel, so the button is shown whenever no call is in progress and
  // this flag only changes the wording.
  const callFinished = status === 'ended';

  const handleStartCall = () => {
    const phoneNumber = altPhone.trim() || lead.phone;
    if (!phoneNumber) return;
    // The log has to know which table the id belongs to, so a contact id is never
    // written into the leads column.
    startCall(phoneNumber, lead.id, lead.lead_table ?? 'leads');
  };

  const handleEndCall = () => {
    endCall();
  };

  useEffect(() => {
    if (status === 'ended' && !callEnded) {
      setCallEnded(true);
      onCallEnd?.({
        id: callLogId || '',
        lead_id: lead.id,
        caller_id: user?.id || '',
        from_number: hookCallerNumber || '',
        to_number: altPhone.trim() || lead.phone || '',
        status: 'disconnected',
        duration_seconds: durationSeconds,
        recorded_url: null,
        recording_url: null,
        call_id: null,
        telnyx_call_control_id: null,
        telnyx_call_session_id: null,
        started_at: null,
        ended_at: new Date().toISOString(),
        call_control_id: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
    }
  }, [status, callEnded, callLogId, durationSeconds, hookCallerNumber, lead, user, onCallEnd]);

  useEffect(() => {
    if (status === 'idle') {
      setCallEnded(false);
    }
  }, [status]);

  // A pad left open would carry into the next lead in the queue.
  useEffect(() => {
    if (status !== 'in-call' && status !== 'held') {
      setShowKeypad(false);
      setLastDigit(null);
    }
  }, [status]);

  // Numpad digits while the call is live. Scoped to in-call/held on purpose: the far
  // end cannot hear digits while ringing, and once the call has ended the 1-7 keys
  // belong to the My Queue outcome shortcuts.
  useEffect(() => {
    if (status !== 'in-call' && status !== 'held') return;
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement;
      if (
        el &&
        (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.hasAttribute('contenteditable'))
      ) {
        return;
      }
      if (!e.code.startsWith('Numpad')) return;
      const digit = e.key;
      if (!/^[0-9*#]$/.test(digit)) return;
      e.preventDefault();
      sendDTMF(digit);
      setLastDigit(digit);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [status, sendDTMF]);

  const formatDuration = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  // Format phone for display: +1 916-555-0199
  const displayPhone = lead.phone
    ? (() => {
        const digits = lead.phone.replace(/\D/g, '');
        if (digits.length === 11 && digits.startsWith('1')) {
          return `+1 ${digits.slice(1, 4)}-${digits.slice(4, 7)}-${digits.slice(7)}`;
        }
        return lead.phone;
      })()
    : '';

  // Local time calculation (placeholder — reference shows 9:55 PM PT)
  const localTimeDisplay = (() => {
    const now = new Date();
    const hours = now.getHours();
    const minutes = now.getMinutes().toString().padStart(2, '0');
    const period = hours >= 12 ? 'PM' : 'AM';
    const displayHours = hours % 12 === 0 ? 12 : hours % 12;
    return `${displayHours}:${minutes} ${period}`;
  })();

  // Check if currently outside business hours (9am-6pm)
  const isOutsideBusinessHours = (() => {
    const hours = new Date().getHours();
    return hours < 9 || hours >= 18;
  })();

  if (!lead.phone) {
    return (
      <div className="bg-[var(--panel)] border border-[var(--line-2)] rounded-[3px] p-3">
        <p className="text-[11.5px] text-ink-2">This lead has no phone number.</p>
      </div>
    );
  }

  const isError = status === 'error';

  return (
    <div className="bg-[var(--panel)] border border-[var(--line-2)] rounded-[3px] p-3">
      <div className="space-y-3">
        {/* Status pill + phone number */}
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full bg-[rgba(200,247,81,0.10)] text-lime border border-lime/30">
            <span className="w-1.5 h-1.5 rounded-full bg-lime"></span>
            Ready
          </span>
          <div className="flex items-center gap-1 text-[11px] text-ink-2">
            <span className="w-6 h-6 rounded bg-[var(--panel-3)] flex items-center justify-center">
              <Phone className="w-3 h-3" />
            </span>
          </div>
        </div>

        {/* Phone number — full number including +1, matching reference image font sizing */}
        <div className="flex flex-col items-center gap-0.5">
          <span className="text-2xl font-bold text-foreground">{displayPhone}</span>
        </div>

        {/* Info cards: local time, attempts, last call */}
        <div className="grid grid-cols-3 gap-1.5 text-center">
          <div className="bg-secondary border border-border rounded-[3px] py-2">
            <div className="text-[10px] text-muted uppercase">Local time</div>
            <div className="text-[11px] text-ink-2">{localTimeDisplay} PT</div>
          </div>
          <div className="bg-secondary border border-border rounded-[3px] py-2">
            <div className="text-[10px] text-muted uppercase">Attempts</div>
            <div className="text-[11px] text-ink-2">0</div>
          </div>
          <div className="bg-secondary border border-border rounded-[3px] py-2">
            <div className="text-[10px] text-muted uppercase">Last call</div>
            <div className="text-[11px] text-ink-2">Never</div>
          </div>
        </div>

        {/* Business hours warning */}
        {isOutsideBusinessHours && (
          <div className="flex items-center gap-1.5 text-xs text-amber">
            <span>&#9888;</span>
            <span>Outside business hours</span>
          </div>
        )}

        {/* Caller ID field */}
        <div className="bg-secondary border border-border rounded-[3px] px-3 py-2">
          <div className="flex items-center gap-2 text-[11px] text-ink-2">
            <CheckCircle className="w-3 h-3 text-lime/60" />
            <span>Calling from +1 910-661-0871 (verified)</span>
          </div>
        </div>

        {/* Alternate phone number input */}
        {!inCall && (
          <div>
            <input
              type="tel"
              value={altPhone}
              onChange={(e) => setAltPhone(e.target.value)}
              placeholder={lead.phone || "Enter alternate number"}
              className="w-full bg-secondary border border-border rounded-[3px] px-3 py-2 text-[11.5px] text-foreground placeholder:text-ink-3 focus:outline-none focus:border-primary"
              aria-label="Alternate phone number"
            />
          </div>
        )}

        {/* Call button, shown whenever a call is not in progress */}
        {!inCall && hookCallerNumber && (
          <button
            onClick={handleStartCall}
            disabled={isCalling}
            className="w-full flex items-center justify-center gap-2 bg-primary hover:brightness-110 active:brightness-95 disabled:bg-card disabled:text-ink-2 disabled:border disabled:border-border text-primary-foreground font-bold rounded-[3px] px-4 py-2.5 text-sm transition disabled:cursor-not-allowed"
          >
            {isCalling ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{message || 'Starting call...'}</span>
              </>
            ) : (
              <>
                <Phone className="w-4 h-4" />
                <span>{callFinished ? 'Call again' : 'Call now'}</span>
              </>
            )}
          </button>
        )}

        {/* In-call controls row */}
        {callInProgress && (
          <div className="flex items-center justify-center gap-1.5">
            <button
              onClick={toggleMute}
              className={`p-2 rounded-[3px] text-xs transition flex items-center justify-center ${
                isMuted
                  ? 'bg-[rgba(240,86,74,0.15)] border border-[var(--red)] text-[var(--red)]'
                  : 'bg-secondary border border-border text-muted hover:bg-[var(--panel-3)] hover:text-foreground'
              }`}
              title={isMuted ? 'Unmute microphone' : 'Mute microphone (M)'}
            >
              {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>

            <button
              onClick={toggleHold}
              className={`p-2 rounded-[3px] text-xs transition flex items-center justify-center ${
                isHeld
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-secondary border border-border text-muted hover:bg-[var(--panel-3)] hover:text-foreground'
              }`}
              title={isHeld ? 'Resume call' : 'Hold call'}
            >
              {isHeld ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
            </button>

            <button
              onClick={() => setShowKeypad((v) => !v)}
              className={`p-2 rounded-[3px] text-xs transition flex items-center justify-center ${
                showKeypad
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-secondary border border-border text-muted hover:bg-[var(--panel-3)] hover:text-foreground'
              }`}
              title={showKeypad ? 'Hide dial pad' : 'Dial pad (send digits)'}
              aria-label="Toggle dial pad"
            >
              <Keyboard className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Digit pad for auto-attendants: "press 1 for sales" */}
        {callInProgress && showKeypad && (
          <DialPad
            onDigit={(digit) => {
              sendDTMF(digit);
              setLastDigit(digit);
            }}
            lastDigit={lastDigit}
          />
        )}

        {/* Volume sliders (mic + speaker) */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 text-[11px] text-ink-2">
            <Mic className="w-3 h-3" />
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={micVolume}
              onChange={(e) => setMicVolume(parseFloat(e.target.value))}
              className="w-full h-1.5 bg-[var(--panel-3)] rounded cursor-pointer slider"
              aria-label="Microphone volume"
            />
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-ink-2">
            <Volume2 className="w-3 h-3" />
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={remoteVolume}
              onChange={(e) => setVolume(parseFloat(e.target.value))}
              className="w-full h-1.5 bg-[var(--panel-3)] rounded cursor-pointer slider"
              aria-label="Speaker volume"
            />
          </div>
        </div>

        {/* In-call: timer */}
        {callInProgress && (
          <div className="text-center text-xl font-bold text-foreground font-mono">
            {formatDuration(durationSeconds)}
          </div>
        )}

        {/* End call (active during call) */}
        {inCall && (
          <button
            onClick={handleEndCall}
            className="w-full flex items-center justify-center gap-2 bg-red text-on-fill hover:brightness-110 active:brightness-95 font-bold rounded-[3px] px-4 py-2.5 text-sm transition"
            title="End call"
          >
            <PhoneOff className="w-4 h-4" />
            <span>End call</span>
          </button>
        )}

        {/* Connecting/ringing status */}
        {(status === 'connecting' || status === 'ringing') && (
          <div className="flex items-center justify-center gap-2 text-amber">
            <Clock className="w-4 h-4 animate-pulse" />
            <span>{message || 'Connecting...'}</span>
          </div>
        )}

        {/* Call ended */}
        {callFinished && (
          <div className="flex items-center gap-2 p-3 bg-[var(--panel-3)] border border-[var(--line-2)] rounded-[3px]">
            <CheckCircle className="w-4 h-4 text-muted" />
            <span className="text-[11.5px] text-ink-2">
              Call ended.
            </span>
          </div>
        )}

        {/* Error */}
        {isError && (
          <div className="flex items-center gap-2 p-3 bg-red/10 border border-red/30 rounded-[3px]">
            <AlertCircle className="w-4 h-4 text-red" />
            <span className="text-sm text-red">{message}</span>
          </div>
        )}
      </div>
    </div>
  );
}
