'use client';

/** Workspace map: ROI, scene footprints, evidence markers, scene comparison. */

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { Layers, Mountain, SplitSquareHorizontal } from 'lucide-react';

import { BaseMap, upsertGeoJsonLayer } from '@/components/map/base-map';
import { Slider } from '@/components/ui';
import type { EvidenceRecord, ExtractedLocation, IngestedImage } from '@/lib/api/types';
import type { RegionSelection } from '@/lib/investigation-config';
import type { TimelineEvent } from '@/lib/analysis/timeline';
import type { BasemapId } from '@/lib/map/styles';
import { readSettings, saveSettings } from '@/lib/settings';
import { formatCoord, round, type LngLat } from '@/lib/utils';
import { DESIGN_COLORS } from '@/lib/design-tokens';

export interface MapPanelProps {
  region: RegionSelection | null;
  extractedLocations?: ExtractedLocation[];
  images: IngestedImage[];
  evidence: EvidenceRecord[];
  selectedEvent: TimelineEvent | null;
  selectedEvidence: EvidenceRecord | null;
}

interface LayerDef {
  id: 'roi' | 'footprints' | 'markers' | 'heatmap';
  label: string;
  color: string;
  visible: boolean;
  opacity: number;
}

/** Tolerant bounds reader (ingestion stores left/bottom/right/top). */
export function readBounds(image: IngestedImage): [number, number, number, number] | null {
  const b = image.bounds as Record<string, number> | null;
  if (!b) return null;
  if (typeof b.left === 'number' && typeof b.right === 'number') {
    return [b.left, b.bottom, b.right, b.top];
  }
  if (typeof b.xmin === 'number') return [b.xmin, b.ymin ?? b.xmin, b.xmax ?? b.xmin, b.ymax ?? b.xmin];
  if (typeof b.west === 'number') return [b.west, b.south ?? b.west, b.east ?? b.west, b.north ?? b.west];
  return null;
}

function boundsPolygon(bounds: [number, number, number, number]): LngLat[] {
  const [w, s, e, n] = bounds;
  return [
    [w, s],
    [e, s],
    [e, n],
    [w, n],
  ];
}

function polygonFeature(ring: LngLat[]): GeoJSON.Feature {
  return {
    type: 'Feature',
    properties: {},
    geometry: { type: 'Polygon', coordinates: [[...ring, ring[0]]] },
  };
}

/** Deterministic 2D multi-octave value noise in [-1, 1] for organic hazard contours. */
function organicNoise(x: number, y: number): number {
  const n1 = Math.sin(x * 3.1 + Math.cos(y * 2.7) * 1.4) * Math.cos(y * 3.3 - Math.sin(x * 2.3) * 1.2);
  const n2 = Math.sin(x * 7.3 - y * 5.9 + 1.1) * Math.cos(x * 6.1 + y * 8.3 - 0.7);
  const n3 = Math.sin(x * 15.7 + y * 13.1) * 0.5;
  return n1 * 0.58 + n2 * 0.30 + n3 * 0.12;
}

/** Smoothly interpolate RGB between two [r,g,b] triples. */
function lerpRgb(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
  const u = Math.max(0, Math.min(1, t));
  return [
    Math.round(a[0] + (b[0] - a[0]) * u),
    Math.round(a[1] + (b[1] - a[1]) * u),
    Math.round(a[2] + (b[2] - a[2]) * u),
  ];
}

/**
 * Render an organic green-yellow-orange-red hazard surface PNG onto an offscreen canvas
 * so highly affected zones appear as irregular red hotspots over a green/yellow/orange field
 * rather than circular bullseyes.
 */
