# VexaBots Outreach Tool - Project Context

## Tech Stack
- Next.js 16.3.5 (App Router, Turbopack)
- TypeScript
- Supabase (PostgreSQL + RLS)
- Playwright (E2E testing)
- Telnyx WebRTC (voice calling)
- Tailwind CSS

## Dev Server
- URL: http://localhost:3000
- Login admin: asad@vexabots.com / test1234
- Login member: asadisdying007@gmail.com / test1234

## Test Commands
- Typecheck: npx tsc --noEmit
- E2E: npx playwright test
- Dev: npm run dev

## File Structure
- src/app/dashboard/ - All dashboard pages
- src/app/api/ - API routes
- src/components/ - Reusable components
- src/hooks/ - Custom React hooks
- src/lib/ - Utilities

## Critical Rules
- Never commit secrets or API keys
- Telnyx API keys are server-side only
- Supabase service_role key never exposed client-side
- Always run typecheck before committing
- Use upsert with onConflict for linkedin_leads and leads tables
- Branch: refactor/my-queue-workspace

## Design system ("Console")
The UI is a dark operations console, not a generic dark SaaS theme. All of it lives in
`src/app/globals.css`; components must never hardcode a hex value.

- Palette tokens: `--ground` #050607, `--panel` #0a0c0d, `--panel-2` #0e1113,
  `--panel-3` #16191b, `--line`/`--line-2` hairlines, `--ink`/`--ink-2`/`--ink-3` text.
- One signal colour: `--lime` #c8f751, meaning "live / actionable". Accents each carry a
  state and are never decorative: `--amber` waiting, `--red` blocked, `--cyan` booked (the
  Book meeting action uses cyan, because it creates the booked status), `--violet` in-flight.
- Text on any saturated fill uses `text-on-fill` (#0a0d05), never `text-foreground`. A tinted
  badge is `bg-<accent>/20 text-<accent>`; a solid `bg-<accent> text-<accent>` is invisible.
- The old semantic names (`--background`, `--secondary`, `--muted`, `--primary`, `--accent`,
  `--text-*`) are aliases onto the console palette, so existing utilities keep working.
- Type is monospace everywhere (JetBrains Mono, loaded via `next/font/google` as
  `--font-jetbrains`). Radii are 3px and shadows are suppressed, both forced in
  `@layer utilities`; rounded corners and drop shadows are the generic tell.
- Component classes in `@layer components`: `.eyebrow`, `.panel`, `.panel-head`, `.panel-foot`,
  `.list-head`, `.list-row`, `.field`, `.note`, `.key`, `.tok`.
- Lists are ruled, not stacked cards: one `.panel`, a `.list-head` strip, then `.list-row`
  items separated by hairlines. Never a `space-y-*` pile of rounded cards. Filter bars are a
  single `.panel` with `.field` controls, not their own padded card.
- Readability floor: body/secondary text is `--ink-2` (6.65:1 on the ground). `--ink-3` is
  2.68:1 and is for uppercase letterspaced micro-labels only, never for sentences.
- Status badges are `inline-block whitespace-nowrap` with the tinted `bg-<accent>/20
  text-<accent>` pair. They are uppercase and letterspaced, so without `whitespace-nowrap`
  a two-word label like "No Answer" wraps onto a second line inside a table cell.
- Distribution/mix charts use `Dashboard/DistributionChart` (its own file, so it can be
  rendered against fixtures): a 100% share strip on top, then per-category bars scaled
  against the largest category, with the count and share always printed. Cyan is reserved
  for the LinkedIn cohort in `SOURCE_FILL` so a "linkedin" source cannot collide with it.
- Ambient background: `src/components/ui/ConsoleBackground.tsx` (diagonal beams, pulsing dot
  grid, scanlines, cursor glow). Mounted once in the dashboard layout and on the login page.
  Removed entirely under `prefers-reduced-motion`.
- Status colours come from `STATUS_COLORS` in `src/lib/types.ts` as complete class strings
  (text + border + tint). Never derive one class from another.
- Shell layout is a fixed viewport: 42px top bar, left sidebar, scrolling main, 30px status
  bar. Do not go back to `min-h-screen` plus a sticky footer; the footer overlaps the sidebar.
- Calling is My Queue only. No dial UI on the leads list, lead detail, or LinkedIn pages.

## DB Tables (public schema)
- leads: main leads table (place_id unique)
- linkedin_leads: LinkedIn leads (place_id conflict key)
- tech_stack: tech stack per place_id
- call_logs, lead_activities, assignment_log, assignment_history, lead_status_history
- call_charges: one row per Telnyx detail record (webrtc / sip-trunking / recording), holding billed_sec and cost. One call has several, because Telnyx bills it on several lines. Admin-only read.
- profiles, team_members, assignment_limits

## Telnyx billing and recordings
- `TELNYX_ACCESS_TOKEN` (server) reads the account: detail records for cost, recordings for audio.
- `POST /api/telnyx/sync` (admin) pulls both and attaches them to call_logs: `billed_seconds`, `cost_usd`, `telnyx_recording_id`. `GET` returns the last sync summary. The Call Recordings page runs it on load when the data is over 15 minutes old.
- `GET /api/recordings/[callLogId]` (admin) mints a fresh presigned mp3 URL on demand, because the ones Telnyx returns expire in 600 seconds.
- Outbound call rows gain their `telnyx_call_control_id` from the webhook, matched on the dialled number and the time, so the server keeps the call's facts even if the browser tab closes.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
