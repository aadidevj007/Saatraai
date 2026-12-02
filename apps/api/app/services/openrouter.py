"""OpenRouter REST API client for structured corpus Information Extraction and vision VQA."""

from __future__ import annotations

import base64
import json
from pathlib import Path
import re
from tempfile import TemporaryDirectory
from typing import Any

import httpx

from ml.common import ModelUnavailableError, prepare_rgb_image

OPENROUTER_API_BASE = "https://openrouter.ai/api/v1"


def _headers(api_key: str) -> dict[str, str]:
    return {
        "Authorization": f"Bearer {api_key.strip()}",
        "Content-Type": "application/json",
        "HTTP-Referer": "https://saatraai.vercel.app",
        "X-Title": "SAATRAAI",
    }


def _extract_message_text(payload: dict[str, Any]) -> str:
    choices = payload.get("choices")
    if not isinstance(choices, list) or not choices:
        raise ModelUnavailableError("OpenRouter API returned no completion choices")
    first = choices[0] if isinstance(choices[0], dict) else {}
    message = first.get("message") if isinstance(first.get("message"), dict) else {}
    content = message.get("content")
    if isinstance(content, str):
        text = content.strip()
    elif isinstance(content, list):
        parts = [str(part.get("text", "")) for part in content if isinstance(part, dict) and part.get("text")]
        text = "\n".join(parts).strip()
    else:
        text = ""
    if not text:
        raise ModelUnavailableError("OpenRouter API returned an empty response")
    return text


def _strip_json_fences(raw: str) -> str:
    cleaned = raw.strip()
    fence = re.match(r"^```(?:json)?\s*(.*?)\s*```$", cleaned, flags=re.DOTALL | re.IGNORECASE)
    if fence:
        return fence.group(1).strip()
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start != -1 and end > start:
        return cleaned[start : end + 1]
    return cleaned


def check_openrouter_health(api_key: str, model: str, timeout: float = 3.5) -> tuple[bool, str]:
    """Verify OpenRouter API key validity without exposing credentials."""
    try:
        response = httpx.get(
            f"{OPENROUTER_API_BASE}/key",
            headers={"Authorization": f"Bearer {api_key.strip()}"},
            timeout=timeout,
            follow_redirects=False,
        )
    except httpx.HTTPError:
        return False, "OpenRouter API endpoint is unreachable"

    if response.status_code in {401, 403}:
        return False, "Configured OPENROUTER_API_KEY was rejected by OpenRouter"
    if response.status_code != 200:
        return False, f"OpenRouter API key probe returned HTTP {response.status_code}"
    return True, f"OpenRouter API ready ({model.strip()})"


def _post_chat(api_key: str, body: dict[str, Any], timeout: float) -> dict[str, Any]:
    try:
        response = httpx.post(
            f"{OPENROUTER_API_BASE}/chat/completions",
            headers=_headers(api_key),
            json=body,
            timeout=timeout,
            follow_redirects=False,
        )
    except httpx.HTTPError as error:
        raise ModelUnavailableError("OpenRouter API request failed due to a network error") from error

    if response.status_code in {401, 403}:
        raise ModelUnavailableError("Configured OPENROUTER_API_KEY was rejected by OpenRouter")
    if response.status_code in {402, 429} or response.status_code >= 500:
        raise ModelUnavailableError(f"OpenRouter API is unavailable (HTTP {response.status_code})")
    if response.status_code >= 400:
        raise ValueError(f"OpenRouter API rejected the request (HTTP {response.status_code})")

    try:
        data = response.json()
    except ValueError as error:
        raise ModelUnavailableError("OpenRouter API returned non-JSON HTTP response") from error
    if not isinstance(data, dict):
        raise ModelUnavailableError("OpenRouter API returned an invalid payload")
    return data