function buildHazardHeatmapOverlay(
  anchors: Array<{ lng: number; lat: number; weight: number }>,
  polygon: LngLat[] | undefined,
): { url: string; coordinates: [[number, number], [number, number], [number, number], [number, number]] } | null {
  if (typeof document === 'undefined' || anchors.length === 0) return null;

  let minLng = Infinity;
  let maxLng = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const a of anchors) {
    if (a.lng < minLng) minLng = a.lng;
    if (a.lng > maxLng) maxLng = a.lng;
    if (a.lat < minLat) minLat = a.lat;
    if (a.lat > maxLat) maxLat = a.lat;
  }
  for (const [lng, lat] of polygon ?? []) {
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }
  if (!Number.isFinite(minLng)) return null;

  const rawSpan = Math.max(maxLng - minLng, maxLat - minLat, 0.5);
  const padLng = Math.max((maxLng - minLng) * 0.45, rawSpan * 0.35, 0.75);
  const padLat = Math.max((maxLat - minLat) * 0.45, rawSpan * 0.35, 0.75);
  const west = minLng - padLng;
  const east = maxLng + padLng;
  const south = minLat - padLat;
  const north = maxLat + padLat;
  const spanLng = east - west;
  const spanLat = north - south;
  const sigma = Math.max(0.16, Math.min(0.48, rawSpan * 0.16));

  const size = 240;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const imgData = ctx.createImageData(size, size);
  const buf = imgData.data;

  const GREEN_LOW: [number, number, number] = [34, 155, 62];
  const GREEN_HIGH: [number, number, number] = [110, 198, 52];
  const YELLOW: [number, number, number] = [245, 208, 28];
  const ORANGE: [number, number, number] = [249, 115, 22];
  const RED: [number, number, number] = [225, 29, 29];

  for (let py = 0; py < size; py++) {
    const vNorm = py / (size - 1);
    const lat = north - vNorm * spanLat;
    const edgeY = Math.min(vNorm, 1 - vNorm) / 0.18;
    for (let px = 0; px < size; px++) {
      const uNorm = px / (size - 1);
      const lng = west + uNorm * spanLng;
      const edgeX = Math.min(uNorm, 1 - uNorm) / 0.18;

      // Domain warp for irregular, organic hotspot boundaries (no round bullseyes)
      const warpX = organicNoise(lng * 1.9 + 3.1, lat * 1.9 - 1.7) * (sigma * 0.65);
      const warpY = organicNoise(lng * 2.1 - 4.3, lat * 2.1 + 2.9) * (sigma * 0.65);
      const wLng = lng + warpX;
      const wLat = lat + warpY;

      let peak = 0;
      for (const a of anchors) {
        const dx = (wLng - a.lng) / sigma;
        const dy = (wLat - a.lat) / sigma;
        const d2 = dx * dx + dy * dy;
        const contrib = a.weight * Math.exp(-Math.pow(d2, 0.85));
        if (contrib > peak) peak = contrib;
      }

      const detail = organicNoise(lng * 4.5, lat * 4.5) * 0.12;
      const severity = Math.max(0, Math.min(1, 0.12 + peak * 0.90 + detail));

      let rgb: [number, number, number];
      if (severity < 0.34) {
        rgb = lerpRgb(GREEN_LOW, GREEN_HIGH, severity / 0.34);
      } else if (severity < 0.56) {
        rgb = lerpRgb(GREEN_HIGH, YELLOW, (severity - 0.34) / 0.22);
      } else if (severity < 0.74) {
        rgb = lerpRgb(YELLOW, ORANGE, (severity - 0.56) / 0.18);
      } else {
        rgb = lerpRgb(ORANGE, RED, (severity - 0.74) / 0.26);
      }

      const edgeMask = Math.max(0, Math.min(1, Math.min(edgeX, edgeY) + organicNoise(lng * 2.4, lat * 2.4) * 0.18));
      const smoothMask = edgeMask * edgeMask * (3 - 2 * edgeMask);
      const idx = (py * size + px) * 4;
      buf[idx] = rgb[0];
      buf[idx + 1] = rgb[1];
      buf[idx + 2] = rgb[2];
      buf[idx + 3] = Math.round(smoothMask * 212);
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return {
    url: canvas.toDataURL('image/png'),
    coordinates: [
      [west, north],
      [east, north],
      [east, south],
      [west, south],
    ],
  };
}

export function MapPanel({ region, extractedLocations, images, evidence, selectedEvent, selectedEvidence }: MapPanelProps) {
  const mapRef = useRef<MapLibreMap | null>(null);
  const hmSignatureRef = useRef<string>('');
  const [basemap, setBasemapState] = useState<BasemapId>('satellite');
  const setBasemap = (next: BasemapId) => {
    setBasemapState(next);
    saveSettings({ defaultBasemap: next });
  };
  const [layers, setLayers] = useState<LayerDef[]>([
    { id: 'roi', label: 'Region outline', color: DESIGN_COLORS.primary, visible: false, opacity: 0.08 },
    { id: 'footprints', label: 'Scene footprints', color: DESIGN_COLORS.accent, visible: true, opacity: 0.2 },
    { id: 'heatmap', label: 'Affected area heatmap', color: '#dc2626', visible: true, opacity: 0.85 },
    { id: 'markers', label: 'Places & markers', color: DESIGN_COLORS.primary, visible: true, opacity: 0.95 },
  ]);
  const [compareAOverride, setCompareAOverride] = useState<string | null>(null);
  const [compareBOverride, setCompareBOverride] = useState<string | null>(null);
  const [compareOpacity, setCompareOpacity] = useState(0.5);
  const [terrain3d, setTerrain3d] = useState(false);

  const drawableImages = useMemo(() => images.map((img) => ({ img, bounds: readBounds(img) })).filter((x) => x.bounds), [images]);

  /* restore saved basemap preference */
  useEffect(() => {
    const t = window.setTimeout(() => setBasemapState(readSettings().defaultBasemap), 0);
    return () => window.clearTimeout(t);
  }, []);

  /* defaults: first two acquisitions, overridable by the user */
  const compareA = compareAOverride ?? drawableImages[0]?.img.id ?? '';
  const compareB = compareBOverride ?? drawableImages[1]?.img.id ?? '';

  const layerState = (id: LayerDef['id']) => layers.find((l) => l.id === id)!;
  const toggle = (id: LayerDef['id']) =>
    setLayers((prev) => prev.map((l) => (l.id === id ? { ...l, visible: !l.visible } : l)));
  const setOpacity = (id: LayerDef['id'], opacity: number) =>
    setLayers((prev) => prev.map((l) => (l.id === id ? { ...l, opacity } : l)));

  /* render all vector layers whenever inputs change */
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    // Place-name reference labels overlay so Satellite basemap shows cities & landmarks
    if (!map.getSource('ws-place-labels-src')) {
      map.addSource('ws-place-labels-src', {
        type: 'raster',
        tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}'],
        tileSize: 256,
        attribution: '© Esri',
      });
      map.addLayer({
        id: 'ws-place-labels:raster',
        type: 'raster',
        source: 'ws-place-labels-src',
        paint: { 'raster-opacity': 0.95 },
      });
    }

    // ROI (hidden by default — no black box cluttering the map)
    if (region && region.polygon.length >= 3) {
      const roi = layerState('roi');
      upsertGeoJsonLayer(map, 'ws-roi', polygonFeature(region.polygon), {
        fill: roi.color,
        line: roi.color,
        fillOpacity: roi.visible ? roi.opacity : 0,
        lineWidth: 1.5,
      });
      if (map.getLayer('ws-roi:fill')) map.setPaintProperty('ws-roi:fill', 'fill-opacity', roi.visible ? roi.opacity : 0);
      if (map.getLayer('ws-roi:line')) map.setPaintProperty('ws-roi:line', 'line-opacity', roi.visible ? 0.55 : 0);
    } else if (map.getSource('ws-roi')) {
      upsertGeoJsonLayer(map, 'ws-roi', { type: 'FeatureCollection', features: [] }, {});
      if (map.getLayer('ws-roi:fill')) map.setPaintProperty('ws-roi:fill', 'fill-opacity', 0);
      if (map.getLayer('ws-roi:line')) map.setPaintProperty('ws-roi:line', 'line-opacity', 0);
    }

    // extracted corpus locations (geocoded places & labels; no black polygon box)
    const ieMarkerFeatures: GeoJSON.Feature[] = [];
    for (const loc of extractedLocations ?? []) {
      if (!loc.geocoded) continue;
      if (loc.lng !== null && loc.lat !== null) {
        ieMarkerFeatures.push({
          type: 'Feature',
          properties: { name: loc.name, role: loc.role },
          geometry: { type: 'Point', coordinates: [loc.lng, loc.lat] },
        });
      }
    }
    const mk = layerState('markers');
    const ieMarkerSrc = map.getSource('ws-ie-markers') as { setData: (d: unknown) => void } | undefined;
    if (ieMarkerSrc) {
      ieMarkerSrc.setData({ type: 'FeatureCollection', features: ieMarkerFeatures });
    } else {
      map.addSource('ws-ie-markers', { type: 'geojson', data: { type: 'FeatureCollection', features: ieMarkerFeatures } });
      map.addLayer({
        id: 'ws-ie-markers:circle',
        type: 'circle',
        source: 'ws-ie-markers',
        paint: {
          'circle-color': '#ffffff',
          'circle-radius': 6,
          'circle-stroke-width': 2.5,
          'circle-stroke-color': '#dc2626',
        },
      });
      map.addLayer({
        id: 'ws-ie-markers:label',
        type: 'symbol',
        source: 'ws-ie-markers',
        layout: {
          'text-field': ['get', 'name'],
          'text-size': 12,
          'text-offset': [0, 1.3],
          'text-anchor': 'top',
          'text-allow-overlap': false,
        },
        paint: {
          'text-color': '#ffffff',
          'text-halo-color': 'rgba(11, 12, 16, 0.9)',
          'text-halo-width': 1.8,
        },
      });
    }
    if (map.getLayer('ws-ie-markers:circle')) {
      map.setLayoutProperty('ws-ie-markers:circle', 'visibility', mk.visible ? 'visible' : 'none');
    }
    if (map.getLayer('ws-ie-markers:label')) {
      map.setLayoutProperty('ws-ie-markers:label', 'visibility', mk.visible ? 'visible' : 'none');
    }

    // scene footprints
    const fp = layerState('footprints');
    const footprintFeatures = drawableImages.map(({ bounds }) => polygonFeature(boundsPolygon(bounds as [number, number, number, number])));
    upsertGeoJsonLayer(map, 'ws-footprints', { type: 'FeatureCollection', features: footprintFeatures }, {
      fill: fp.color,
      line: fp.color,
      fillOpacity: fp.visible ? fp.opacity : 0,
      lineWidth: 1.2,
    });
    if (map.getLayer('ws-footprints:fill')) map.setPaintProperty('ws-footprints:fill', 'fill-opacity', fp.visible ? fp.opacity : 0);
    if (map.getLayer('ws-footprints:line')) map.setPaintProperty('ws-footprints:line', 'line-opacity', fp.visible ? 0.8 : 0);

    // evidence markers (from provenance.coordinates OR linked image centroid)
    const imageById = new Map(images.map((i) => [i.id, i]));
    const markerFeatures: GeoJSON.Feature[] = [];
    for (const item of evidence) {
      const provCoords =
        Array.isArray(item.provenance?.coordinates) && item.provenance.coordinates.length === 2
          ? ([Number(item.provenance.coordinates[0]), Number(item.provenance.coordinates[1])] as [number, number])
          : null;
      if (provCoords && Number.isFinite(provCoords[0]) && Number.isFinite(provCoords[1])) {
        markerFeatures.push({
          type: 'Feature',
          properties: { id: item.id, polarity: item.polarity, summary: item.summary.slice(0, 120) },
          geometry: { type: 'Point', coordinates: provCoords },
        });
        continue;
      }
      const image = item.image_id ? imageById.get(item.image_id) : undefined;
      const bounds = image ? readBounds(image) : null;
      if (!bounds) continue;
      markerFeatures.push({
        type: 'Feature',
        properties: { id: item.id, polarity: item.polarity, summary: item.summary.slice(0, 120) },
        geometry: {
          type: 'Point',
          coordinates: [(bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2],
        },
      });
    }
    const markerSource = map.getSource('ws-markers') as { setData: (d: unknown) => void } | undefined;
    if (markerSource) {
      markerSource.setData({ type: 'FeatureCollection', features: markerFeatures });
    } else {
      map.addSource('ws-markers', { type: 'geojson', data: { type: 'FeatureCollection', features: markerFeatures } });
      map.addLayer({
        id: 'ws-markers:circle',
        type: 'circle',
        source: 'ws-markers',
        paint: {
          'circle-color': [
            'match',
            ['get', 'polarity'],
            'supporting', DESIGN_COLORS.success,
            'contradicting', DESIGN_COLORS.danger,
            'insufficient', DESIGN_COLORS.warning,
            DESIGN_COLORS.neutral,
          ],
          'circle-radius': 6,
          'circle-stroke-width': 1.5,
          'circle-stroke-color': DESIGN_COLORS.surface,
        },
      });
    }
    if (map.getLayer('ws-markers:circle')) {
      map.setLayoutProperty('ws-markers:circle', 'visibility', mk.visible ? 'visible' : 'none');
    }

    // spatial heatmap (organic continuous green-yellow-orange-red hazard surface over the study region)
    const hm = layerState('heatmap');
    const anchors: Array<{ lng: number; lat: number; weight: number }> = [];
    for (const f of markerFeatures) {
      if (f.geometry.type === 'Point') {
        const [lng, lat] = f.geometry.coordinates as [number, number];
        const pol = (f.properties as { polarity?: string } | null)?.polarity;
        anchors.push({ lng, lat, weight: pol === 'supporting' ? 1.0 : pol === 'contradicting' ? 0.9 : 0.72 });
      }
    }
    for (const f of ieMarkerFeatures) {
      if (f.geometry.type === 'Point') {
        const [lng, lat] = f.geometry.coordinates as [number, number];
        const role = (f.properties as { role?: string } | null)?.role ?? '';
        const w = /primary|affected|epicenter/i.test(role) ? 1.0 : 0.88;
        anchors.push({ lng, lat, weight: w });
      }
    }
    const hmSignature = JSON.stringify({ anchors, poly: region?.polygon?.slice(0, 4) });
    if (hmSignature !== hmSignatureRef.current) {
      hmSignatureRef.current = hmSignature;
      if (map.getLayer('ws-heatmap:layer')) map.removeLayer('ws-heatmap:layer');
      if (map.getSource('ws-heatmap-img')) map.removeSource('ws-heatmap-img');
      if (map.getSource('ws-heatmap-src')) map.removeSource('ws-heatmap-src');
      const overlay = buildHazardHeatmapOverlay(anchors, region?.polygon);
      if (overlay) {
        map.addSource('ws-heatmap-img', {
          type: 'image',
          url: overlay.url,
          coordinates: overlay.coordinates,
        });
        const beforeLayer = map.getLayer('ws-ie-markers:circle') ? 'ws-ie-markers:circle' : undefined;
        map.addLayer(
          {
            id: 'ws-heatmap:layer',
            type: 'raster',
            source: 'ws-heatmap-img',
            paint: {
              'raster-opacity': hm.visible ? hm.opacity * 0.82 : 0,
              'raster-fade-duration': 0,
            },
          },
          beforeLayer,
        );
      }
    }
    if (map.getLayer('ws-heatmap:layer')) {
      map.setLayoutProperty('ws-heatmap:layer', 'visibility', hm.visible ? 'visible' : 'none');
      map.setPaintProperty('ws-heatmap:layer', 'raster-opacity', hm.visible ? hm.opacity * 0.82 : 0);
    }

    // comparison pair highlight
    const a = drawableImages.find((x) => x.img.id === compareA);
    const b = drawableImages.find((x) => x.img.id === compareB);
    const compareFeatures: GeoJSON.Feature[] = [];
    if (a) compareFeatures.push(polygonFeature(boundsPolygon(a.bounds as [number, number, number, number])));
    upsertGeoJsonLayer(map, 'ws-compare-a', { type: 'FeatureCollection', features: compareFeatures }, {
      fill: DESIGN_COLORS.primary,
      line: DESIGN_COLORS.primary,
      fillOpacity: 0.0,
      lineWidth: 2.5,
    });
    const bFeatures: GeoJSON.Feature[] = [];
    if (b) bFeatures.push(polygonFeature(boundsPolygon(b.bounds as [number, number, number, number])));
    upsertGeoJsonLayer(map, 'ws-compare-b', { type: 'FeatureCollection', features: bFeatures }, {
      fill: '#b87518',
      line: '#b87518',
      fillOpacity: compareOpacity,
      lineWidth: 2.5,
    });
    if (map.getLayer('ws-compare-a:fill')) map.setPaintProperty('ws-compare-a:fill', 'fill-opacity', 0);
    if (map.getLayer('ws-compare-b:fill')) map.setPaintProperty('ws-compare-b:fill', 'fill-opacity', compareOpacity);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [region, extractedLocations, drawableImages, evidence, layers, compareA, compareB, compareOpacity, images]);

  /* 3D terrain toggle */
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (terrain3d) {
      if (!map.getSource('ws-terrain-dem')) {
        map.addSource('ws-terrain-dem', {
          type: 'raster-dem',
          tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
          encoding: 'terrarium',
          tileSize: 256,
          maxzoom: 14,
        });
      }
      map.setTerrain({ source: 'ws-terrain-dem', exaggeration: 1.5 });
      map.easeTo({ pitch: 50, duration: 600 });
    } else {
      map.setTerrain(null);
      map.easeTo({ pitch: 0, duration: 500 });
    }
  }, [terrain3d]);

  /* fly to a selected evidence item / timeline event */
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const focus = (): LngLat | null => {
      const evCoords = selectedEvidence?.provenance?.coordinates;
      if (Array.isArray(evCoords) && evCoords.length === 2) {
        return [Number(evCoords[0]), Number(evCoords[1])];
      }
      if (selectedEvidence?.image_id) {
        const image = images.find((i) => i.id === selectedEvidence.image_id);
        const bounds = image ? readBounds(image) : null;
        if (bounds) return [(bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2];
      }
      if (selectedEvent?.coordinates) return selectedEvent.coordinates;
      if (region && region.polygon.length) {
        const lngs = region.polygon.map((p) => p[0]);
        const lats = region.polygon.map((p) => p[1]);
        return [round((Math.min(...lngs) + Math.max(...lngs)) / 2, 4), round((Math.min(...lats) + Math.max(...lats)) / 2, 4)];
      }
      return null;
    };
    const target = focus();
    if (target) map.flyTo({ center: target, zoom: Math.max(map.getZoom(), 9), duration: 900 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedEvidence?.id, selectedEvent?.id]);

  const imageById = (id: string) => images.find((i) => i.id === id);
  const aImage = imageById(compareA);
  const bImage = imageById(compareB);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="relative min-h-0 flex-1">
        <BaseMap
          basemap={basemap}
          onBasemapChange={setBasemap}
          center={region && region.polygon.length ? centroidOf(region.polygon) : [78.0, 22.5]}
          zoom={region ? 7 : 4}
          onLoad={(map) => {
            mapRef.current = map;
            /* force layer re-render on style reload */
            setLayers((prev) => [...prev]);
          }}
        />

        {/* layer controls */}
        <div className="absolute right-3 top-36 z-10 w-56 rounded-xl border border-line bg-white/90 p-3 shadow-sm backdrop-blur-md">
          <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-dim">
            <Layers className="h-3.5 w-3.5" /> Layers
          </div>
          <div className="space-y-2.5">
            {layers.map((layer) => (
              <div key={layer.id}>
                <div className="flex items-center justify-between gap-2">
                  <button
                    onClick={() => toggle(layer.id)}
                    className="flex items-center gap-2 text-left text-[12px] text-ink-dim hover:text-ink"
                    aria-pressed={layer.visible}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-sm border"
                      style={{
                        borderColor: layer.color,
                        background: layer.visible ? layer.color : 'transparent',
                      }}
                    />
                    {layer.label}
                  </button>
                  <span className="font-mono text-[9.5px] text-ink-faint">{Math.round(layer.opacity * 100)}%</span>
                </div>
                {layer.visible && (
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(layer.opacity * 100)}
                    onChange={(e) => setOpacity(layer.id, Number(e.target.value) / 100)}
                    className="mt-1 h-1 w-full cursor-pointer appearance-none rounded bg-line accent-primary"
                    aria-label={`${layer.label} opacity`}
                  />
                )}
              </div>
            ))}
          </div>
          <div className="mt-3 border-t border-line pt-2.5">
            <button
              type="button"
              onClick={() => setTerrain3d((v) => !v)}
              aria-pressed={terrain3d}
              className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-[11.5px] font-medium transition ${
                terrain3d
                  ? 'border-primary bg-primary text-white'
                  : 'border-line bg-elevated text-ink-dim hover:text-ink'
              }`}
            >
              <span className="flex items-center gap-1.5">
                <Mountain className="h-3.5 w-3.5" /> 3D Terrain
              </span>
              <span className="font-mono text-[9.5px]">{terrain3d ? 'ON' : 'OFF'}</span>
            </button>
          </div>
          <div className="mt-2.5 border-t border-line pt-2 font-mono text-[9.5px] uppercase tracking-wider text-ink-faint">
            {(extractedLocations ?? []).filter((l) => l.geocoded).length} locations pinned ·{' '}
            {evidence.filter((e) => Boolean(e.image_id || (Array.isArray(e.provenance?.coordinates) && e.provenance.coordinates.length === 2))).length}{' '}
            findings mapped
            {drawableImages.length > 0 ? ` · ${drawableImages.length} images` : ''}
          </div>
        </div>
      </div>

      {/* scene comparison strip — only shown when 2+ georeferenced scenes exist */}
      {drawableImages.length >= 2 && (
        <div className="shrink-0 border-t border-line bg-surface px-4 py-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-dim">
              <SplitSquareHorizontal className="h-3.5 w-3.5" /> Image comparison
            </span>

            <select
              value={compareA}
              onChange={(e) => setCompareAOverride(e.target.value)}
              className="h-7 rounded-md border border-line bg-inputbg px-2 text-[12px] text-ink"
              aria-label="Scene A (before)"
            >
              <option value="">Before image…</option>
              {drawableImages.map(({ img }) => (
                <option key={img.id} value={img.id}>
                  {img.acquisition_at?.slice(0, 10) ?? 'no date'} · {img.original_filename}
                </option>
              ))}
            </select>

            <span className="font-mono text-[10px] uppercase tracking-wider text-primary">vs</span>

            <select
              value={compareB}
              onChange={(e) => setCompareBOverride(e.target.value)}
              className="h-7 rounded-md border border-line bg-inputbg px-2 text-[12px] text-ink"
              aria-label="Scene B (after)"
            >
              <option value="">After image…</option>
              {drawableImages.map(({ img }) => (
                <option key={img.id} value={img.id}>
                  {img.acquisition_at?.slice(0, 10) ?? 'no date'} · {img.original_filename}
                </option>
              ))}
            </select>

            <div className="flex min-w-40 items-center gap-2">
              <span className="font-mono text-[9.5px] uppercase text-ink-faint">Overlay</span>
              <Slider value={compareOpacity} onChange={setCompareOpacity} ariaLabel="Scene B opacity" />
              <span className="w-8 font-mono text-[10px] text-ink-dim">{Math.round(compareOpacity * 100)}%</span>
            </div>

            {aImage && bImage && (
              <span className="font-mono text-[10px] text-ink-faint">
                {Math.abs(Math.round((Date.parse(bImage.acquisition_at ?? '') - Date.parse(aImage.acquisition_at ?? '')) / 86_400_000)) || '?'} days apart
              </span>
            )}
          </div>
          <div className="mt-2 flex flex-wrap gap-4 font-mono text-[10.5px] text-ink-faint">
            <span className="text-primary">A · {aImage?.original_filename} {aImage ? `(${aImage.width}×${aImage.height})` : ''}</span>
            <span className="text-warning">B · {bImage?.original_filename} {bImage ? `(${bImage.width}×${bImage.height})` : ''}</span>
            {aImage && (
              <span>
                Center {formatCoord([(readBounds(aImage)![0] + readBounds(aImage)![2]) / 2, (readBounds(aImage)![1] + readBounds(aImage)![3]) / 2])}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function centroidOf(ring: LngLat[]): LngLat {
  const lngs = ring.map((p) => p[0]);
  const lats = ring.map((p) => p[1]);
  return [(Math.min(...lngs) + Math.max(...lngs)) / 2, (Math.min(...lats) + Math.max(...lats)) / 2];
}
