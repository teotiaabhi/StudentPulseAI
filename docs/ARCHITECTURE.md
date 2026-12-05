# StudentPulse AI — Product Architecture, Sitemap & Design System

## 1. Product Vision & Core Intelligence Loop
**StudentPulse AI** transforms fragmented student data into verifiable career-readiness intelligence.

**Core Workflow:**
`Student Data → Evidence Collection → Skill Analysis → Deterministic Scoring + AI Insights → Personalized Action Plan → Progress Tracking → Career Readiness`

Five core questions answered across every module:
1. **Where do I currently stand?** — Unified Career Readiness Index (weighted across available evidence).
2. **What are my strongest skills?** — Evidence-verified proficiency rankings (assessments, projects, interviews).
3. **Which skills are missing or underdeveloped?** — Target-role gap comparison (explicitly separating self-reported vs. evidence-backed skills).
4. **What should I improve next?** — Traceable, prioritized action plan with effort estimates and source evidence links.
5. **How ready am I for my target career?** — Role-specific readiness score, milestone roadmap, and mock interview rubric benchmarks.

---

## 2. Sitemap & Route Architecture

### Public & Authentication Routes
- `/` — **Public Landing Page**:
  1. Navbar (`Product`, `Features`, `How It Works`, `About`, `Sign In`, `Get Started`)
  2. Hero ("Understand Your Skills. Build Your Future.") + interactive live dashboard preview widget
  3. Problem Statement (fragmented grades, unverified resumes, blind interview prep)
  4. Unified Solution Architecture
  5. 6-Module Feature Showcase
  6. 4-Step Workflow (`Add Evidence → Analyze Skills → Get AI Insights → Improve Readiness`)
  7. Interactive Dashboard Preview (switchable roles/tabs)
  8. Sample Student Stories (explicitly marked as illustrative sample profiles)
  9. Final CTA
  10. Professional Footer
- `/login` — Sign In (includes one-click demo student access)
- `/signup` — Account Creation
- `/forgot-password` — Password Recovery Flow
- `/onboarding` — 4-Step Student Onboarding (Profile & Academic Details → Technical Interests & Current Skills → Target Career Role → Career Goals)

### Authenticated Application Shell (`/app/*`)
Persistent top bar (personalized greeting, `⌘K` global search, notifications popover, profile menu) + responsive collapsible sidebar + mobile bottom/drawer nav:
- `/app` — **Student Dashboard Overview**: Readiness gauge (transparent score + methodology badge), 4 dimension summary cards, skill overview bars, interactive academic trend chart, AI recommendations, priority action plan, recent activity, upcoming goals.
- `/app/academics` — **Academic Performance Module**: Assessment history, subject breakdown, interactive trend charts, topic strengths/weaknesses, Add Assessment modal, Assessment Detail view (`/app/academics/:id`).
- `/app/skills` — **Skill Intelligence Module**: Skill inventory, category filters, Radar chart (Current vs. Target Role), category distribution chart, Verified vs. Self-Reported evidence inspector, add/update skill claim.
- `/app/projects` — **Projects & Evidence Module**: Portfolio grid, Add/Edit Project modal, Project Detail view (`/app/projects/:id`), skill tagging, evidence attachments/URLs, AI-assisted rubric evaluation.
- `/app/interview` — **AI Interview Coach**: Role/Difficulty/Category selector, question generator, structured answer workspace, rubric-based evaluation (Relevance, Technical Accuracy, Clarity, Structure — no fabricated voice confidence), Interview History & Analytics.
- `/app/insights` — **AI Insights & Personalized Action Plans**: Evidence-traceable skill gaps, academic diagnostics, project suggestions, prioritized action cards with time estimates & completion state.
- `/app/roadmap` — **Career Roadmap**: Target role switcher (e.g., Software Engineer, SOC Analyst, Data Analyst, Cloud Engineer), current vs. target comparison, milestone timeline, recommended projects & certifications.
- `/app/settings` — **Settings & Profile**: Personal info, academic profile, career targets, notification preferences, privacy controls, account & data reset/export.

