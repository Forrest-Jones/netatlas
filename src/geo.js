import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { $, data, esc, fmt } from './util.js';

let map, loaded;
const U = (f) => new URL(`data/${f}`, document.baseURI).href;
const empty = { type: 'FeatureCollection', features: [] };

export function initMap() {
  if (loaded) return loaded;
  maplibregl.setWorkerUrl(new URL('vendor/maplibre-gl-worker.mjs', document.baseURI).href);
  map = new maplibregl.Map({
    container: 'map', attributionControl: false, renderWorldCopies: true, center: [10, 25], zoom: 1.3, minZoom: 0.6, maxZoom: 9, dragRotate: false,
    style: { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#05060f' } }] },
  });
  map.touchZoomRotate.disableRotation(); window.__map = map;
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
  map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: 'Cables © <a href="https://www.submarinecablemap.com" target="_blank">TeleGeography</a> (CC BY-SA 4.0) · IXPs © <a href="https://www.peeringdb.com" target="_blank">PeeringDB</a> · Countries: Natural Earth' }));
  loaded = new Promise((res) => map.on('load', () => {
    map.addSource('countries', { type: 'geojson', data: U('countries.geojson') });
    map.addLayer({ id: 'land', type: 'fill', source: 'countries', paint: { 'fill-color': '#0d1230', 'fill-opacity': 0.95 } });
    map.addLayer({ id: 'borders', type: 'line', source: 'countries', paint: { 'line-color': '#26305e', 'line-width': 0.5 } });
    map.addSource('cables', { type: 'geojson', data: U('cables.geojson') });
    map.addLayer({ id: 'cables-glow', type: 'line', source: 'cables', layout: { 'line-cap': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 4, 'line-opacity': 0.12, 'line-blur': 3 } });
    map.addLayer({ id: 'cables', type: 'line', source: 'cables', layout: { 'line-cap': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': ['interpolate', ['linear'], ['zoom'], 1, 0.8, 6, 2.2], 'line-opacity': 0.85 } });
    map.addSource('landing', { type: 'geojson', data: U('landing.geojson') });
    map.addLayer({ id: 'landing', type: 'circle', source: 'landing', paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 1, 1.2, 6, 4], 'circle-color': '#e8f6ff', 'circle-opacity': 0.8 } });
    map.addSource('ixps', { type: 'geojson', data: U('ixps.geojson') });
    map.addLayer({ id: 'ixps', type: 'circle', source: 'ixps', paint: {
      'circle-radius': ['interpolate', ['linear'], ['get', 'nets'], 0, 2, 100, 4, 1000, 9, 2000, 13], 'circle-color': '#ffd23f', 'circle-opacity': 0.55, 'circle-stroke-color': '#ffd23f', 'circle-stroke-width': 0.8 } });
    // Tor layer
    map.addSource('tor', { type: 'geojson', data: empty });
    map.addLayer({ id: 'tor', type: 'circle', source: 'tor', layout: { visibility: 'none' }, paint: {
      'circle-radius': ['interpolate', ['linear'], ['sqrt', ['get', 'w']], 0, 3, 1, 34],
      'circle-color': ['interpolate', ['linear'], ['get', 'exitShare'], 0, '#7a3cff', 0.3, '#ff2bd6', 0.6, '#ff5b5b'],
      'circle-opacity': 0.55, 'circle-stroke-color': '#ff9bf0', 'circle-stroke-width': 1 } });
    map.addSource('circuit', { type: 'geojson', data: empty });
    map.addLayer({ id: 'circuit', type: 'line', source: 'circuit', paint: { 'line-color': '#22f5ff', 'line-width': 2.5, 'line-dasharray': [1, 1.5] } });
    // domain marker
    map.addSource('pin', { type: 'geojson', data: empty });
    map.addLayer({ id: 'pin-halo', type: 'circle', source: 'pin', paint: { 'circle-radius': 18, 'circle-color': '#22f5ff', 'circle-opacity': 0.18 } });
    map.addLayer({ id: 'pin', type: 'circle', source: 'pin', paint: { 'circle-radius': 6, 'circle-color': '#22f5ff', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
    const pop = new maplibregl.Popup({ closeButton: false, closeOnClick: true, maxWidth: '260px', className: 'np' });
    const show = (e, html) => pop.setLngLat(e.lngLat).setHTML(html).addTo(map);
    map.on('click', 'cables', (e) => show(e, `<b>${esc(e.features[0].properties.name)}</b><br><a target="_blank" rel="noopener" href="https://www.submarinecablemap.com/submarine-cable/${esc(e.features[0].properties.id)}">Cable details ↗</a>`));
    map.on('click', 'ixps', (e) => { const p = e.features[0].properties; show(e, `<b>${esc(p.name)}</b><br>${esc(p.city)}, ${esc(p.cc)} · ${fmt(p.nets)} networks connected<br><a target="_blank" rel="noopener" href="https://www.peeringdb.com/ix/${p.id}">PeeringDB ↗</a>`); });
    map.on('click', 'landing', (e) => show(e, `<b>Cable landing</b><br>${esc(e.features[0].properties.name)}`));
    map.on('click', 'tor', (e) => { const p = e.features[0].properties; show(e, `<b>${esc(p.name)}</b><br>${fmt(p.n)} relays · ${fmt(p.g)} guard · ${fmt(p.x)} exit<br><a href="#view=dark&cc=${p.cc}">Open country →</a>`); });
    for (const l of ['cables', 'ixps', 'landing', 'tor']) { map.on('mouseenter', l, () => (map.getCanvas().style.cursor = 'pointer')); map.on('mouseleave', l, () => (map.getCanvas().style.cursor = '')); }
    res(map);
  }));
  return loaded;
}
export const getMap = () => map;
export function setMode(mode) {
  if (!map) return;
  const geo = mode === 'geo', dark = mode === 'dark';
  const vis = (id, on) => map.getLayer(id) && map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
  vis('cables', !dark); vis('cables-glow', !dark); vis('landing', geo); vis('ixps', geo); vis('tor', dark); vis('circuit', dark);
  vis('pin', mode === 'light'); vis('pin-halo', mode === 'light');
  map.resize();
}
export function setPin(lon, lat) {
  map.getSource('pin').setData({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] }, properties: {} }] });
  map.flyTo({ center: [lon, lat], zoom: 3.2, speed: 1.4, padding: padL() });
}
export function setTor(fc) { map.getSource('tor').setData(fc); }
export function setCircuit(coords) {
  map.getSource('circuit').setData({ type: 'FeatureCollection', features: coords.length > 1 ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates: coords }, properties: {} }] : [] });
}
export function flyTo(lon, lat, zoom = 3) { map.flyTo({ center: [lon, lat], zoom, padding: padL() }); }
const padL = () => (innerWidth > 720 ? { left: 390, top: 0, right: 0, bottom: 0 } : { left: 0, top: 0, right: 0, bottom: Math.round(innerHeight * 0.45) });
