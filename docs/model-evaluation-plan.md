# Earth observation model evaluation plan

## Current state

No trained SAATRAAI checkpoint or completed evaluation is available in this repository. The `ml/adaptation` smoke path uses synthetic samples to test code execution; it is not model training evidence. GeoChat and OpenRouter are optional inference adapters, not validated quantitative change detectors.

## Candidate for the first benchmark

Evaluate the IBM/NASA Prithvi-EO-2.0 family for a narrowly scoped **land-cover segmentation** task. The model family is designed for multi-temporal Earth observation inputs and was pretrained on NASA Harmonized Landsat and Sentinel-2 data. This makes it a reasonable research candidate, not an assumed fit for every SAATRAAI sensor, resolution, or investigation. See the [NASA technical report](https://ntrs.nasa.gov/citations/20240015391) and the [official NASA-IMPACT release repository](https://github.com/NASA-IMPACT/Prithvi-EO-2.0).

Do not use its image-level or segmentation output as a causal explanation. For flood extent, shoreline change, or infrastructure damage, define a separate task and benchmark before enabling a model for that task.

## Required evaluation before integration

1. Select a versioned checkpoint and verify its model-card license, supported input bands, preprocessing, temporal format, and deployment requirements.
2. Use an independently labeled, geographically separated train/validation/test split. Record dataset version, labels, geography, temporal coverage, and license. Keep synthetic smoke data out of this benchmark.
3. Establish a simple sensor-aware baseline and document its preprocessing. Do not compare scores from incompatible resolutions, masks, or label definitions.
4. Report per-class IoU/F1, macro and micro summaries, geographic holdout results, missing-data behavior, and uncertainty calibration if a calibrated uncertainty method is added. Preserve raw predictions and run configuration for review.
5. Test the checkpoint on imagery outside its pretraining product and record domain-shift limitations. Require independent scientific review before presenting results as evidence.
6. Integrate the model behind an optional adapter only after the evaluation is reproducible. Until weights, runtime, and configuration are present, show `NOT CONFIGURED`; failed inference remains unavailable.

## Dependencies and costs

Checkpoint downloads, storage, GPU or CPU runtime, and any required TerraTorch/PyTorch dependencies are separate from the API requirements. Review the selected checkpoint terms and estimate inference and storage needs before adding these dependencies. A deterministic index or rule-based baseline remains a valid comparison and may be cheaper to operate.