---

## 3. Design System Tokens

| Token | Value | Usage |
| :--- | :--- | :--- |
| `--color-primary` | `#4338CA` | Deep Indigo — primary actions, active states, primary chart series |
| `--color-secondary` | `#7C3AED` | Electric Violet — AI intelligence highlights, subtle gradient accents |
| `--color-accent` | `#38BDF8` | Sky Blue — secondary telemetry, comparison lines |
| `--color-bg` | `#F8FAFC` | Soft Off-White — main canvas background |
| `--color-surface` | `#FFFFFF` | Card surface with `1px solid #E2E8F0` border |
| `--color-dark-surface` | `#0F172A` | Deep Navy — hero dashboard contrast widget, dark insight headers |
| `--color-success` | `#10B981` | Emerald — verified skills, upward trends, completed milestones |
| `--color-warning` | `#F59E0B` | Amber — partial readiness, pending actions |
| `--color-danger` | `#F43F5E` | Rose — critical skill gaps, below-threshold alerts |

**Typography**: `Plus Jakarta Sans` & `Inter` with `tabular-nums` (`font-variant-numeric: tabular-nums`) on all analytics, scores, and percentages.

---

## 4. Transparent Scoring & Recommendation Engine (Python)

### Career Readiness Score Formula
Each dimension produces a normalized score `0–100` **only when evidence exists**. Missing dimensions are excluded from the denominator and re-weighted across present dimensions (`missing != 0`), with coverage confidence displayed alongside the score:

- **Academic Performance (`w = 0.25`)**: Weighted average of recent normalized assessment scores + momentum delta.
- **Technical Skill Evidence (`w = 0.30`)**: Target-role skill coverage where each skill score is bounded by verifiable evidence (assessments, projects, interviews) rather than unverified self-claims.
- **Project Experience (`w = 0.25`)**: Active/completed projects aligned to target role skills, evidence artifacts (GitHub/demo/docs), and project evaluation scores.
- **Interview Performance (`w = 0.20`)**: Average structured rubric score across completed mock interview sessions.

### Evidence-Grounded Recommendations
Every generated recommendation stores:
- `source_evidence`: exact assessment IDs, project IDs, or missing evidence records
- `identified_gap`: quantitative delta against target role benchmark
- `recommended_action`: concrete task
- `priority`: `high` | `medium` | `low`
- `expected_outcome`: measurable readiness impact
- `mode`: `"deterministic-engine"` or `"llm-enriched"` (never disguising deterministic rules or demo data as live LLM output).

---

## 5. System Architecture

```
frontend/ (React 19 + TypeScript + Vite + Tailwind CSS + Recharts + Framer Motion)
  ├── src/components/ui/       # Reusable design-system primitives (Card, Badge, Button, Modal, Skeleton, Toast)
  ├── src/components/charts/   # ReadinessGauge, SkillRadar, AcademicTrendChart, CategoryBarChart
  ├── src/components/layout/   # AppShell, Sidebar, TopNav, GlobalSearchModal, NotificationsPopover
  ├── src/services/api.ts      # Typed REST client + graceful local demo state sync
  └── src/pages/               # Public, Auth, Onboarding, and 8 core Dashboard modules

backend/ (Python 3.11 + FastAPI + SQLAlchemy + Pydantic)
  ├── app/core/config.py       # PostgreSQL DATABASE_URL with SQLite local fallback, JWT auth, LLM key config
  ├── app/models/              # SQLAlchemy ORM (User, Assessment, Skill, SkillEvidence, Project, InterviewSession, ActionItem, ActivityLog)
  ├── app/services/scoring.py  # Deterministic Readiness & Skill Verification Engine
  ├── app/services/insights.py # Evidence-traceable Gap & Action Plan Generator
  ├── app/services/llm.py      # Provider-agnostic LLM abstraction with structured JSON & deterministic fallback
  └── app/api/routes/          # REST endpoints (/auth, /dashboard, /academics, /skills, /projects, /interviews, /insights, /roadmap, /settings)
```
