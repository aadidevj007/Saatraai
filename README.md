<div align="center">

<img src="apps/web/public/favicon.svg" alt="SAATRAAI Orbital Mark" width="96" height="96" />

# SAATRAAI
### Satellite AI for Autonomous Temporal Reasoning and Analysis of Intelligence

**Investigate Earth with Auditable Evidence, Live Open Satellite/Climate Feeds, and Zero Hallucination.**

[![Live App](https://img.shields.io/badge/Live_App-saatraai.vercel.app-0b0c10?style=for-the-badge&logo=vercel)](https://saatraai.vercel.app/)
[![SIH26167](https://img.shields.io/badge/SIH-2026--26167-blue?style=for-the-badge&logo=satellite)](docs/evaluation/sih26167-compliance.md)
[![Next.js](https://img.shields.io/badge/Next.js-16.3-black?style=for-the-badge&logo=next.js)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19-20232a?style=for-the-badge&logo=react)](https://react.dev/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115-009688?style=for-the-badge&logo=fastapi)](https://fastapi.tiangolo.com/)
[![PostgreSQL](https://img.shields.io/badge/PostGIS-16--3.4-336791?style=for-the-badge&logo=postgresql)](https://postgis.net/)
[![MapLibre GL](https://img.shields.io/badge/MapLibre_GL-3D_Terrain-396CB9?style=for-the-badge&logo=maplibre)](https://maplibre.org/)

<p align="center">
  <a href="#-project-overview">Overview</a> •
  <a href="#-team-details">Team</a> •
  <a href="#-system-architecture">Architecture</a> •
  <a href="#-investigation-flow-diagram">Flow Diagram</a> •
  <a href="#-folder-architecture">Folder Map</a> •
  <a href="#-live-visual-tour">Screenshots</a> •
  <a href="#-cloud-deployment">Deployment</a> •
  <a href="#-local-development">Run Locally</a>
</p>

</div>

---

## 🛰️ Project Overview

**SAATRAAI** is an evidence-first Earth observation investigation platform deployed at [saatraai.vercel.app](https://saatraai.vercel.app/). It turns plain-language place-and-time questions into structured, reproducible geospatial investigations backed by live open Earth-data APIs, multi-temporal imagery, contradiction checks, and auditable provenance.

### Core Capabilities

- **Zero-Hallucination Integrity**: Ground truth observations are strictly distinguished from hypotheses and inferences. Missing imagery, unconfigured models (`NOT_IMPLEMENTED`), or simulated demo records are explicitly labeled rather than masked with synthetic confidence scores.
- **Liquid Glass Space UI**: Public showcase and sign-in pages (`/`, `/platform`, `/capabilities`, `/use-cases`, `/technology`, `/auth/sign-in`) feature a frosted liquid-glass interface over an orbital Earth & stars video backdrop with a right-to-left gradient fade.
- **Live Open Earth-Data Integrations**:
  - **Open-Meteo ERA5 Climate Archive**: Real daily precipitation and temperature time-series plotted inside every investigation, plus a **Region Watchlist & Live Anomaly Monitor** on the dashboard.
  - **AWS Earth Search STAC (`sentinel-2-l2a`)**: Live cloud-filtered Sentinel-2 scene discovery with an interactive **Before/After Swipe Curtain** and **Visual RGB Spectral Proxy** inspector.
  - **GDELT 2.0 Global News**: Live dated geospatial news articles matched to the investigation's region and time window.
- **Claim vs. Reality Auditor & Gap Finder**: Cross-checks pasted news/social claims against real Open-Meteo ERA5 rainfall totals and date windows, and identifies exactly what missing evidence is needed to resolve inconclusive hypotheses (`What would resolve this?`).
- **Vertical Investigation Workspace**: Stacked Pipeline & Controls → MapLibre GL Map (toggleable **3D Terrain**, **Spatial Heatmap**, ROI & scene footprints) → **Temporal Aura Timeline** → **Live Earth Data & Fact-Check** → Takeaways, Findings, Reliability & Summary, with one-click **Share Brief** and PDF/JSON/CSV/GeoJSON exports.
- **Real & Flagged Example Investigations**: Dashboard presets demonstrating both verifiable evidence chains and flagged/contradicted claims alongside an interactive **Evidence Graph** (`/graph`).
- **Owner-Only Admin Console (`/admin`)**: Protected by Web Crypto HMAC-signed session cookies (`ADMIN_USERNAME`, `ADMIN_PASSWORD`, `ADMIN_SECRET`) for monitoring backend latency, PostgreSQL/PostGIS/Storage health, OpenRouter/GeoChat availability, and the live model registry (`/admin/models`).

---

## 👥 Team Details

| Name | Register Number | Email |
|:---|:---|:---|
| **Aadidev J** | 99230041022 | [99230041022@klu.ac.in](mailto:99230041022@klu.ac.in) |
| **S Ganesh Kumar** | 99230041090 | [99230041090@klu.ac.in](mailto:99230041090@klu.ac.in) |
| **K Sai Nithi** | 99230041098 | [99230041098@klu.ac.in](mailto:99230041098@klu.ac.in) |

- **Repository**: [https://github.com/aadidevj007/Saatraai](https://github.com/aadidevj007/Saatraai)
- **Live Web App**: [https://saatraai.vercel.app](https://saatraai.vercel.app/)
- **Compliance Matrix**: [docs/evaluation/sih26167-compliance.md](docs/evaluation/sih26167-compliance.md)

---

## 🏛️ System Architecture

```mermaid
flowchart TB
    subgraph Client["🌐 Web Client (Next.js 16 + React 19)"]
        Landing["Liquid Glass Space Landing & Google Sign-In"]
        Dashboard["Vertical Dashboard & Region Watchlist"]
        Workspace["Vertical Workspace (MapLibre 3D, Heatmaps, Swipe, Claim Auditor)"]
        Graph["Interactive Evidence Graph DAG"]
        Admin["Owner Admin Console (/admin & /admin/models)"]
    end

    subgraph Proxy["⚡ Next.js Edge & Server Routes"]
        BackendProxy["/api/backend/[...path] (Resilient Render Cold-Start Proxy)"]
        EarthAPIs["/api/earth/{climate, stac, news}"]
        AdminAuth["/api/admin/auth & Edge Middleware Guard"]
    end

    subgraph External["🌍 Open Earth & AI Providers"]
        OpenMeteo["Open-Meteo ERA5 Archive"]
        STAC["AWS Earth Search STAC (Sentinel-2 L2A)"]
        GDELT["GDELT 2.0 Global News"]
        OpenRouter["OpenRouter Multimodal VLM & Corpus IE"]
    end

    subgraph Backend["🛡️ FastAPI + PostGIS (Render)"]
        FastAPI["FastAPI 0.115 Async Gateway"]
        Postgres[("PostgreSQL 16 + PostGIS 3.4")]
        FileStore[("Object Store (GeoTIFFs & Masks)")]
    end

    Client --> Proxy
    BackendProxy --> FastAPI --> Postgres
    FastAPI --> FileStore
    FastAPI --> OpenRouter
    EarthAPIs --> OpenMeteo
    EarthAPIs --> STAC
    EarthAPIs --> GDELT
```

---

## 🔄 Investigation Flow Diagram

```mermaid
sequenceDiagram
    autonumber
    actor Analyst as Investigator
    participant Web as Next.js Workspace
    participant Earth as Open Earth APIs
    participant API as FastAPI Backend
    participant PostGIS as PostgreSQL / PostGIS

    Analyst->>Web: Ask question (e.g. "Did heavy monsoon rainfall cause flooding in Kerala in Aug 2018?")
    Web->>API: POST /api/backend/api/v1/investigations/auto
    API->>PostGIS: Persist investigation, extracted locations, hypotheses & evidence
    API-->>Web: Return investigation workspace
    par Live Earth Grounding
        Web->>Earth: Fetch Open-Meteo ERA5 daily rainfall & temperature
        Web->>Earth: Search AWS Earth Search STAC (Sentinel-2 L2A scenes)
        Web->>Earth: Fetch GDELT 2.0 dated news articles
    end
    Analyst->>Web: Swipe-compare Sentinel-2 scenes, inspect 3D terrain & audit claims
    Analyst->>Web: Review Evidence Graph (/graph), Gap Finder & export brief/report
```

---

## 📂 Folder Architecture

```text
SAATRAAI/
├── apps/
│   ├── api/                              # FastAPI Backend Service (Python 3.11+)
│   │   ├── alembic/versions/             # 5 PostgreSQL/PostGIS Alembic migrations
│   │   ├── app/
│   │   │   ├── api/routes/               # auth, investigations, queries, reasoning, status, tools
│   │   │   ├── core/                     # Settings, JWT security, OpenRouter/GeoChat config
│   │   │   ├── db/                       # SQLAlchemy engine & session factories
│   │   │   ├── models/                   # PostgreSQL/PostGIS ORM entities
│   │   │   ├── schemas/                  # Pydantic v2 validation contracts
│   │   │   └── tools/                    # Remote sensing registry (8 registered tools) & adapters
│   │   ├── tests/                        # 15 unit & integration test modules
│   │   ├── Dockerfile                    # Container definition for Render deployment
│   │   ├── requirements.txt              # Production Python dependencies
│   │   └── README.md                     # Backend operational runbook
│   │
│   └── web/                              # Next.js 16 Web Application (31 routes, TypeScript)
│       ├── public/                       # Orbital Earth loop video, favicon, textures
│       ├── src/
│       │   ├── middleware.ts             # Web Crypto HMAC guard for /admin/*
│       │   ├── app/
│       │   │   ├── (app)/                # Protected workspace (dashboard, investigations, projects, datasets, graph, reports, settings, status)
│       │   │   ├── admin/                # Owner-only admin console (/admin, /admin/login, /admin/models)
│       │   │   ├── api/                  # admin/auth, auth/google, backend/[...path], earth/{climate,news,stac}
│       │   │   ├── auth/sign-in/         # Liquid-glass Google OAuth sign-in page
│       │   │   ├── platform/, capabilities/, use-cases/, technology/
│       │   │   └── globals.css           # Design tokens & .home-liquid-glass theme
│       │   ├── components/
│       │   │   ├── landing/              # Orbital Earth backdrop, liquid glass header/footer, atlas
│       │   │   ├── map/                  # MapLibre GL + 3D terrain + spatial heatmap
│       │   │   └── workspace/            # EarthIntelligencePanel, RegionWatchlist, EvidencePanel, TimelineRail
│       │   └── lib/                      # API client, demo examples, server wake-retry proxy
│       └── vercel.json                   # Vercel deployment specification
│
├── docs/
│   ├── architecture/                     # System design, data contracts, threat models
│   ├── evaluation/                       # SIH26167 compliance matrix & test logs
│   └── qa/screenshots/                   # Live screenshots from saatraai.vercel.app
├── ml/                                   # Remote sensing adaptation & evaluation pipelines
├── docker-compose.yml                    # Local multi-container PostGIS & Redis stack
├── render.yaml                           # Render.com Blueprint for FastAPI + PostGIS + Redis
└── README.md                             # Repository root documentation
```

---

## 📸 Live Visual Tour

Fresh screenshots captured directly from the live production deployment at [saatraai.vercel.app](https://saatraai.vercel.app/):

### Public Experience
| Space Landing Page | Google Sign-In |
|:---:|:---:|
| ![Landing Page](docs/qa/screenshots/landing.png) | ![Google Sign-In](docs/qa/screenshots/sign_in.png) |

| Platform Architecture Showcase | Multi-Sensor Capabilities |
|:---:|:---:|
| ![Platform](docs/qa/screenshots/platform.png) | ![Capabilities](docs/qa/screenshots/capabilities.png) |

| Geospatial Use Cases | Technology Stack |
|:---:|:---:|
| ![Use Cases](docs/qa/screenshots/use_cases.png) | ![Technology](docs/qa/screenshots/technology.png) |

### Signed-In Workspace & Owner Admin Console
| Investigation Dashboard | Autonomous Corpus Investigation Wizard |
|:---:|:---:|
| ![Dashboard](docs/qa/screenshots/dashboard.png) | ![New Investigation](docs/qa/screenshots/investigation_new.png) |

| Temporal Aura & Open-Meteo ERA5 Rainfall | Interactive Evidence Graph DAG |
|:---:|:---:|
| ![Live Earth Data](docs/qa/screenshots/earth_intelligence.png) | ![Evidence Graph](docs/qa/screenshots/graph.png) |

| Owner-Only Admin Console Login | Admin Console (Service Health & Model Registry) |
|:---:|:---:|
| ![Admin Login](docs/qa/screenshots/admin_login.png) | ![Admin Dashboard](docs/qa/screenshots/admin_dashboard.png) |

---

## 🚀 Cloud Deployment

### 1. Deploy Frontend to Vercel

1. Go to your [Vercel Dashboard](https://vercel.com) and click **"Add New Project"**.
2. Import `https://github.com/aadidevj007/Saatraai.git` with **Root Directory** set to `apps/web` and **Framework Preset** `Next.js`.
3. Configure **Environment Variables** (Production):
   ```env
   NEXT_PUBLIC_API_URL=https://saatraai-api.onrender.com
   NEXT_PUBLIC_GOOGLE_CLIENT_ID=<your-google-oauth-client-id>
   GOOGLE_CLIENT_ID=<your-google-oauth-client-id>
   GOOGLE_BRIDGE_SECRET=<random-32-char-secret>
   ADMIN_USERNAME=<owner-admin-username>
   ADMIN_PASSWORD=<owner-admin-password>
   ADMIN_SECRET=<random-48-char-hmac-secret>
   ```
4. Click **Deploy**.

### 2. Deploy Backend to Render

1. Open your [Render Dashboard](https://render.com) → **Blueprints** → **New Blueprint Instance** and connect `https://github.com/aadidevj007/Saatraai.git` ([render.yaml](render.yaml)).
2. Set `JWT_SECRET`, `CORS_ORIGINS`, and `OPENROUTER_API_KEY` (for multimodal VQA & corpus extraction) in the `saatraai-api` environment variables. See [apps/api/README.md](apps/api/README.md) for backend details.

---

## 💻 Local Development

### 1. Prerequisites
- **Git**, **Docker & Docker Compose**, **Node.js** v20+ & npm, **Python** 3.11+

### 2. Start PostgreSQL/PostGIS & Redis
```bash
docker compose up -d
```

### 3. Launch the FastAPI Backend
```bash
cd apps/api
python -m venv .venv
.\.venv\Scripts\Activate.ps1   # Windows PowerShell
pip install -r requirements.txt
python -m alembic upgrade head
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

### 4. Launch the Next.js Web App
```bash
cd apps/web
npm install
npm run dev
```
Open `http://localhost:3000` in your browser.

### 5. Run Verification Checks
```bash
# Frontend (from apps/web)
npx tsc --noEmit
npm run lint
npm run build

# Backend (from apps/api, with an isolated test database configured)
python -m unittest discover -s tests -v
```

---

## 📜 Scientific & Ethical Integrity Notice

SAATRAAI is dedicated to strict scientific reproducibility:
1. **No Hallucinated Evidence**: Observations are bound to verifiable imagery, open climate/catalog APIs, and recorded tool executions.
2. **Provenance Preservation**: Input scenes, processing tools, timestamps, and confidence boundaries are permanently recorded.
3. **Explicit Uncertainty**: Unintegrated model slots (`NOT_IMPLEMENTED`), offline providers, and simulated demo records are clearly labeled.

---

<div align="center">
  <sub>Built for Earth Observation and Geospatial Intelligence · SAATRAAI 2026</sub>
</div>
