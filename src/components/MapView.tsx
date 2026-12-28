'use client';

import * as maplibregl from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import { useI18n } from './i18n.tsx';
import { SOURCES } from '@/lib/sources/attribution.ts';
import type { Area, BBox, Lead } from '@/lib/types.ts';
import { STATUS_COLORS } from './status.tsx';

// Подложка сама называет OpenFreeMap, OpenMapTiles и OSM. Эта строка нужна, пока она не загрузилась, и для Overture.
const ATTRIBUTION = [SOURCES[0], SOURCES[3]].map((s) => `<a href="${s.url}" target="_blank" rel="noopener">${s.credit}</a>`).join(', ');

interface Props {
  styleUrl: string;
  dark: boolean;
  leads: Lead[];
  selected: Lead | null;
  area: Area | null;
  onSelect: (id: string) => void;
  onSearchArea: (bbox: BBox) => void;
}

type Collection = GeoJSON.FeatureCollection;
const collection = (features: GeoJSON.Feature[]): Collection => ({ type: 'FeatureCollection', features });

const points = (leads: Lead[]) =>
  collection(
    leads.map((l) => ({
      type: 'Feature',
      properties: { id: l.id, color: STATUS_COLORS[l.status] },
      geometry: { type: 'Point', coordinates: [l.lon, l.lat] },
    })),
  );

function outline(area: Area | null): Collection {
  if (!area || area.kind === 'bbox') return collection([]);
  const [w, s, e, n] = area.bbox;
  const geometry = (area.geometry ?? { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] }) as GeoJSON.Geometry;
  return collection([{ type: 'Feature', properties: {}, geometry }]);
}

interface Data {
  leads: Lead[];
  selected: Lead | null;
  area: Area | null;
  dark: boolean;
}

/** Свои источники и слои поверх подложки. Вызывается и после смены стиля: она их стирает. */
function addLayers(map: maplibregl.Map, data: Data) {
  if (map.getSource('leads')) return;
  const accent = data.dark ? '#5eead4' : '#0f766e';
  map.addSource('area', { type: 'geojson', data: outline(data.area) });
  map.addSource('leads', { type: 'geojson', data: points(data.leads), cluster: true, clusterRadius: 46, clusterMaxZoom: 14 });
  map.addSource('selected', { type: 'geojson', data: points(data.selected ? [data.selected] : []) });
  map.addLayer({ id: 'area', type: 'line', source: 'area', paint: { 'line-color': accent, 'line-width': 2, 'line-dasharray': [3, 2] } });
  map.addLayer({
    id: 'clusters',
    type: 'circle',
    source: 'leads',
    filter: ['has', 'point_count'],
    paint: {
      'circle-color': '#0f766e',
      'circle-opacity': 0.92,
      'circle-radius': ['step', ['get', 'point_count'], 15, 50, 19, 250, 24, 1000, 30],
      'circle-stroke-width': 3,
      'circle-stroke-color': data.dark ? 'rgba(94,234,212,0.35)' : 'rgba(15,118,110,0.3)',
    },
  });
  // Подписи требуют шрифтов из стиля подложки.
  if (map.getStyle().glyphs) {
    map.addLayer({
      id: 'cluster-count',
      type: 'symbol',
      source: 'leads',
      filter: ['has', 'point_count'],
      layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-size': 12, 'text-font': ['Noto Sans Bold'], 'text-allow-overlap': true },
      paint: { 'text-color': '#ffffff' },
    });
  }
  map.addLayer({
    id: 'points',
    type: 'circle',
    source: 'leads',
    filter: ['!', ['has', 'point_count']],
    paint: { 'circle-color': ['get', 'color'], 'circle-radius': 7, 'circle-stroke-width': 2, 'circle-stroke-color': '#ffffff' },
  });
  map.addLayer({
    id: 'selected',
    type: 'circle',
    source: 'selected',
    paint: { 'circle-color': ['get', 'color'], 'circle-radius': 11, 'circle-stroke-width': 4, 'circle-stroke-color': data.dark ? '#ffffff' : '#0b1220' },
  });
}

