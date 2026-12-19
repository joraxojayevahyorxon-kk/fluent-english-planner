# Fluent English Planner

A responsive installable web app for a daily routine, next-day planning, reminders, and English speaking practice.

Each account starts with an empty personal schedule, with no fixed activities preloaded from another user. Today and tomorrow can be built separately, edited, and confirmed. The daily planning reminder time is configurable. The speaking coach accepts typed answers or browser speech recognition and gives feedback on answer length, linking phrases, examples, repetition, common grammar slips, and practice dimensions.

## Run locally

```sh
npm ci
npm run dev
```

## Build

```sh
npm run build
npm run preview
```

## Deploy the website

Open **Actions → Deploy to GitHub Pages → Run workflow** to publish the current `main` branch:

<https://joraxojayevahyorxon-kk.github.io/fluent-english-planner/>

On iPhone or iPad, open the site in Safari, tap **Share**, then **Add to Home Screen**. Plans are stored in that browser on that device. The planning reminder appears while the app is open; scheduled background push and account-based cross-device sync are not included.

## Connect the Gemini speaking teacher

The public Pages site cannot safely hold an AI key. The Gemini key is read only by the Cloudflare Worker in `functions/worker`.

1. Create a Gemini API key in Google AI Studio and a Cloudflare account with Workers and a `workers.dev` subdomain enabled.
2. In the GitHub repository, open **Settings → Secrets and variables → Actions**. Add repository secrets `GEMINI_API_KEY` and `CLOUDFLARE_API_TOKEN`, and add the repository variable `CLOUDFLARE_ACCOUNT_ID`.
3. Give the Cloudflare API token permission to edit Workers. In **Actions**, run **Deploy Gemini speaking coach**. The run log prints the Worker base URL.
4. Add that base URL as the repository variable `GEMINI_COACH_URL` (for example, `https://fluent-english-coach.example.workers.dev`).
5. In **Actions**, run **Deploy to GitHub Pages** again so the website uses the Worker URL.

The app shows **Gemini AI connected** after the Worker health check succeeds. Without the URL configured, it continues to use its offline speaking feedback. The Worker restricts browser origins, limits input sizes, and applies a basic per-IP request throttle; set usage limits for the Gemini key in Google AI Studio as an additional safeguard. Do not put the Gemini key in frontend code or paste it into chat.

## Enable account login and cross-device sync

The app uses Supabase email/password and Google authentication. Supabase configuration is optional: until it is configured, plans continue to work in local browser storage.

1. Create a Supabase project.
2. Run `supabase/migrations/20261219193000_create_daily_plans.sql` in the Supabase SQL Editor.
3. In **Authentication → Providers**, enable Email and Google. Add the GitHub Pages URL to the allowed redirect URLs.
4. In GitHub repository variables, add `SUPABASE_URL` and `SUPABASE_ANON_KEY` (from Supabase **Project Settings → API**). These are public browser values; never add the service-role key.
5. Redeploy the website with **Actions → Deploy to GitHub Pages**.

Google sign-in also requires the provider client ID and secret from Google Cloud, configured inside Supabase.

Add this exact Supabase callback URL in Google OAuth and Supabase provider settings:

`https://<project-ref>.supabase.co/auth/v1/callback`

Also add `https://joraxojayevahyorxon-kk.github.io/fluent-english-planner/` as an allowed redirect URL.
