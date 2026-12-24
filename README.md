# LauraAdmin 👑 v1.4

The owner console for the whole LauraTV ecosystem: **Android app, website and the ibrax server**. Runs as an Android app and as a website (same code).

## Screens

- **Overview**: maintenance status, ibrax health, live audience (Android vs website), 14-day chart.
- **Broadcast**: announcements and maintenance mode, shown on Everyone / Android app / Website, with scheduling and a live preview.
- **Releases**: the APK people are asked to update to (paste the GitHub release link), mandatory flag, test link.
- **Servers**: wake ibrax, diagnostics, restart/redeploy, keep-alive, and turn players on/off or reorder them per platform.
- **Activity**: log of every change.
- **Settings**: website dev-tools guard, account, about.

## Setup

1. Supabase project, owner account, then add its UUID to `public.admin_users`.
2. In the SQL editor run, in order: `laura_admin_schema.sql`, `migration_002` to `migration_004`, then the new ones:
   - `migration_005_web_control.sql`: website audience, `app_config` table (remote settings)
   - `migration_006_admin_tools.sql`: mandatory flag + activity log
   - `migration_007_keepalive.sql`: keep ibrax awake (needs pg_cron and pg_net, both on by default in Supabase)
   - `migration_008`, `migration_009`: TV platform, "Report a problem"
   - `migration_010_sync_and_health.sql`: sync codes (phone, TV, website), shared server health, reports-by-server chart
3. `cp .env.example .env` and fill in the Supabase URL, anon key and owner email. `EXPO_PUBLIC_API_BASE_URL` is the ibrax API.
4. `npm install` (the repo has an `.npmrc` with `legacy-peer-deps=true`, needed for Expo 57 peer ranges)
5. Android: `npx expo run:android`. Web: `npm run web` (dev) or `npm run build:web` (output in `dist/`).

## Web console on Vercel

Import the repo/folder, add the three `EXPO_PUBLIC_*` env vars, and deploy. `vercel.json` already sets the build and keeps it out of search engines. In Supabase turn off public sign-ups (Authentication, Providers, Email) so only you can log in.

## Restart / Redeploy ibrax (optional)

Wake up and Check work with no setup. For Restart and Redeploy:

1. In Render create an API key (Account settings, API Keys) and copy the service id (`srv-...`) from the ibrax service URL.
2. `supabase secrets set RENDER_API_KEY=rnd_xxx RENDER_SERVICE_ID=srv-xxx`
3. `supabase functions deploy ibrax-control`

The key lives only in Supabase. The function checks you are the owner before doing anything.

## Keep-alive

After migration 007, flip **Servers, Keep-alive** on. Supabase pings `/health` every 10 minutes so Render's free tier doesn't sleep.

## App icon

`assets/icon.png`, `adaptive-icon.png`, `splash-icon.png`, `favicon.png`. Android launcher files are already regenerated; after replacing the images run `npx expo prebuild --clean` to regenerate them.

## Security

Never put a service-role key in this app. All writes are protected by Supabase RLS and the `admin_users` allow-list. The website dev-tools redirect is a deterrent, not protection.
