# Maaldhis Standalone Landing Page

Independent React + TypeScript + Tailwind CSS (Vite) marketing site for **Maaldhis**, decoupled from the core Maaldhis Laravel SaaS application.

## Environment Configuration

Copy `.env.example` to `.env` and set your SaaS application URL:

```env
# Local development example (Herd / Laragon)
VITE_SITE_URL=https://maaldhis-landing.test
VITE_APP_URL=https://maaldhis.test
VITE_LOGIN_PATH=/login
VITE_REGISTER_PATH=/signup
```

`VITE_APP_URL` always points to the **separate** Maaldhis Laravel SaaS domain (for example `https://maaldhis.test` locally, or `https://app.maaldhis.com` in production) so all **Sign In**, **Start Free**, **Get Started Free**, and **Launch Workspace** buttons route cleanly to the SaaS application without sharing cookies, sessions, or routes with the marketing site.

## Local Development & Production Build

```bash
npm install
npx tsc --noEmit
npm run build
```

## Deploying to 20i Hosting (Separate Domain)

1. Run `npm run build`.
2. Upload the contents of `dist/` (which includes `public/.htaccess` for SPA fallback and static asset caching) to your 20i domain's `public_html` directory.

