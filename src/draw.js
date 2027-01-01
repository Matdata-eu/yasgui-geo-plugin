// Spatial filter drawing: overlays leaflet-draw on the map, listens for
// drawn polygons/rectangles and shows a copyable GeoSPARQL snippet.

import 'leaflet-draw/dist/leaflet.draw.css';
import 'leaflet-draw';
import L from 'leaflet';
import { polygonToWKT, buildSpatialFilter } from './draw-helpers.js';
import { setIcon } from './icons.js';

const rectangleToLatLngs = (bounds) => [
  bounds.getSouthWest(),
  bounds.getSouthEast(),
  bounds.getNorthEast(),
  bounds.getNorthWest(),
];

/**
 * Enable spatial-filter drawing on the given map.
 * Adds a minimal 3-button map toolbar (rectangle, polygon, delete) unless
 * `toolbar: false`, in which case the caller drives drawing through the
 * returned handle (the host plugin toolbar does this).
 * Right-click finishes an in-progress polygon.
 *
 * The filter targets come from `getTargets`, read each time a snippet is
 * shown because the columns change between results: one entry per geometry
 * variable on the map (`{ kind: 'geometry', variable, crs, visible }`) or the
 * lat/lon variables a point column was built from (`{ kind: 'latlon', lat,
 * lon, numeric }`). With several targets the panel offers a choice. Without
 * `getTargets` the snippet uses `?geom` in the given `crs`.
 *
 * @param {L.Map} map
 * @param {{
 *   onWKT?: (wkt: string) => void,
 *   crs?: string|null,
 *   toolbar?: boolean,
 *   getTargets?: () => Array<object>,
 *   getPrefixes?: () => Record<string, string>,
 * }} [opts]
 * @returns {{
 *   toggleRectangle: () => void,
 *   togglePolygon: () => void,
 *   clear: () => void,
 *   refresh: () => void,
 *   getMode: () => ('rectangle'|'polygon'|null),
 *   onModeChange: (listener: (mode: 'rectangle'|'polygon'|null) => void) => () => void,
 * }}
 */