def _candidate_models(model: str) -> list[str]:
    clean = model.strip()
    candidates = [clean]
    if clean == "openrouter/free":
        candidates.append("nvidia/nemotron-3.5-super-vl:free")
    return candidates


def openrouter_chat_text(
    api_key: str,
    model: str,
    system_instruction: str,
    user_prompt: str,
    *,
    timeout: float = 45.0,
) -> str:
    """Request a plain-text completion from OpenRouter with automatic free-model retry."""
    last_error: Exception | None = None
    for candidate_model in _candidate_models(model):
        body: dict[str, Any] = {
            "model": candidate_model,
            "temperature": 0.2,
            "messages": [
                {"role": "system", "content": system_instruction},
                {"role": "user", "content": user_prompt},
            ],
        }
        try:
            payload = _post_chat(api_key, body, timeout)
            return _extract_message_text(payload)
        except (ModelUnavailableError, ValueError) as error:
            last_error = error

    if isinstance(last_error, ModelUnavailableError):
        raise last_error
    raise ModelUnavailableError("OpenRouter API failed to return a text answer") from last_error


def openrouter_generate_json(
    api_key: str,
    model: str,
    system_instruction: str,
    user_prompt: str,
    response_schema: dict[str, Any],
    *,
    timeout: float = 45.0,
) -> dict[str, Any]:
    """Request structured JSON output from OpenRouter chat completions."""
    schema_hint = (
        "Return ONLY a single valid JSON object matching this JSON Schema "
        "(no markdown prose outside JSON):\n"
        f"{json.dumps(response_schema)}"
    )

    last_error: Exception | None = None
    for candidate_model in _candidate_models(model):
        base_body: dict[str, Any] = {
            "model": candidate_model,
            "temperature": 0.1,
            "messages": [
                {"role": "system", "content": f"{system_instruction}\n\n{schema_hint}"},
                {"role": "user", "content": user_prompt},
            ],
        }
        try:
            try:
                payload = _post_chat(api_key, {**base_body, "response_format": {"type": "json_object"}}, timeout)
            except ValueError:
                # Some community/free OpenRouter models disallow response_format; retry plain JSON-prompted chat.
                payload = _post_chat(api_key, base_body, timeout)

            raw_text = _extract_message_text(payload)
            parsed = json.loads(_strip_json_fences(raw_text))
            if isinstance(parsed, dict):
                return parsed
            last_error = ModelUnavailableError("OpenRouter JSON response must be an object")
        except (ModelUnavailableError, ValueError, json.JSONDecodeError) as error:
            last_error = error

    if isinstance(last_error, ModelUnavailableError):
        raise last_error
    raise ModelUnavailableError("OpenRouter API returned malformed JSON output") from last_error


def openrouter_analyze_images(
    api_key: str,
    model: str,
    image_paths: list[Path] | tuple[Path, ...],
    question: str,
    *,
    system_prompt: str | None = None,
    timeout: float = 45.0,
) -> str:
    """Analyze one or two raster/optical scenes with an OpenRouter multimodal model."""
    encoded_images: list[str] = []
    for image_path in image_paths:
        with TemporaryDirectory() as workspace:
            prepared = prepare_rgb_image(image_path, workspace)
            encoded_images.append(base64.b64encode(prepared.path.read_bytes()).decode("ascii"))

    content_parts: list[dict[str, Any]] = [{"type": "text", "text": question.strip()}]
    for encoded in encoded_images:
        content_parts.append({"type": "image_url", "image_url": {"url": f"data:image/png;base64,{encoded}"}})

    instruction = system_prompt or (
        "You are a helpful Earth-observation analyst writing for everyday users. "
        "Describe clearly what is visible in the image(s) in plain, simple language, note any uncertainty "
        "or things you cannot confirm from the image(s) alone, and never invent measurements."
    )

    last_error: Exception | None = None
    for candidate_model in _candidate_models(model):
        body: dict[str, Any] = {
            "model": candidate_model,
            "temperature": 0.1,
            "messages": [
                {"role": "system", "content": instruction},
                {"role": "user", "content": content_parts},
            ],
        }
        try:
            payload = _post_chat(api_key, body, timeout)
            return _extract_message_text(payload)
        except (ModelUnavailableError, ValueError) as error:
            last_error = error

    if isinstance(last_error, ModelUnavailableError):
        raise last_error
    raise ModelUnavailableError("OpenRouter vision returned an unreadable response") from last_error


