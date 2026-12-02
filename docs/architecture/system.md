# SAATRAAI system architecture

This document describes capabilities present in the repository. A route, adapter, or deployment file does not prove that its external service is configured or currently reachable.

## Applications and data flow

- `apps/web` is a Next.js 16 / React 19 application with public pages, a protected research workspace, evidence graph and reports, and an owner admin console.
- `apps/api` is a FastAPI service. It validates requests, enforces user ownership, persists investigation records, ingests user-supplied rasters, and records model/tool execution traces.
- PostgreSQL/PostGIS is the transactional source of truth. Raster and artifact bytes use the configured object-storage interface; the current implementation is local filesystem storage.
- Redis is configured for future asynchronous work. No background job worker is part of the current API runtime.
- Neo4j is not deployed. The evidence graph view is assembled from relational investigation records.

The normal protected request path is:

```text
Browser → Next.js → FastAPI → authentication and ownership checks → PostgreSQL/PostGIS
```

The web app also has server-side, on-demand proxies for Sentinel-2 catalog metadata (AWS Earth Search STAC), historical weather (Open-Meteo), and dated news (GDELT). These proxies do not make the API-side status endpoint a live probe of those providers, and catalog metadata is not equivalent to downloaded, quality-screened imagery.

## Identity and authorization

The API authenticates protected operations with bearer tokens. A user owns projects; projects contain investigations; investigation images, queries, tasks, hypotheses, evidence, and conclusions are resolved through that ownership chain. Cross-user resource lookups return non-disclosing not-found responses.

The web admin console uses a separate HMAC-signed cookie. Admin login requires `ADMIN_USERNAME`, `ADMIN_PASSWORD`, and a unique `ADMIN_SECRET`; a missing signing secret must fail closed. Admin credentials and secrets stay server-side.

## Analysis and scientific boundaries

- Corpus extraction can use a configured OpenRouter model or deterministic extraction. The deterministic path is a parsing fallback, not a trained model result.
- GeoChat VQA and grounding require separately obtained model weights and runtime dependencies. Without them the tools report unavailable.
- Other registered adapters may return `NOT_IMPLEMENTED` when a provider or model is absent.
- The bi-temporal raster preflight records metadata and valid-pixel overlap but does not calculate image change.
- The adaptation pipeline has no completed BigEarthNet experiment or registered checkpoint in this repository.
- Demo and simulation records are labeled and must not be treated as observations from a real investigation.

Real analysis requires configured providers, compatible input data, quality screening and preprocessing, a reproducible method, benchmark evidence, and recorded provenance. Missing prerequisites remain unavailable or inconclusive.
The candidate model and evaluation acceptance criteria are recorded in `docs/model-evaluation-plan.md`; this is a plan, not a trained or enabled model.

## Runtime status

`GET /health` is API liveness only. Authenticated `GET /api/v1/status` probes selected backing services and configured model runtimes. It reports web-only and undeployed integrations as `not_configured`; it does not claim successful end-to-end inference or scientific validity.

Production hostnames, environment variables, persistent storage, database readiness, backup and retention policy, and external provider availability must be verified in the deployment environment. Source inspection and local checks do not verify those settings.
