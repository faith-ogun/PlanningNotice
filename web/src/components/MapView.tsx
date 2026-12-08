import { useEffect, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import type { GeoJSONSource, MapLayerMouseEvent } from 'maplibre-gl'
import { BIG, CATEGORY, IRELAND_BOUNDS, councilShort, formatDate, type Application, type Category } from '../data/applications'

export type Camera = { kind: 'ireland' | 'home' | 'route' | 'app'; key: number }

type Props = {
  apps: Application[]
  byId: Map<number, Application>
  enabled: Set<Category>
  selectedId: number | null
  onSelect: (id: number | null) => void
  home: [number, number]
  rings: { km: number; label: string }[]
  showRoute: boolean
  camera: Camera
  /** A small map inside a page: no zoom buttons, the page keeps the scroll wheel, and touch scrolls the page. */
  embedded?: boolean
  /** Padding when the whole country is shown, and when the camera frames her home and the application. */
  fitPadding?: maplibregl.PaddingOptions
  routePadding?: maplibregl.PaddingOptions
}

const FIT_PADDING = { top: 30, bottom: 30, left: 30, right: 320 }
const ROUTE_PADDING = { top: 110, bottom: 110, left: 440, right: 110 }

const STYLE = 'https://tiles.openfreemap.org/styles/positron'

function circlePolygon(center: [number, number], km: number, steps = 96): [number, number][] {
  const [lon, lat] = center
  const dLat = km / 111.32
  const dLon = km / (111.32 * Math.cos((lat * Math.PI) / 180))
  const ring: [number, number][] = []
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * 2 * Math.PI
    ring.push([lon + dLon * Math.cos(t), lat + dLat * Math.sin(t)])
  }
  return ring
}

const colorMatch = [
  'match',
  ['get', 'c'],
  ...(Object.entries(CATEGORY) as [Category, { color: string }][]).flatMap(([k, v]) => [k, v.color]),
  '#9aa5ab',
] as unknown as maplibregl.ExpressionSpecification

function homeMarkerElement(): HTMLElement {
  const el = document.createElement('div')
  el.setAttribute('aria-label', 'Sample resident home, rounded to 100 metres')
  el.innerHTML = `
    <svg width="38" height="46" viewBox="0 0 38 46" style="filter: drop-shadow(0 3px 4px rgb(11 74 37 / .35))">
      <path d="M19 45c-1.2-5.6-4.4-9.8-9.1-14.6A17 17 0 1 1 28.1 30.4C23.4 35.2 20.2 39.4 19 45Z" fill="#106833" stroke="#fff" stroke-width="2.5"/>
      <path d="M11.5 18.5 19 12l7.5 6.5V26a1 1 0 0 1-1 1h-4.2v-5h-4.6v5h-4.2a1 1 0 0 1-1-1Z" fill="#fff"/>
    </svg>`
  return el
}

function labelElement(text: string): HTMLElement {
  const el = document.createElement('div')
  el.textContent = text
  el.style.cssText =
    'font: 600 13px/1 var(--font-mono); letter-spacing:.04em; color:#0b4a25; background:rgb(255 255 255 / .9); padding:4px 7px; border-radius:6px; border:1px solid #c9d4c5; white-space:nowrap; pointer-events:none'
  return el
}

function beaconElement(): HTMLElement {
  const el = document.createElement('div')
  el.style.cssText = 'width:22px;height:22px;position:relative;pointer-events:none'
  el.innerHTML = '<span class="pn-beacon"></span><span class="pn-beacon" style="animation-delay:.9s"></span>'
  return el
}