export default function MapView({ styleUrl, dark, leads, selected, area, onSelect, onSearchArea }: Props) {
  const { t } = useI18n();
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const data = useRef<Data>({ leads, selected, area, dark });
  const select = useRef(onSelect);
  const style = useRef(styleUrl);
  const fitted = useRef(false);
  // Карта создаётся заново при смене языка (key у родителя), поэтому подписи берутся один раз.
  const labels = useRef(t.map);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    select.current = onSelect;
  }, [onSelect]);

  useEffect(() => {
    let map: maplibregl.Map;
    try {
      maplibregl.setWorkerUrl('/maplibre/maplibre-gl-worker.mjs');
      map = new maplibregl.Map({
        // Подписи кнопок для чтения с экрана.
        locale: { 'NavigationControl.ZoomIn': labels.current.zoomIn, 'NavigationControl.ZoomOut': labels.current.zoomOut, 'Map.Title': labels.current.title },
        container: container.current!,
        style: style.current,
        center: [28.83, 47.02],
        zoom: 11,
        attributionControl: { compact: false, customAttribution: ATTRIBUTION },
        dragRotate: false,
        pitchWithRotate: false,
      });
    } catch (error) {
      console.error(error);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setFailed(true);
      return;
    }
    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
    map.on('style.load', () => addLayers(map, data.current));
    map.on('click', (event) => {
      const layers = ['selected', 'points', 'clusters'].filter((id) => map.getLayer(id));
      const { x, y } = event.point;
      // Небольшой запас вокруг пальца или курсора.
      const [hit] = map.queryRenderedFeatures([[x - 6, y - 6], [x + 6, y + 6]], { layers });
      if (!hit) return;
      if (hit.properties.cluster) {
        const source = map.getSource('leads') as maplibregl.GeoJSONSource;
        const center = (hit.geometry as GeoJSON.Point).coordinates as [number, number];
        void source.getClusterExpansionZoom(hit.properties.cluster_id as number).then((zoom) => map.easeTo({ center, zoom }));
      } else select.current(hit.properties.id as string);
    });
    for (const layer of ['points', 'clusters']) {
      map.on('mouseenter', layer, () => (map.getCanvas().style.cursor = 'pointer'));
      map.on('mouseleave', layer, () => (map.getCanvas().style.cursor = ''));
    }
    // Положение карты в атрибутах: для сквозных тестов.
    map.on('movestart', () => container.current?.setAttribute('data-moving', 'true'));
    map.on('moveend', () => {
      container.current?.setAttribute('data-moving', 'false');
      const { lng, lat } = map.getCenter();
      container.current?.setAttribute('data-center', `${lat.toFixed(5)},${lng.toFixed(5)}`);
      container.current?.setAttribute('data-zoom', map.getZoom().toFixed(1));
    });
    const resize = new ResizeObserver(() => map.resize());
    resize.observe(container.current!);
    return () => {
      resize.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    data.current = { leads, selected, area, dark };
  });

  useEffect(() => {
    if (style.current === styleUrl) return;
    style.current = styleUrl;
    mapRef.current?.setStyle(styleUrl, { diff: false });
  }, [styleUrl]);

  useEffect(() => {
    (mapRef.current?.getSource('leads') as maplibregl.GeoJSONSource | undefined)?.setData(points(leads));
  }, [leads]);

  const areaKey = area ? `${area.id}:${area.bbox.join(',')}` : '';
  useEffect(() => {
    const map = mapRef.current;
    const next = data.current.area;
    if (!map || !next) return;
    (map.getSource('area') as maplibregl.GeoJSONSource | undefined)?.setData(outline(next));
    // Область «на карте» уже на экране: не двигаем.
    if (next.kind === 'bbox') return;
    // Первый подгон без анимации: иначе щелчок сразу после загрузки обрывает его на полпути.
    map.fitBounds(next.bbox, { padding: 32, duration: fitted.current ? 600 : 0 });
    fitted.current = true;
  }, [areaKey]);

  const selectedKey = selected?.id;
  useEffect(() => {
    const map = mapRef.current;
    const lead = data.current.selected;
    (map?.getSource('selected') as maplibregl.GeoJSONSource | undefined)?.setData(points(lead ? [lead] : []));
  }, [selected]);

  useEffect(() => {
    const map = mapRef.current;
    const lead = data.current.selected;
    if (!map || !lead) return;
    // На широком экране карточка закрывает правую часть карты, на узком — нижнюю.
    const { clientWidth: width, clientHeight: height } = map.getContainer();
    const offset: [number, number] = window.matchMedia('(max-width: 760px)').matches ? [0, -height * 0.3] : [width > 700 ? -190 : 0, 0];
    map.easeTo({ center: [lead.lon, lead.lat], zoom: Math.max(map.getZoom(), 16), offset, duration: 700 });
  }, [selectedKey]);

  function searchHere() {
    const bounds = mapRef.current?.getBounds();
    if (bounds) onSearchArea([bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()]);
  }

  return (
    <div className="map-wrap">
      <div ref={container} className="map" role="region" aria-label={t.map.label} />
      {failed ? (
        <p className="map-failed">{t.map.unavailable}</p>
      ) : (
        <button type="button" className="search-here" onClick={searchHere}>
          {t.search.thisArea}
        </button>
      )}
    </div>
  );
}
