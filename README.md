# StudentPulse AI — Career Readiness & Skill Intelligence Platform

StudentPulse AI connects academic performance, evidence-verified technical skills, project deliverables, mock interview rubrics, and career roadmaps into a persistent, database-driven SaaS platform.

## Architecture
- **Frontend (`frontend/`)**: React 19 + TypeScript + Vite + Tailwind CSS v4 + Recharts + Framer Motion + Lucide Icons.
- **Backend (`backend/`)**: Python 3.11 + FastAPI + SQLAlchemy 2.x + Alembic + Supabase Auth identity verification + Deterministic Scoring Engine + Groq/Gemini/Hugging Face AI Provider Abstraction.
- **Database**: PostgreSQL (via `DATABASE_URL` in production/Docker) or local SQLite (`sqlite:///./studentpulse.db`).

## Local Setup

### 1. Backend Setup & Alembic Migrations
```powershell
cd backend
copy .env.supabase.example .env
.\.venv\Scripts\alembic.exe upgrade head
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

### 2. Frontend Setup
```powershell
cd frontend
copy .env.supabase.example .env
npm.cmd install
npm.cmd run dev
```

### 3. Run Automated Tests
```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```

## Student Community
The Community area is available at `/app/community` with an opt-in activity leaderboard, student discovery, public profiles, connection requests, blocking, and reporting. All Community visibility preferences default to off; students choose which profile details to share. Rankings use activity points and never expose individual academic marks or readiness scores.

Demo / Sample Data supports CRUD actions using per-user browser `sessionStorage`. Changes survive reloads in the same tab session and are cleared when that session ends; they are never written to backend user tables. Demo document entries store file metadata only and do not upload or retain document contents. My Data mode is available after profile setup.

### Supabase Authentication and private documents

The browser supports Supabase Auth with Google OAuth and email/password, using only the publishable key. FastAPI verifies every Supabase access token against Supabase Auth and maps the verified UUID/email to the existing numeric `users.id`; existing data remains associated with that internal ID. First sign-in defaults to Demo / Sample Data. Users must explicitly confirm their profile setup before enabling My Data.

Enable Google and Email providers in the Supabase Dashboard. For Google, add the Supabase callback URL (`https://<project-ref>.supabase.co/auth/v1/callback`) to the Google OAuth client. Allow the app callback URLs (`http://localhost:5173/auth/callback`, `http://127.0.0.1:5173/auth/callback`, and the production frontend callback) in Supabase Auth redirect settings; also allow the matching password-recovery callbacks at `/auth/callback?flow=recovery`.

For local development, Vite reads frontend variables from `frontend/.env.local`, not `backend/.env` or `backend/.env.example`. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` there, then restart Vite. Set the same project URL and publishable key as `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in `backend/.env` for FastAPI token verification. A publishable/anon key is intended for browser use; never use the service-role key in a `VITE_` variable.

Create a **private** Supabase Storage bucket named `student-documents` (or set `SUPABASE_STORAGE_BUCKET`). Document objects are stored beneath a per-user path and are accessed only by the backend with the service-role key. Production uploads fail closed if Supabase Storage credentials are missing; they are never written to ephemeral local disk.

Safe Supabase templates are provided as `backend/.env.supabase.example` and `frontend/.env.supabase.example`. Keep actual local values in ignored `.env`/`.env.local` files, not in example templates.

### Render Backend Environment
Set these variables in the Render backend service. Keep the Supabase service-role key and AI provider keys exclusively in backend environment settings. Never create a `VITE_GROQ_API_KEY`, `VITE_SUPABASE_SERVICE_ROLE_KEY`, or expose backend credentials to the frontend.

| Variable | Required value |
| --- | --- |
| `ENVIRONMENT` | `production` |
| `JWT_SECRET` | Unique secret with at least 32 characters |
| `DATABASE_URL` | PostgreSQL SQLAlchemy URL using `psycopg2` and SSL, e.g. `postgresql+psycopg2://postgres.<project-ref>:<url-encoded-password>@<pooler-host>:5432/postgres?sslmode=require` |
| `SUPABASE_URL` | Supabase project URL (`https://<project-ref>.supabase.co`) |
| `SUPABASE_PUBLISHABLE_KEY` | Supabase publishable/anon key used by backend Auth verification |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service-role key, secret |
| `SUPABASE_STORAGE_BUCKET` | Private document bucket name, normally `student-documents` |
| `CORS_ORIGINS` | Your deployed frontend origin |
| `AI_PRIMARY_PROVIDER` | `groq` |
| `GROQ_API_KEY` | Groq API key, set as a secret |
| `GROQ_MODEL` | `openai/gpt-oss-120b` (or another supported Groq model) |

Set these in the frontend build environment:

| Variable | Required value |
| --- | --- |
| `VITE_API_URL` | Deployed backend API base URL ending in `/api/v1` |
| `VITE_SUPABASE_URL` | Same Supabase project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Same publishable/anon key; never the service-role key |

`GEMINI_API_KEY`, `GEMINI_MODEL`, `HUGGINGFACE_API_KEY`, and `HUGGINGFACE_MODEL` remain available for intentional future provider changes. The application does not automatically route requests to a different provider when Groq is unavailable; AI features use the deterministic fallback instead.

External AI analysis is opt-in and off for new and existing accounts until the user enables it in Settings. Skill evidence supplied directly by a user is unverified; only server-linked assessment/project records affect the verified score. Legacy or detached evidence is retained and marked for review.

The container starts Uvicorn on Render's `PORT` and does not run database migrations at application startup. Review the migration chain, then configure `alembic upgrade head` as an explicit pre-deploy operation when you intend to change the production schema. The identity/data-mode and AI-consent/evidence-provenance migrations have not been applied to production by this repository change.

Local Docker Compose defaults to development mode and requires `POSTGRES_PASSWORD`, `DATABASE_URL`, and `JWT_SECRET` to be supplied in the local environment or an ignored Compose `.env` file. Point `DATABASE_URL` at the Compose `postgres` service. Run reviewed local migrations explicitly, for example with `docker compose run --rm backend alembic upgrade head`; the normal app container only starts the API.

Configure Supabase OAuth, Render secrets, the private Storage bucket, and frontend build variables manually; this repository change does not configure or deploy production services.
