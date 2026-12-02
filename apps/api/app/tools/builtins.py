from __future__ import annotations

from functools import lru_cache

from app.models.eo import ImageModality
from app.tools.adapters import PlaceholderAdapter
from app.tools.remote_sensing import (
    BiTemporalEvidencePreflightAdapter,
    GeoChatGroundingAdapter,
    GeoChatVqaAdapter,
    OpenRouterCaptioningAdapter,
    OpenRouterChangeVqaAdapter,
    OpenRouterGroundingAdapter,
    OpenRouterOpticalSarAdapter,
    OpenRouterVisionVqaAdapter,
)
from app.tools.registry import ToolDefinition, ToolRegistry
from app.tools.types import (
    CaptioningParameters,
    CaptioningToolOutput,
    BiTemporalEvidenceOutput,
    ChangeVqaParameters,
    ChangeVqaToolOutput,
    EvidencePreflightParameters,
    GroundingParameters,
    InputConfiguration,
    OpticalSarParameters,
    OpticalSarToolOutput,
    ToolTaskType,
    GroundingToolOutput,
    VqaToolOutput,
    VqaParameters,
)


@lru_cache
def get_tool_registry() -> ToolRegistry:
    registry = ToolRegistry()
    definitions = [
        ("optical-vqa", "MBZUAI/geochat-7B", "geochat-7B", ToolTaskType.VQA, {ImageModality.OPTICAL, ImageModality.MULTISPECTRAL}, {InputConfiguration.SINGLE_IMAGE}, VqaParameters, VqaToolOutput, GeoChatVqaAdapter()),
        ("vqa-openrouter-vision", "openrouter/multimodal-vlm", "openrouter-v1", ToolTaskType.VQA, {ImageModality.OPTICAL, ImageModality.MULTISPECTRAL, ImageModality.SAR}, {InputConfiguration.SINGLE_IMAGE}, VqaParameters, VqaToolOutput, OpenRouterVisionVqaAdapter()),
        ("image-captioning", "openrouter/multimodal-vlm", "openrouter-v1", ToolTaskType.CAPTIONING, {ImageModality.OPTICAL, ImageModality.MULTISPECTRAL, ImageModality.SAR}, {InputConfiguration.SINGLE_IMAGE}, CaptioningParameters, CaptioningToolOutput, OpenRouterCaptioningAdapter()),
        ("visual-grounding", "MBZUAI/geochat-7B", "geochat-7B", ToolTaskType.GROUNDING, {ImageModality.OPTICAL, ImageModality.MULTISPECTRAL}, {InputConfiguration.SINGLE_IMAGE}, GroundingParameters, GroundingToolOutput, GeoChatGroundingAdapter()),
        ("visual-grounding-openrouter", "openrouter/multimodal-vlm", "openrouter-v1", ToolTaskType.GROUNDING, {ImageModality.OPTICAL, ImageModality.MULTISPECTRAL, ImageModality.SAR}, {InputConfiguration.SINGLE_IMAGE}, GroundingParameters, GroundingToolOutput, OpenRouterGroundingAdapter()),
        ("bi-temporal-evidence-preflight", "deterministic-raster-preflight", "1.0.0", ToolTaskType.CHANGE_DETECTION, {ImageModality.OPTICAL, ImageModality.MULTISPECTRAL, ImageModality.SAR}, {InputConfiguration.BI_TEMPORAL_PAIR}, EvidencePreflightParameters, BiTemporalEvidenceOutput, BiTemporalEvidencePreflightAdapter()),
        ("bi-temporal-change-vqa", "openrouter/multimodal-vlm", "openrouter-v1", ToolTaskType.CHANGE_VQA, {ImageModality.OPTICAL, ImageModality.MULTISPECTRAL, ImageModality.SAR}, {InputConfiguration.BI_TEMPORAL_PAIR}, ChangeVqaParameters, ChangeVqaToolOutput, OpenRouterChangeVqaAdapter()),
        ("optical-sar-fusion", "openrouter/multimodal-vlm", "openrouter-v1", ToolTaskType.OPTICAL_SAR, {ImageModality.OPTICAL, ImageModality.MULTISPECTRAL, ImageModality.SAR}, {InputConfiguration.CROSS_MODAL_PAIR}, OpticalSarParameters, OpticalSarToolOutput, OpenRouterOpticalSarAdapter()),
    ]
    for name, model_name, version, task_type, modalities, configurations, parameter_schema, output_schema, adapter in definitions:
        registry.register(
            ToolDefinition(
                name=name,
                version=version,
                model_name=model_name,
                task_type=task_type,
                accepted_modalities=frozenset(modalities),
                accepted_input_configurations=frozenset(configurations),
                parameter_schema=parameter_schema,
                output_schema=output_schema,
                adapter=adapter or PlaceholderAdapter(name, version),
            )
        )
    return registry
