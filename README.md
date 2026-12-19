# Fluent English Planner

A responsive installable web app for a daily routine, next-day planning, reminders, and English speaking practice.

The default schedule follows the requested routine from 05:00 wake-up through 22:00 sleep. Tomorrow's plan can be edited and confirmed, and the daily planning reminder time is configurable. The speaking coach accepts typed answers or browser speech recognition and gives feedback on answer length, linking phrases, examples, repetition, and common grammar slips.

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

## Deploy

Pushing to `main` builds and deploys the app to GitHub Pages:

<https://joraxojayevahyorxon-kk.github.io/fluent-english-planner/>

On iPhone or iPad, open the site in Safari, tap **Share**, then **Add to Home Screen**. Plans are stored in that browser on that device. The reminder appears while the app is open; background push delivery, account-based cross-device sync, and a connected generative AI service need backend setup and are not included yet.
