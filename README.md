# Hackportal

Single-event management portal. Next.js App Router, TypeScript, Tailwind CSS, Supabase Auth, Postgres and private Storage. Strictly light UI.

## Setup

1. Install Node.js 22, then `npm install` in this repository.
2. Create a Supabase project. Run all SQL migrations in `supabase/migrations/` in numerical order using the SQL editor or Supabase CLI migration workflow. Existing deployments only need to apply new migrations once.
3. Copy `.env.example` to `.env.local` and fill in your project URL, anon key, service role key, admin email and password (use a strong password in production). Never commit `.env.local`.
4. Set `NEXT_PUBLIC_SITE_URL=http://localhost:3000`. Configure Supabase Auth Site URL and allowed redirect URLs including `http://localhost:3000/auth/callback`. Enable email confirmation and configure SMTP for real delivery.
5. Run `npm run seed:admin` once, then `npm run dev`. Visit `http://localhost:3000/login` to configure your event.

## Workflow

### Notification center

Apply `006_notifications.sql` once after the earlier migrations. It records role/recipient-scoped notifications and read receipts, with published announcements delivered via native browser notifications when the recipient opts in. Other operation notifications stay in the portal, with a notification list and short in-page alerts. Click the notification bell and enable system announcements on HTTPS. The connected open portal tab delivers live notifications; receiving entirely new announcements while all tabs are closed would require Web Push subscriptions and a server-side push sender, which this implementation does not yet include.

### Performance migration

Apply `005_workspace_performance.sql` to batch each workspace module's data in one request. The function runs under the signed-in user's existing row-level security policies; it does not expose private data or cache it across accounts. Older deployments continue to use the previous table queries until this migration is installed.

### Live participant and judge updates

Apply `004_workspace_realtime.sql` once in Supabase. It publishes lightweight, role-protected change notifications; connected workspaces automatically fetch fresh, authorized data for the affected module. A periodic revision check also recovers missed notifications after a disconnect. Draft problems and unpublished leaderboard scores are never included in the notification payload. Published leaderboard snapshots remain frozen until the organizer republishes.

### Email verification

Apply migration `003_email_verification.sql` before deploying the OTP flows. Configure `BREVO_API_KEY`, `BREVO_SENDER_EMAIL` (a verified sender in Brevo), and optionally `BREVO_SENDER_NAME` and a dedicated random `OTP_HMAC_KEY` in `.env.local` or server environment. Do not expose these variables publicly. Disable direct public Auth signup in the Supabase dashboard; the portal creates participant accounts server-side after email verification. OTPs expire in ten minutes; requests are limited per email and purpose, and verification allows five attempts per code. Publishing a problem makes it visible; enabling problem selection separately allows registered participants to request a second email OTP and reserve a slot only after verification. Migration 003 disables selection until the organizer explicitly enables it.

Admin opens registration and configures event information. Participants sign up and register as individual or team. Admin publishes capacity-limited problem statements, creates dynamic rounds, assigns judges and eligible teams, and opens submissions. Participants submit projects and files. Judges score assigned teams. The admin previews round or overall rankings, adjusts scores separately from judge evaluations, and publishes snapshots. Participant results remain unchanged until republished.

## Validation

Run `npm run test`, `npm run typecheck`, `npm run lint`, and `npm run build`. Ranking unit tests require only Node. For integration verification, configure a disposable Supabase project, create admin and participant accounts, then exercise registration, problem selection at capacity, round assignment, file upload, judging and leaderboard publication. Verify role restrictions and simultaneous slot reservation using separate participant sessions.

## Deploy on Vercel

Import the repository, use Next.js framework preset, add the same Supabase environment variables in Vercel (excluding administrator setup password after seeding), and set `NEXT_PUBLIC_SITE_URL` to the HTTPS deployment URL. Add that domain and auth callback to Supabase redirect settings. Run the migrations and administrator seed before inviting participants. Set Storage upload limits according to event requirements.

## Implementation status

The source includes core workflows, SQL migrations with RLS and transaction functions, private attachment uploads and signed downloads, Realtime refresh, and ranking tests. Dependency installation and external integration verification require working npm/network access and Supabase credentials. Features still requiring further work before a production event include resumable uploads, attachment replacement, advanced pagination/filtering, registration/member editing, configurable score-edit policy, timezone conversion outside India, rate limiting, notification read receipts, and full automated integration/end-to-end coverage. Do not use for a live event until those requirements and security policies are verified.
