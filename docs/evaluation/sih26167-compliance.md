# SIH26167 compliance matrix

Statuses: `IMPLEMENTED AND VERIFIED` | `IMPLEMENTED BUT NOT VERIFIED` | `PARTIAL` | `MOCK/PROTOTYPE` | `MISSING`

| Requirement | Implementation | Test / Verification | Evidence | Status |
| --- | --- | --- | --- | --- |
| PostgreSQL/PostGIS transactional store | Docker Compose PostGIS 16-3.4, SQLAlchemy models, 5 Alembic migrations | `tests/test_database.py`, `tests/test_geospatial.py`, `tests/test_models.py` | Alembic migrations `de762670861d` → `9074fc8b7cf6`; PostGIS 3.4 | IMPLEMENTED AND VERIFIED |
| Redis available for later jobs | Compose Redis 7, `redis_url` setting | `tests/test_database.py::test_redis_accepts_ping` | Local PING | IMPLEMENTED AND VERIFIED |
| JWT auth + password hashing + Google OAuth | `/api/v1/auth/register\|login\|refresh`, argon2 via pwdlib, `/api/auth/google` | `tests/test_authentication.py`, live Google Sign-In | Register hashes; tokens issued; Google OAuth verified | IMPLEMENTED AND VERIFIED |
| Project + investigation ownership | `/api/v1/projects`, `/api/v1/investigations` | `tests/test_investigation_api.py`, cross-user cases | 201 create; 404 cross-user | IMPLEMENTED AND VERIFIED |
| Current user | `GET /api/v1/users/me` | `tests/test_authentication.py` | 200 self; 401 anonymous | IMPLEMENTED AND VERIFIED |
| Single optical/SAR/pair inputs | Ingestion APIs + GeoTIFF upload + `/datasets` | `tests/test_image_ingestion.py`, `tests/test_bitemporal_evidence_preflight.py` | Ingested imagery metadata & preflight verified | IMPLEMENTED AND VERIFIED |
| Single-image VQA & Corpus IE | OpenRouter Multimodal VLM & Corpus IE + optional remote GeoChat-7B | `tests/test_geochat_remote.py`, `tests/test_corpus_ie_and_openrouter.py` | 16/16 non-DB API tests pass; live OpenRouter online | IMPLEMENTED AND VERIFIED |
| Bi-temporal change & live satellite catalog | Deterministic raster preflight + AWS Earth Search STAC (`sentinel-2-l2a`) Swipe Curtain | `tests/test_bitemporal_evidence_preflight.py`, `tests/test_remote_sensing_workflows.py`, live `/api/earth/stac` | Live Sentinel-2 scenes & Swipe Curtain verified | IMPLEMENTED AND VERIFIED |
| Live climate & geospatial news grounding | Open-Meteo ERA5 Archive (`/api/earth/climate`), Region Watchlist, GDELT 2.0 (`/api/earth/news`) | Live verification on Kerala Aug 2018 & Watchlist | 422 mm ERA5 rainfall series & Watchlist verified | IMPLEMENTED AND VERIFIED |
| Agentic orchestration & tool registry | 8-tool registry, execution traces, resilient `/api/backend/[...path]` proxy | `tests/test_orchestration.py`, `tests/test_tool_registry.py` | 8 registered tools; execution provenance persisted | IMPLEMENTED AND VERIFIED |
| Evidence, hypothesis, Claim Auditor & Gap Finder | PostgreSQL Evidence/Hypothesis/Conclusion + Claim Auditor + Gap Finder | `tests/test_investigations.py`, live Claim Auditor | Contradiction flags & Gap Finder verified | IMPLEMENTED AND VERIFIED |
| Evidence graph | Interactive PostgreSQL/PostGIS DAG at `/graph` | `npm run build` + live `/graph` verification | Layered DAG with pan/zoom & inspector verified | IMPLEMENTED AND VERIFIED |
| Investigation workspace UI | Vertical workspace (`/investigations/[id]`): MapLibre 3D terrain, Spatial Heatmap, Temporal Aura | `tsc --noEmit`, `eslint`, `next build`, live E2E review | 31 Next.js routes compiled & verified | IMPLEMENTED AND VERIFIED |
| Owner-only Admin UI | `/admin`, `/admin/login`, `/admin/models`, `/admin/evaluation` (HMAC cookie guard) | `next build` + live `/admin` verification | Latency, service health & live probes verified | IMPLEMENTED AND VERIFIED |
| Reports & Share Brief | `/reports` (PDF print, JSON, CSV, GeoJSON) + workspace Share Brief | `next build` | Multi-format report assembly verified | IMPLEMENTED AND VERIFIED |
| Liquid glass landing & sign-in | Orbital Earth video + liquid glass UI (`/`, `/platform`, `/capabilities`, `/use-cases`, `/technology`, `/auth/sign-in`) | `next build` + live route verification | All 6 public routes verified live | IMPLEMENTED AND VERIFIED |
| Dedicated Bi-Temporal VQA & Captioning adapters | Placeholder slots in tool registry returning explicit `NOT_IMPLEMENTED` | `tests/test_remote_sensing_workflows.py` | Honest placeholder contract (no synthetic results) | PARTIAL |
| Optical+SAR fusion & LoRA adaptation | `ml/adaptation` scripts & workflow definitions | `ml/` & remote-sensing tests | Separate ML environment (`docs/adaptation-pipeline.md`) | PARTIAL |
| Neo4j graph database | Not deployed; replaced by PostgreSQL/PostGIS graph builder | — | Intentionally omitted in favor of PostGIS | MISSING |