export function MapView({
  apps,
  byId,
  enabled,
  selectedId,
  onSelect,
  home,
  rings,
  showRoute,
  camera,
  embedded = false,
  fitPadding = FIT_PADDING,
  routePadding = ROUTE_PADDING,
}: Props) {
  const container = useRef<HTMLDivElement>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const beacon = useRef<maplibregl.Marker | null>(null)
  const [ready, setReady] = useState(false)
  const onSelectRef = useRef(onSelect)
  onSelectRef.current = onSelect

  // Create the map once.
  useEffect(() => {
    const map = new maplibregl.Map({
      container: container.current!,
      style: STYLE,
      bounds: IRELAND_BOUNDS,
      fitBoundsOptions: { padding: fitPadding },
      attributionControl: { compact: true },
      scrollZoom: !embedded,
      // On a phone the embedded map leaves one-finger scrolling to the page.
      dragPan: !(embedded && window.matchMedia('(pointer: coarse)').matches),
      touchZoomRotate: !embedded,
      maxBounds: [
        [-18, 48.5],
        [4, 58.5],
      ],
    })
    if (!embedded) map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
    mapRef.current = map

    map.on('load', () => {
      // A small embedded map starts with its credits folded into the (i) button.
      if (embedded) container.current?.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show')
      map.addSource('apps', {
        type: 'geojson',
        data: {
          type: 'FeatureCollection',
          features: apps.map((a) => ({
            type: 'Feature',
            id: a.id,
            geometry: { type: 'Point', coordinates: [a.lon, a.lat] },
            properties: { id: a.id, c: a.cat },
          })),
        },
      })
      map.addSource('rings', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
      map.addSource('route', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })

      map.addLayer({
        id: 'heat',
        type: 'heatmap',
        source: 'apps',
        maxzoom: 11,
        paint: {
          'heatmap-weight': 0.4,
          'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 5, 0.22, 7, 0.45, 10, 1.3],
          'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 5, 4, 7, 8, 10, 18],
          'heatmap-color': [
            'interpolate',
            ['linear'],
            ['heatmap-density'],
            0,
            'rgba(228,241,224,0)',
            0.12,
            'rgba(205,229,197,0.55)',
            0.3,
            '#a9d29b',
            0.5,
            '#7db26f',
            0.7,
            '#3f8f4f',
            0.85,
            '#106833',
            1,
            '#0b4a25',
          ],
          'heatmap-opacity': ['interpolate', ['linear'], ['zoom'], 8, 0.85, 10.5, 0],
        },
      })
      map.addLayer({
        id: 'ring-fill',
        type: 'fill',
        source: 'rings',
        filter: ['==', ['get', 'inner'], 1],
        paint: { 'fill-color': '#106833', 'fill-opacity': 0.06 },
      })
      map.addLayer({
        id: 'ring-line',
        type: 'line',
        source: 'rings',
        paint: { 'line-color': '#106833', 'line-width': 2, 'line-dasharray': [2, 2], 'line-opacity': 0.8 },
      })
      map.addLayer({
        id: 'pts-other',
        type: 'circle',
        source: 'apps',
        minzoom: 9.5,
        filter: ['==', ['get', 'c'], 'other'],
        paint: {
          'circle-color': '#9aa5ab',
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 9.5, 2.5, 14, 6],
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 1,
          'circle-opacity': ['interpolate', ['linear'], ['zoom'], 9.5, 0, 10.5, 0.9],
          'circle-stroke-opacity': ['interpolate', ['linear'], ['zoom'], 9.5, 0, 10.5, 1],
        },
      })
      map.addLayer({
        id: 'route-line',
        type: 'line',
        source: 'route',
        layout: { 'line-cap': 'round' },
        paint: { 'line-color': '#f2a722', 'line-width': 3.5, 'line-dasharray': [1, 2] },
      })
      map.addLayer({
        id: 'pts-big',
        type: 'circle',
        source: 'apps',
        filter: ['in', ['get', 'c'], ['literal', BIG]],
        paint: {
          'circle-color': colorMatch,
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, 3.2, 10, 6, 14, 10],
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 6, 1, 12, 2],
        },
      })
      map.addLayer({
        id: 'selected',
        type: 'circle',
        source: 'apps',
        filter: ['==', ['get', 'id'], -1],
        paint: {
          'circle-color': colorMatch,
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, 6, 14, 13],
          'circle-stroke-color': '#15232b',
          'circle-stroke-width': 3,
        },
      })

      const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 12, maxWidth: '300px' })
      const hover = (e: MapLayerMouseEvent) => {
        const f = e.features?.[0]
        if (!f) return
        const a = byId.get(Number(f.properties?.id))
        if (!a) return
        map.getCanvas().style.cursor = 'pointer'
        const meta = CATEGORY[a.cat]
        popup
          .setLngLat([a.lon, a.lat])
          .setHTML(
            `<div style="display:flex;gap:8px;align-items:center;margin-bottom:4px"><span style="width:10px;height:10px;border-radius:9999px;background:${meta.color};box-shadow:0 0 0 2px #fff"></span><b>${meta.label}</b></div>` +
              `<div>${councilShort(a.authority)} · ${a.ref}</div><div style="color:#586a77">Received ${formatDate(a.received)}</div>`,
          )
          .addTo(map)
      }
      const leave = () => {
        map.getCanvas().style.cursor = ''
        popup.remove()
      }
      const click = (e: MapLayerMouseEvent) => {
        const f = e.features?.[0]
        if (f) onSelectRef.current(Number(f.properties?.id))
      }
      for (const layer of ['pts-big', 'pts-other']) {
        map.on('mousemove', layer, hover)
        map.on('mouseleave', layer, leave)
        map.on('click', layer, click)
      }

      new maplibregl.Marker({ element: homeMarkerElement(), anchor: 'bottom' }).setLngLat(home).addTo(map)
      setReady(true)
    })

    return () => {
      map.remove()
      mapRef.current = null
      setReady(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Rings around the home, with labels on the north edge.
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    ;(map.getSource('rings') as GeoJSONSource).setData({
      type: 'FeatureCollection',
      features: rings.map((r, i) => ({
        type: 'Feature',
        geometry: { type: 'Polygon', coordinates: [circlePolygon(home, r.km)] },
        properties: { inner: i === 0 ? 1 : 0 },
      })),
    })
    const markers = rings.map((r) =>
      new maplibregl.Marker({ element: labelElement(r.label), anchor: 'bottom' })
        .setLngLat([home[0], home[1] + r.km / 111.32])
        .addTo(map),
    )
    // Ring labels only make sense once the rings are big enough to see.
    const showLabels = () => {
      const z = map.getZoom()
      markers.forEach((m, i) => (m.getElement().style.visibility = z >= (rings[i].km < 1 ? 12.5 : 9.5) ? 'visible' : 'hidden'))
    }
    showLabels()
    map.on('zoom', showLabels)
    return () => {
      map.off('zoom', showLabels)
      markers.forEach((m) => m.remove())
    }
  }, [ready, rings, home])

  // Category filters.
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    const on = [...enabled]
    map.setFilter('heat', ['in', ['get', 'c'], ['literal', on]])
    map.setFilter('pts-big', ['in', ['get', 'c'], ['literal', on.filter((c) => c !== 'other')]])
    map.setLayoutProperty('pts-other', 'visibility', enabled.has('other') ? 'visible' : 'none')
  }, [ready, enabled])

  // Selection: halo, beacon and the dashed route from home.
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    map.setFilter('selected', ['==', ['get', 'id'], selectedId ?? -1])
    const a = selectedId != null ? byId.get(selectedId) : undefined
    beacon.current?.remove()
    beacon.current = null
    if (a) beacon.current = new maplibregl.Marker({ element: beaconElement() }).setLngLat([a.lon, a.lat]).addTo(map)
    ;(map.getSource('route') as GeoJSONSource).setData({
      type: 'FeatureCollection',
      features:
        a && showRoute
          ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates: [home, [a.lon, a.lat]] }, properties: {} }]
          : [],
    })
  }, [ready, selectedId, showRoute, byId, home])

  // Camera moves.
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    const a = selectedId != null ? byId.get(selectedId) : undefined
    const opts = { duration: 1800, essential: true }
    if (camera.kind === 'ireland') map.fitBounds(IRELAND_BOUNDS, { padding: fitPadding, ...opts })
    else if (camera.kind === 'home') map.flyTo({ center: home, zoom: 11.2, ...opts })
    else if ((camera.kind === 'route' || camera.kind === 'app') && a)
      map.fitBounds(
        [
          [Math.min(home[0], a.lon), Math.min(home[1], a.lat)],
          [Math.max(home[0], a.lon), Math.max(home[1], a.lat)],
        ],
        { padding: routePadding, maxZoom: camera.kind === 'app' ? 14 : 13, ...opts },
      )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, camera.key])

  // MapLibre sets position: relative on its container, so the absolute frame wraps it.
  return (
    <div className="absolute inset-0">
      <div ref={container} className="h-full w-full" />
    </div>
  )
}
