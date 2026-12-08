# LaneOS setup guide

How to get every key and tool. Do these in order. Secrets go in the `.env` files, which git ignores; never commit or share them.

Websites and limits can change. If a screen differs from the steps below, follow the provider's own current instructions.

## 1. Gemini API key (needed for real AI)

1. Open https://aistudio.google.com/apikey and sign in with a Google account.
2. Click **Create API key** and pick or create a project.
3. Copy the key.
4. Put it in `ai-agents/.env`: `GEMINI_API_KEY=your-key`.
5. Free tier: rate-limited (a few requests per minute). Fine for demos.

## 2. Supabase (database, vectors, file storage)

1. Dashboard: https://supabase.com/dashboard, open your LaneOS project.
2. Connection strings: **Project Settings → Database**. `DATABASE_URL` is the transaction pooler (port 6543), `DIRECT_URL` the session pooler (port 5432).
3. Enable vectors (needed for RAG): **Database → Extensions →** search `vector` and enable it.
4. Storage (for production uploads): **Storage → New bucket →** name `laneos-files`, keep it **private**. Then in `backend/.env` set `STORAGE_DRIVER=supabase`, `SUPABASE_URL`, `SUPABASE_SERVICE_KEY` and `SUPABASE_BUCKET=laneos-files`.
5. API keys for storage: **Project Settings → API**. Use the `service_role` key only on the server, never in the frontend.

## 3. JWT secret and service key (you generate these)

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Run it twice. Use one value for `JWT_SECRET` and the other for `AI_SERVICE_API_KEY` (backend) and `SERVICE_API_KEY` (AI service); the last two must match.

## 4. Sarvam AI key (optional, voice complaints)

1. Go to https://www.sarvam.ai and open the developer dashboard (https://dashboard.sarvam.ai).
2. Sign up and create an API key.
3. Put it in `ai-agents/.env`: `SARVAM_API_KEY=...`.
4. Starter credits are free. Clips are limited to about 30 seconds.

## 5. Gmail app password (optional, emails)

1. Turn on 2-step verification for the Gmail account: https://myaccount.google.com/security.
2. Open https://myaccount.google.com/apppasswords, create a password named `LaneOS`.
3. In `backend/.env`: `SMTP_USER=you@gmail.com` and `SMTP_PASSWORD=the-16-character-password`.

## 6. Upstash Redis (optional, only if needed)

1. Sign up at https://upstash.com and create a Redis database (free plan, pick the region nearest your servers).
2. Copy the `rediss://...` URL.
3. Put it in `REDIS_URL`. Leave it empty to use the in-memory fallback.

## 7. Local tools to install

| Tool | How |
|---|---|
| Python 3.12 (recommended) | https://www.python.org/downloads/ . Create the venv with `py -3.12 -m venv .venv` |

## 8. Deployment

The website runs on Vercel; the backend and AI service run on one Linux server (for example AWS EC2) with Docker.

1. **Website (Vercel):** https://vercel.com → Add New Project → select the repository → set Root Directory to `frontend` → add `NEXT_PUBLIC_API_URL` with the server's HTTPS address. Every push to `main` deploys it again.
2. **Server:** install Docker, copy the project, and create two settings files next to `docker-compose.prod.yml`: `.env.backend` (backend values from `.env.example`) and `.env.ai` (AI service values). They are never committed.
3. **Start it:** `SITE_ADDRESS=api.example.com docker compose -f docker-compose.prod.yml up -d --build`. Caddy gets and renews the HTTPS certificate; only ports 80 and 443 are open.
4. Set `CORS_ORIGINS` in `.env.backend` to the Vercel address, and run `npm run db:deploy` (in `backend/`) against the production database once.

## 9. Check everything works

```powershell
cd ai-agents; .\.venv\Scripts\python -m evals.run_evals
cd ..\backend; npm run typecheck; npm run lint
cd ..\frontend; npm run typecheck; npm run lint
```

Then open http://localhost:4000/health and http://localhost:8000/health; both answer with an `ok` status.

## 10. Maps and Google sign-in (optional)

- Travel time for parts: free key from https://openrouteservice.org in `backend/.env` as `ORS_API_KEY`. Sample warehouses: `npm run db:seed:warehouses`.
- Google sign-in: enable the Google provider in Supabase Auth, then set `NEXT_PUBLIC_SUPABASE_URL` in the website's environment to the same value as `SUPABASE_URL`.

## 11. Sample accounts for local use

Created by `npm run db:seed`, all with the password `Laneos@123`: `customer@laneos.dev`, `technician@laneos.dev`, `admin@laneos.dev`. Remove them before any public deployment.

## 12. Part hint for follow-ups (optional)

To let the AI service run your own complaint model, install its packages and keep the file at `aiml/complaint_model.joblib` (or set `COMPLAINT_MODEL_PATH` in `ai-agents/.env`). Without it, every reported problem says "Advisor to check".

```powershell
cd ai-agents; .\.venv\Scripts\pip install -r requirements-model.txt
```

The model file is a Python pickle: only use one your own team trained.