export const enableDrawing = (map, { onWKT, crs = null, toolbar = true, getTargets, getPrefixes } = {}) => {
  const drawnItems = new L.FeatureGroup().addTo(map);
  let activeHandler = null;
  let polyHandler = null;
  let mode = null;
  let lastShape = null; // { latlngs, shape } of the finished shape
  let selectedKey = null; // target picked in the panel
  const listeners = new Set();

  const setMode = (next) => {
    mode = next;
    for (const listener of listeners) listener(mode);
  };

  const deactivateAll = () => {
    if (activeHandler) {
      try { activeHandler.disable(); } catch { /* ignore */ }
      activeHandler = null;
    }
    polyHandler = null;
    setMode(null);
  };

  const toggleRectangle = () => {
    if (activeHandler) { deactivateAll(); return; }
    const handler = new L.Draw.Rectangle(map, { showArea: false, shapeOptions: { color: '#3388ff', weight: 2 } });
    activeHandler = handler;
    setMode('rectangle');
    // Delay enable() so the button's mouseup doesn't trigger an immediate rectangle finish
    setTimeout(() => { if (activeHandler === handler) handler.enable(); }, 50);
  };

  const togglePolygon = () => {
    if (activeHandler) { deactivateAll(); return; }
    const handler = new L.Draw.Polygon(map, {
      allowIntersection: false,
      showArea: false,
      shapeOptions: { color: '#3388ff', weight: 2 },
    });
    activeHandler = handler;
    polyHandler = handler;
    setMode('polygon');
    handler.enable();
  };

  const clear = () => {
    deactivateAll();
    drawnItems.clearLayers();
    lastShape = null;
    const container = panel.getContainer?.();
    if (container) container.style.display = 'none';
  };

  // --- 3-button map toolbar (when the host has no plugin toolbar) ---
  const Toolbar = L.Control.extend({
    options: { position: 'topleft' },
    onAdd() {
      const div = L.DomUtil.create('div', 'leaflet-bar yasgui-geo-draw-toolbar');

      const mkBtn = (iconName, title, onClick) => {
        const a = document.createElement('a');
        a.href = '#';
        a.title = title;
        a.setAttribute('role', 'button');
        a.setAttribute('aria-label', title);
        setIcon(a, iconName);
        a.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); onClick(); });
        return a;
      };

      const rectBtn = mkBtn('square', 'Draw rectangle filter', toggleRectangle);
      const polyBtn = mkBtn('pentagon', 'Draw polygon filter (right-click to finish)', togglePolygon);
      const delBtn = mkBtn('trash-2', 'Delete drawn filter', clear);
      const sync = (current) => {
        for (const [btn, m] of [[rectBtn, 'rectangle'], [polyBtn, 'polygon']]) {
          btn.classList.toggle('is-active', current === m);
          btn.setAttribute('aria-pressed', String(current === m));
        }
      };
      listeners.add(sync);
      sync(mode);

      div.append(rectBtn, polyBtn, delBtn);
      L.DomEvent.disableClickPropagation(div);
      L.DomEvent.disableScrollPropagation(div);
      return div;
    },
  });
  if (toolbar) new Toolbar().addTo(map);

  // Right-click finishes the active polygon drawing
  map.on('contextmenu', () => {
    if (polyHandler) {
      try { polyHandler._finishShape(); } catch { /* ignore */ }
    }
  });

  // --- Output panel ---
  const panel = L.control({ position: 'bottomleft' });
  panel.onAdd = () => {
    const div = L.DomUtil.create('div', 'yasgui-geo-draw-panel');
    div.style.display = 'none';
    L.DomEvent.disableClickPropagation(div);
    // Scrolling the panel shouldn't zoom the map.
    L.DomEvent.disableScrollPropagation(div);
    return div;
  };
  panel.addTo(map);

  const targetKey = (t) => (t.kind === 'latlon' ? `latlon:${t.lat}:${t.lon}` : `geometry:${t.variable}`);
  const targetLabel = (t) => (t.kind === 'latlon'
    ? `?${t.lat}, ?${t.lon} (bounding box)`
    : `?${t.variable}`);

  const currentTargets = () => {
    const targets = getTargets?.() ?? [];
    return targets.length > 0 ? targets : [{ kind: 'geometry', variable: 'geom', crs }];
  };

  const pickTarget = (targets) => targets.find((t) => targetKey(t) === selectedKey)
    ?? targets.find((t) => t.visible !== false)
    ?? targets[0];

  const copyButton = (text, source) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = text;
    button.onclick = () => navigator.clipboard?.writeText(source.value);
    return button;
  };

  const readonlyArea = (value, rows) => {
    const area = document.createElement('textarea');
    area.readOnly = true;
    area.style.width = '100%';
    area.rows = rows;
    area.value = value;
    return area;
  };

  // Keep the panel inside a short map: it scrolls instead of running off the top.
  const fitPanel = () => {
    const div = panel.getContainer?.();
    if (div) div.style.maxHeight = `${Math.max(80, map.getSize().y - 20)}px`;
  };
  map.on('resize', fitPanel);

  const showSnippet = () => {
    if (!lastShape) return;
    const { latlngs, shape } = lastShape;
    const targets = currentTargets();
    const target = pickTarget(targets);
    const prefixes = getPrefixes?.() ?? {};
    const { filter, prefixLines } = buildSpatialFilter(latlngs, target, { shape, prefixes });

    const div = panel.getContainer();
    div.style.display = 'block';
    fitPanel();
    div.replaceChildren();
    const title = document.createElement('div');
    title.textContent = target.kind === 'latlon' ? 'Bounding box filter' : 'GeoSPARQL filter';
    title.className = 'yasgui-geo-draw-panel-title';
    div.append(title);

    if (targets.length > 1) {
      const label = document.createElement('label');
      label.className = 'yasgui-geo-draw-panel-target';
      label.textContent = 'Variable ';
      const select = document.createElement('select');
      for (const t of targets) {
        const option = document.createElement('option');
        option.value = targetKey(t);
        option.textContent = targetLabel(t);
        option.selected = t === target;
        select.append(option);
      }
      select.addEventListener('change', () => {
        selectedKey = select.value;
        showSnippet();
      });
      label.append(select);
      div.append(label);
    }

    const code = readonlyArea(filter, 4);
    code.setAttribute('aria-label', 'Filter to paste into the query');
    div.append(code, copyButton('Copy', code));

    if (prefixLines.length > 0) {
      const hint = document.createElement('div');
      hint.className = 'yasgui-geo-draw-panel-hint';
      hint.textContent = 'Add these prefixes at the top of the query:';
      const prefixArea = readonlyArea(prefixLines.join('\n'), prefixLines.length * 2);
      prefixArea.setAttribute('aria-label', 'Prefixes to add to the query');
      div.append(hint, prefixArea, copyButton('Copy prefixes', prefixArea));
    }

    const geometryTarget = target.kind === 'geometry' ? target : targets.find((t) => t.kind === 'geometry');
    onWKT?.(polygonToWKT(latlngs, geometryTarget?.crs ?? null));
  };

  map.on(L.Draw.Event.CREATED, (e) => {
    activeHandler = null;
    polyHandler = null;
    setMode(null);
    drawnItems.clearLayers();
    drawnItems.addLayer(e.layer);
    const latlngs = e.layerType === 'rectangle'
      ? rectangleToLatLngs(e.layer.getBounds())
      : e.layer.getLatLngs()[0];
    lastShape = { latlngs, shape: e.layerType === 'rectangle' ? 'rectangle' : 'polygon' };
    showSnippet();
  });

  // Showing or hiding a column's layer changes the default target.
  map.on('overlayadd overlayremove', () => {
    if (lastShape && selectedKey === null) showSnippet();
  });

  map.on(L.Draw.Event.DRAWSTOP, () => {
    activeHandler = null;
    polyHandler = null;
    setMode(null);
  });

  return {
    toggleRectangle,
    togglePolygon,
    clear,
    // Rebuild the snippet for the current results (new columns or CRS).
    refresh: () => showSnippet(),
    getMode: () => mode,
    onModeChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
};
