# Soft Innovations website

## Run locally
1. `cp .env.example .env` and fill it in (Aiven connection details; paste the CA certificate into DB_CA in double quotes).
2. `npm install && npm run dev` starts the API on port 3000.
3. `npx wrangler dev` serves the site on port 8787.

## Deploy
- **Render:** web service from GitHub, build `npm install`, start `npm start`, add the variables from `.env.example`.
- **Cloudflare:** set `API_URL` in `public/config.js` to the Render URL, then `npx wrangler deploy`.
- Set `FRONTEND_ORIGIN` to your site's address(es), comma separated, without a trailing slash.
- For Google sign-in, set the same client ID in `config.js` and on Render.
- Add your logo as `public/assets/logo.png`.

Staff panel: `/admin.html`. Use a long ADMIN_PASSWORD and a random JWT_SECRET.
