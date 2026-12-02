from __future__ import annotations

import importlib.util
import os
import socket
from datetime import UTC, datetime
from pathlib import Path
from urllib.parse import urlparse

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user
from app.api.errors import ERROR_RESPONSES
from app.core.config import get_settings
from app.db.session import get_db
from app.models.identity import User
from app.schemas.reasoning import ServiceStatusResponse, SystemStatusResponse

router = APIRouter()


def _tcp_reachable(url: str, timeout: float = 0.75) -> bool:
    try:
        parsed = urlparse(url)
        host = parsed.hostname or "localhost"
        port = parsed.port or 6379
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except (OSError, ValueError):
        return False


@router.get(
    "/status",
    response_model=SystemStatusResponse,
    summary="System status",
    description=(
        "Reports live connectivity for API backing services and configured model runtimes. "
        "Web-only data proxies and undeployed integrations are explicitly marked as not configured here."
    ),
    responses=ERROR_RESPONSES,
)
def system_status(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> SystemStatusResponse:
    settings = get_settings()
    services: list[ServiceStatusResponse] = [
        ServiceStatusResponse(id="api", label="SAATRAAI API", state="online", detail="v0.1.0")
    ]

    try:
        db.execute(text("SELECT 1"))
        services.append(
            ServiceStatusResponse(
                id="database",
                label="PostgreSQL / PostGIS",
                state="online",
                detail="Connection successful",
            )
        )
    except Exception:  # noqa: BLE001 - status endpoint must never raise
        services.append(
            ServiceStatusResponse(id="database", label="PostgreSQL / PostGIS", state="offline")
        )

    redis_online = _tcp_reachable(settings.redis_url)
    services.append(
        ServiceStatusResponse(
            id="redis",
            label="Redis",
            state="online" if redis_online else "offline",
            detail="TCP endpoint reachable" if redis_online else "TCP endpoint unavailable",
        )
    )

    storage_path = Path(settings.local_storage_path)
    storage_writable = storage_path.is_dir() and os.access(storage_path, os.W_OK)
    services.append(
        ServiceStatusResponse(
            id="object_storage",
            label="Object storage (local)",
            state="online" if storage_writable else "degraded",
            detail=(
                "Storage directory is writable; durability is not tested by this probe"
                if storage_writable
                else "Storage directory is not writable or does not exist"
            ),
        )
    )

    local_geochat_path = Path(settings.geochat_model_path) if settings.geochat_model_path else None
    local_geochat_ready = (
        local_geochat_path is not None
        and local_geochat_path.exists()
        and importlib.util.find_spec("geochat") is not None
        and importlib.util.find_spec("torch") is not None
    )

    if local_geochat_ready:
        services.append(
            ServiceStatusResponse(
                id="model_geochat",
                label="GeoChat (VQA / grounding)",
                state="online",
                detail="Model weights and GeoChat runtime are ready",
            )
        )
    elif settings.geochat_remote_url:
        from app.services.geochat_remote import check_remote_geochat_health

        remote_ok, remote_detail = check_remote_geochat_health(
            settings.geochat_remote_url,
            token=settings.geochat_remote_token,
        )
        services.append(
            ServiceStatusResponse(
                id="model_geochat",
                label="GeoChat (VQA / grounding)",
                state="online" if remote_ok else "degraded",
                detail=remote_detail,
            )
        )
    elif not settings.geochat_model_path:
        services.append(
            ServiceStatusResponse(
                id="model_geochat",
                label="GeoChat (VQA / grounding)",
                state="not_configured",
                detail="GEOCHAT_MODEL_PATH is unset — VQA and grounding tools are unavailable",
            )
        )
    elif not local_geochat_path.exists():
        services.append(
            ServiceStatusResponse(
                id="model_geochat",
                label="GeoChat (VQA / grounding)",
                state="not_configured",
                detail="Configured GEOCHAT_MODEL_PATH was not found on this host — VQA and grounding tools are unavailable",
            )
        )
    else:
        services.append(
            ServiceStatusResponse(
                id="model_geochat",
                label="GeoChat (VQA / grounding)",
                state="degraded",
                detail="Model weights found, but upstream GeoChat/PyTorch runtime is not installed",
            )
        )

    if not settings.openrouter_api_key:
        services.append(
            ServiceStatusResponse(
                id="model_openrouter",
                label="OpenRouter (Corpus IE & Vision)",
                state="not_configured",
                detail="OPENROUTER_API_KEY is unset — using deterministic corpus IE fallback; cloud VLM unavailable",
            )
        )
    else:
        from app.services.openrouter import check_openrouter_health

        or_ok, or_detail = check_openrouter_health(settings.openrouter_api_key, settings.openrouter_model)
        services.append(
            ServiceStatusResponse(
                id="model_openrouter",
                label="OpenRouter (Corpus IE & Vision)",
                state="online" if or_ok else "degraded",
                detail=or_detail,
            )
        )

    services.extend(
        [
            ServiceStatusResponse(
                id="satellite_optical",
                label="API optical catalog provider",
                state="not_configured",
                detail="No API-side catalog client is configured; the web app has an on-demand Sentinel-2 metadata proxy",
            ),
            ServiceStatusResponse(
                id="satellite_sar",
                label="SAR provider (Sentinel-1)",
                state="not_configured",
                detail="No Sentinel-1 catalog or scene ingestion provider is configured",
            ),
            ServiceStatusResponse(
                id="rainfall",
                label="API rainfall provider",
                state="not_configured",
                detail="No API-side rainfall provider is configured; the web app requests Open-Meteo data on demand",
            ),
            ServiceStatusResponse(
                id="dem",
                label="DEM provider",
                state="not_configured",
                detail="No elevation data provider or terrain-derivative pipeline is configured",
            ),
            ServiceStatusResponse(
                id="landcover",
                label="Land cover",
                state="not_configured",
                detail="No land-cover provider or transition-analysis pipeline is configured",
            ),
            ServiceStatusResponse(
                id="vegetation",
                label="Vegetation",
                state="not_configured",
                detail="No calibrated vegetation-index pipeline is configured",
            ),
            ServiceStatusResponse(
                id="infrastructure",
                label="Infrastructure",
                state="not_configured",
                detail="No infrastructure extraction provider is configured",
            ),
            ServiceStatusResponse(
                id="graph_db",
                label="Neo4j graph database",
                state="not_configured",
                detail="Neo4j is not deployed; investigation relations and evidence are stored in PostgreSQL",
            ),
        ]
    )

    return SystemStatusResponse(services=services, checked_at=datetime.now(UTC))