def openrouter_analyze_image(
    api_key: str,
    model: str,
    image_path: Path,
    question: str,
    *,
    timeout: float = 45.0,
) -> str:
    """Analyze a single raster or optical scene with an OpenRouter multimodal model."""
    return openrouter_analyze_images(api_key, model, [image_path], question, timeout=timeout)


def openrouter_ground_image(
    api_key: str,
    model: str,
    image_path: Path,
    target: str,
    *,
    timeout: float = 45.0,
) -> list[dict[str, float | None]]:
    """Locate a visual target via OpenRouter vision and return pixel bounding boxes."""
    from ml.grounding.geochat import parse_grounding_boxes

    with TemporaryDirectory() as workspace:
        prepared = prepare_rgb_image(image_path, workspace)
        encoded = base64.b64encode(prepared.path.read_bytes()).decode("ascii")
        width, height = prepared.width, prepared.height

    prompt = (
        f"Locate '{target.strip()}' in this image. Return ONLY a JSON object with a 'boxes' array of objects "
        "having percentage coordinates (0 to 100 from top-left): "
        '{"boxes": [{"x1_pct": 10, "y1_pct": 20, "x2_pct": 60, "y2_pct": 80}]}.'
    )
    last_error: Exception | None = None
    for candidate_model in _candidate_models(model):
        body: dict[str, Any] = {
            "model": candidate_model,
            "temperature": 0.0,
            "messages": [
                {
                    "role": "system",
                    "content": "You localize objects in Earth-observation and aerial imagery using normalized 0-100 coordinates.",
                },
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": prompt},
                        {"type": "image_url", "image_url": {"url": f"data:image/png;base64,{encoded}"}},
                    ],
                },
            ],
        }
        try:
            payload = _post_chat(api_key, body, timeout)
            raw_text = _extract_message_text(payload)
            tag_boxes = parse_grounding_boxes(raw_text, width, height)
            if tag_boxes:
                return tag_boxes
            parsed = json.loads(_strip_json_fences(raw_text))
            items = parsed.get("boxes") if isinstance(parsed, dict) else None
            if isinstance(items, list):
                boxes: list[dict[str, float | None]] = []
                for item in items:
                    if not isinstance(item, dict):
                        continue
                    x1 = float(item.get("x1_pct", item.get("x_min", 0)))
                    y1 = float(item.get("y1_pct", item.get("y_min", 0)))
                    x2 = float(item.get("x2_pct", item.get("x_max", 0)))
                    y2 = float(item.get("y2_pct", item.get("y_max", 0)))
                    left, right = sorted((max(0.0, min(100.0, x1)), max(0.0, min(100.0, x2))))
                    top, bottom = sorted((max(0.0, min(100.0, y1)), max(0.0, min(100.0, y2))))
                    if right > left and bottom > top:
                        boxes.append(
                            {
                                "x_min": left * width / 100,
                                "y_min": top * height / 100,
                                "x_max": right * width / 100,
                                "y_max": bottom * height / 100,
                                "angle_degrees": None,
                            }
                        )
                if boxes:
                    return boxes
            last_error = ValueError("OpenRouter returned no valid grounding boxes")
        except (ModelUnavailableError, ValueError, TypeError, json.JSONDecodeError) as error:
            last_error = error

    if isinstance(last_error, ModelUnavailableError):
        raise last_error
    raise ValueError("OpenRouter returned no valid grounding boxes") from last_error
