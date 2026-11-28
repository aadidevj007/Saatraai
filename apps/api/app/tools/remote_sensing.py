from __future__ import annotations

import sys
from pathlib import Path

from app.core.config import get_settings
from app.tools.adapters import ModelAdapter
from app.tools.types import (
    CaptioningParameters,
    CaptioningToolOutput,
    ChangeVqaParameters,
    ChangeVqaToolOutput,
    EvidencePreflightParameters,
    GroundingToolOutput,
    GroundingParameters,
    NotImplementedToolOutput,
    OpticalSarParameters,
    OpticalSarToolOutput,
    ToolExecutionContext,
    VqaParameters,
    VqaToolOutput,
)


PROJECT_ROOT = Path(__file__).resolve().parents[4]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from ml.common import ModelUnavailableError
from ml.change_detection.evidence_preflight import assess_pair
from ml.grounding import GeoChatGroundingRunner
from ml.vqa import GeoChatVqaRunner, normalize_answer


class BiTemporalEvidencePreflightAdapter(ModelAdapter):
    """Checks temporal-pair provenance and data validity without inferring change."""

    def execute(self, parameters: EvidencePreflightParameters, context: ToolExecutionContext | None = None):
        del parameters
        if context is None:
            return assess_pair((), ())
        return assess_pair(context.input_paths, context.input_ids, context.input_checksums)


class GeoChatVqaAdapter(ModelAdapter):
    tool_name = "optical-vqa"
    tool_version = "geochat-7B"

    def execute(self, parameters: VqaParameters, context: ToolExecutionContext | None = None):
        from app.services.geochat_remote import has_geochat_backend, run_geochat_vqa

        settings = get_settings()
        if not has_geochat_backend(settings):
            return NotImplementedToolOutput(
                tool_name=self.tool_name,
                tool_version=self.tool_version,
                message="GEOCHAT_MODEL_PATH is not configured; no model weights were loaded",
            )
        if context is None or len(context.input_paths) != 1:
            raise ValueError("GeoChat VQA requires one resolved input image")
        try:
            answer = run_geochat_vqa(settings, context.input_paths[0], parameters.question)
        except ModelUnavailableError as error:
            return NotImplementedToolOutput(
                tool_name=self.tool_name,
                tool_version=self.tool_version,
                message=str(error),
            )
        return VqaToolOutput(answer=normalize_answer(answer))


class GeoChatGroundingAdapter(ModelAdapter):
    tool_name = "visual-grounding"
    tool_version = "geochat-7B"

    def execute(self, parameters: GroundingParameters, context: ToolExecutionContext | None = None):
        from app.services.geochat_remote import has_geochat_backend, run_geochat_grounding

        settings = get_settings()
        if not has_geochat_backend(settings):
            return NotImplementedToolOutput(
                tool_name=self.tool_name,
                tool_version=self.tool_version,
                message="GEOCHAT_MODEL_PATH is not configured; no model weights were loaded",
            )
        if context is None or len(context.input_paths) != 1:
            raise ValueError("GeoChat grounding requires one resolved input image")
        try:
            boxes = run_geochat_grounding(settings, context.input_paths[0], parameters.target)
        except ModelUnavailableError as error:
            return NotImplementedToolOutput(
                tool_name=self.tool_name,
                tool_version=self.tool_version,
                message=str(error),
            )
        return GroundingToolOutput(boxes=boxes)


class _OpenRouterBaseAdapter(ModelAdapter):
    tool_version = "openrouter-v1"

    def _run_openrouter(
        self,
        expected_inputs: int,
        prompt: str,
        context: ToolExecutionContext | None,
        *,
        system_prompt: str | None = None,
    ) -> str | NotImplementedToolOutput:
        from app.services.openrouter import openrouter_analyze_images

        settings = get_settings()
        if not settings.openrouter_api_key:
            return NotImplementedToolOutput(
                tool_name=self.tool_name,
                tool_version=self.tool_version,
                message="OPENROUTER_API_KEY is not configured; OpenRouter vision inference is unavailable",
            )
        if context is None or len(context.input_paths) != expected_inputs:
            raise ValueError(f"{self.tool_name} requires {expected_inputs} resolved input image(s)")
        try:
            answer = openrouter_analyze_images(
                settings.openrouter_api_key,
                settings.openrouter_model,
                context.input_paths,
                prompt,
                system_prompt=system_prompt,
                timeout=settings.openrouter_timeout_seconds,
            )
            return normalize_answer(answer)
        except ModelUnavailableError as error:
            return NotImplementedToolOutput(
                tool_name=self.tool_name,
                tool_version=self.tool_version,
                message=str(error),
            )


