# Soft Innovations website

## Run locally
1. `cp .env.example .env` and fill it in (Aiven connection details; paste the CA certificate into DB_CA in double quotes).
2. `npm install && npm run dev` starts the API on port 3000.
3. `npx wrangler dev` serves the site on port 8787.

## Deploy
- **Render:** web service from GitHub, build `npm install`, start `npm start`, add the variables from `.env.example`, including `GEMINI_API_KEY`.
- **SoftInnov Assistant:** the public floating assistant is loaded by `public/navigation.js` on public pages and excluded from `/admin.html`. Its browser UI is `public/assistant.js`; requests go to `/api/assistant` in `server.js`, which calls Gemini `gemini-3.1-flash-lite`. Set `GEMINI_API_KEY` in the Render service environment (or in your local, untracked `.env` file). Do not put a real key in `.env.example`, frontend JavaScript, or GitHub.
- **Cloudflare:** set `API_URL` in `public/config.js` to the Render URL, then `npx wrangler deploy`.
- Set `FRONTEND_ORIGIN` to your site's address(es), comma separated, without a trailing slash.
- For Google sign-in, set the same client ID in `config.js` and on Render.
- Add your logo as `public/assets/logo.png`.

Staff panel: `/admin.html`. Use a long ADMIN_PASSWORD and a random JWT_SECRET.

## Public website pages
The Cloudflare Pages/Workers static site is served from `public/`.

- `index.html` — home
- `services.html` — service directory
- `security-energy.html` — security and energy
- `technology.html` — internet, hardware and support
- `software.html` — software development and hosting
- `media.html` — videography and photography
- `about-contact.html` — company profile and service request form
- `track.html` — request tracking

Privacy policy and terms are linked from the footer. The staff dashboard remains at `/admin.html`.
Shared sidebar navigation is in `public/navigation.js`; shared styles are in `public/style.css`.
The browser icon is `public/assets/favicon.png` (the older `favicon.ico` file contains PNG data, so pages now reference the correctly named PNG).
