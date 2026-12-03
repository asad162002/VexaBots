import { NextRequest, NextResponse } from 'next/server';

/*
 * One audio window in, one line of text out.
 *
 * The Groq key never leaves the server: it lives in .env.local without a NEXT_PUBLIC_
 * prefix, so it cannot end up in the browser bundle. The client posts a 10-second wav
 * here and this route forwards it, which also means the browser never learns the key and
 * a stolen session cannot be used to spend quota directly.
 */
export const runtime = 'nodejs';
export const maxDuration = 30;

const GROQ_URL = 'https://api.groq.com/openai/v1/audio/transcriptions';
const MODEL = 'whisper-large-v3-turbo';

/*
 * Biases spelling toward the words these calls actually contain. The parameter is capped
 * at 224 tokens and only steers style and vocabulary, which is what stops "Vexabots"
 * arriving as "vex bots" and "appointment setting" as something phonetic.
 */
const PROMPT =
  'Cold call for Vexabots, an AI automation agency. The caller books meetings about ' +
  'lead generation, appointment setting, chatbots, web design and CRM automation.';

export async function POST(req: NextRequest) {
  const key = process.env.GROQ_API_KEY;
  if (!key) {
    return NextResponse.json(
      { error: 'GROQ_API_KEY is not set on the server, so transcription is off.' },
      { status: 503 }
    );
  }

  let audio: FormDataEntryValue | null = null;
  try {
    audio = (await req.formData()).get('audio');
  } catch {
    return NextResponse.json({ error: 'Expected multipart form data.' }, { status: 400 });
  }
  if (!(audio instanceof Blob) || audio.size === 0) {
    return NextResponse.json({ error: 'No audio in the request.' }, { status: 400 });
  }

  const body = new FormData();
  body.append('file', audio, 'chunk.wav');
  body.append('model', MODEL);
  body.append('language', 'en');
  body.append('temperature', '0');
  body.append('response_format', 'json');
  body.append('prompt', PROMPT);

  let res: Response;
  try {
    res = await fetch(GROQ_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}` },
      body,
    });
  } catch {
    return NextResponse.json({ error: 'Could not reach Groq.' }, { status: 502 });
  }

  const raw = await res.text();

  if (!res.ok) {
    // 429 is the one worth surfacing verbatim: it means the free allowance is spent, and
    // the panel says so instead of silently dropping lines.
    const detail = res.status === 429 ? 'Groq rate limit reached.' : `Groq ${res.status}.`;
    return NextResponse.json(
      { error: detail, detail: raw.slice(0, 300) },
      { status: res.status }
    );
  }

  let text = '';
  try {
    text = ((JSON.parse(raw) as { text?: string }).text ?? '').trim();
  } catch {
    text = '';
  }

  /*
   * Whisper emits a lone "." or "Thank you." on silence, and on a cold call that becomes
   * a transcript full of noise lines. Anything with no letters or digits is dropped.
   */
  if (!/[a-z0-9]/i.test(text)) text = '';

  return NextResponse.json({
    text,
    // The meters, so the panel can show the free allowance burning down rather than
    // letting the operator discover the cap by hitting it.
    remainingAudioSeconds: res.headers.get('x-ratelimit-remaining-audio-seconds'),
    remainingRequests: res.headers.get('x-ratelimit-remaining-requests'),
  });
}