class OpenRouterVisionVqaAdapter(_OpenRouterBaseAdapter):
    tool_name = "vqa-openrouter-vision"

    def execute(self, parameters: VqaParameters, context: ToolExecutionContext | None = None):
        result = self._run_openrouter(1, parameters.question, context)
        return result if isinstance(result, NotImplementedToolOutput) else VqaToolOutput(answer=result)


class OpenRouterCaptioningAdapter(_OpenRouterBaseAdapter):
    tool_name = "image-captioning"

    def execute(self, parameters: CaptioningParameters, context: ToolExecutionContext | None = None):
        prompt = (
            "Provide a detailed, plain-English description of this Earth-observation scene, covering terrain, "
            "waterbodies, vegetation, settlements, and visible hazards."
            if parameters.detail_level == "detailed"
            else "Provide a concise, plain-English caption describing what is clearly visible in this scene."
        )
        result = self._run_openrouter(1, prompt, context)
        return result if isinstance(result, NotImplementedToolOutput) else CaptioningToolOutput(caption=result)


class OpenRouterChangeVqaAdapter(_OpenRouterBaseAdapter):
    tool_name = "bi-temporal-change-vqa"

    def execute(self, parameters: ChangeVqaParameters, context: ToolExecutionContext | None = None):
        prompt = (
            "Compare Image 1 (earlier) and Image 2 (later) carefully. Answer this question in plain English, "
            "explicitly noting any alignment or cloud limitations:\n"
            f"{parameters.question}"
        )
        result = self._run_openrouter(2, prompt, context)
        return result if isinstance(result, NotImplementedToolOutput) else ChangeVqaToolOutput(answer=result)


class OpenRouterOpticalSarAdapter(_OpenRouterBaseAdapter):
    tool_name = "optical-sar-fusion"

    def execute(self, parameters: OpticalSarParameters, context: ToolExecutionContext | None = None):
        prompt = (
            f"Compare Image 1 and Image 2 (cross-modal Optical + SAR visual comparison, mode={parameters.fusion_mode}). "
            "Describe visible structural, water, or land-surface patterns consistent or contrasting across both views, "
            "while noting that SAR backscatter is visual preview only and not calibrated radiometric inversion."
        )
        result = self._run_openrouter(2, prompt, context)
        return result if isinstance(result, NotImplementedToolOutput) else OpticalSarToolOutput(summary=result)


class OpenRouterGroundingAdapter(ModelAdapter):
    tool_name = "visual-grounding-openrouter"
    tool_version = "openrouter-v1"

    def execute(self, parameters: GroundingParameters, context: ToolExecutionContext | None = None):
        from app.services.openrouter import openrouter_ground_image

        settings = get_settings()
        if not settings.openrouter_api_key:
            return NotImplementedToolOutput(
                tool_name=self.tool_name,
                tool_version=self.tool_version,
                message="OPENROUTER_API_KEY is not configured; OpenRouter visual grounding is unavailable",
            )
        if context is None or len(context.input_paths) != 1:
            raise ValueError("visual-grounding-openrouter requires one resolved input image")
        try:
            boxes = openrouter_ground_image(
                settings.openrouter_api_key,
                settings.openrouter_model,
                context.input_paths[0],
                parameters.target,
                timeout=settings.openrouter_timeout_seconds,
            )
            return GroundingToolOutput(boxes=boxes)
        except ModelUnavailableError as error:
            return NotImplementedToolOutput(
                tool_name=self.tool_name,
                tool_version=self.tool_version,
                message=str(error),
            )
