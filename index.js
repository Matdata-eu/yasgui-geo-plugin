import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster/dist/MarkerCluster.Default.css';
import './src/yasgui-compat.css';
import L from 'leaflet';
import { MarkerClusterGroup } from 'leaflet.markercluster';
import { HeatLayer } from 'leaflet.heat';
import proj4 from 'proj4';
import { wktToGeoJSON } from 'betterknown';
import { renderPopup, POPUP_OPTIONS } from './src/popup.js';
import { builtInBasemapFactories, builtInOverlayFactories, buildBasemaps } from './src/basemaps.js';
import { DescribeModal, findEntityIri, isDescribeClick, describeDirection, getQueryPrefixes } from './src/describe.js';
import { addLabelControl, attachHoverHighlight, bindFeatureLabel, DEFAULT_HIGHLIGHT_COLOR } from './src/labels.js';
import { injectLatLonPointColumn, findLatLonPairInBindings } from './src/latlon.js';
import { parseGML } from './src/gml.js';
import { parseGeoHash } from './src/geohash.js';
import { enableDrawing } from './src/draw.js';
import { addSimplifyControl, simplifyFeatureCollection } from './src/simplify.js';
import { addExportControl, toGeoJSON } from './src/export.js';
import { bindHashState } from './src/permalink.js';
import { addCoordinateDisplay, addMeasureControl } from './src/controls.js';
import { addStyleControl, getStyleStorageKey, loadStyleState, saveStyleState, resolveFeatureStyle } from './src/style.js';
import { addTimeSliderControl, collectTimeValues, filterFeatureCollectionByTime } from './src/time.js';
import { DESCRIBE_SOURCE, getHostToolbar, hasHostDescribe, hasHostToolbar, toHostDirection, toPluginDirection } from './src/host.js';
import { buildToolbar } from './src/toolbar.js';
import { icon, setIcon } from './src/icons.js';
import { featuresAt, openPicker } from './src/overlap.js';
import { isGeographicCrs } from './src/crs.js';
import { setNotice, unreadableText } from './src/notice.js';
import { featureName, setupMapA11y, syncFeatureFocus, tagFeature } from './src/a11y.js';

// Known SRID proj4 definitions. Add more as needed.
const SRID_PROJ = {
  // Proj4 defaults to longitude first axis order!!
  '4326': '+proj=longlat +datum=WGS84 +ellps=WGS84 +no_defs',
  // Web Mercator
  '3857': '+proj=merc +a=6378137 +b=6378137 +lat_ts=0.0 +lon_0=0 +x_0=0 +y_0=0 +k=1.0 +units=m +no_defs',
  // Belgium Lambert 1972
  '31370': '+proj=lcc +lat_1=51.166667 +lat_2=49.833333 +lat_0=90 +lon_0=4.367486666666667 +x_0=150000.013 +y_0=5400088.438 +ellps=intl +units=m +no_defs',
  // ETRS89 geographic
  '4258': '+proj=longlat +ellps=GRS80 +no_defs',
  // ETRS89 / LAEA Europe
  '3035': '+proj=laea +lat_0=52 +lon_0=10 +x_0=4321000 +y_0=3210000 +ellps=GRS80 +units=m +no_defs',
  // ETRS89 / UTM zone 31N
  '25831': '+proj=utm +zone=31 +ellps=GRS80 +units=m +no_defs',
  // ETRS89 / UTM zone 32N
  '25832': '+proj=utm +zone=32 +ellps=GRS80 +units=m +no_defs',
  // ETRS89 / UTM zone 33N
  '25833': '+proj=utm +zone=33 +ellps=GRS80 +units=m +no_defs',
  // RGF93 / Lambert-93 (France)
  '2154': '+proj=lcc +lat_1=49 +lat_2=44 +lat_0=46.5 +lon_0=3 +x_0=700000 +y_0=6600000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',
  // OSGB36 / British National Grid
  '27700': '+proj=tmerc +lat_0=49 +lon_0=-2 +k=0.9996012717 +x_0=400000 +y_0=-100000 +ellps=airy +towgs84=446.448,-125.157,542.06,0.15,0.247,0.842,-20.489 +units=m +no_defs',
  // Amersfoort / RD New (Netherlands)
  '28992': '+proj=sterea +lat_0=52.15616055555555 +lon_0=5.38763888888889 +k=0.9999079 +x_0=155000 +y_0=463000 +ellps=bessel +towgs84=565.417,50.3319,465.552,-0.398957,0.343988,-1.8774,4.0725 +units=m +no_defs',
  // SWEREF99 TM (Sweden)
  '3006': '+proj=utm +zone=33 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',
  // CH1903+ / LV95 (Switzerland)
  '2056': '+proj=somerc +lat_0=46.95240555555556 +lon_0=7.439583333333333 +k_0=1 +x_0=2600000 +y_0=1200000 +ellps=bessel +towgs84=674.374,15.056,405.346,0,0,0,0 +units=m +no_defs',
  // NAD83 geographic
  '4269': '+proj=longlat +ellps=GRS80 +datum=NAD83 +no_defs',
  // NAD83 / Canada Atlas Lambert
  '3978': '+proj=lcc +lat_1=49 +lat_2=77 +lat_0=49 +lon_0=-95 +x_0=0 +y_0=0 +ellps=GRS80 +datum=NAD83 +units=m +no_defs',
};

// Register known SRID projections with proj4
for (const [srid, definition] of Object.entries(SRID_PROJ)) {
  proj4.defs(`EPSG:${srid}`, definition);
}


/**
 * Ensure an EPSG SRID is registered with proj4.
 * Uses an in-flight promise cache to avoid duplicate network requests
 * and a failure cache to avoid repeated failed attempts.
 *
 * @param {string|number} srid - EPSG numeric code or string like '4326'
 * @returns {Promise<void>} resolves once registration is ensured (or fetch fails)
 */
const sridFetchPromises = new Map();
const sridFailedCache = new Set();

const ensureSridRegistered = async (srid) => {
  const code = `EPSG:${String(srid)}`;

  // Already registered
  if (proj4.defs(code)) return;

  // If previous attempt failed, skip retrying (avoid repeated 404 calls).
  if (sridFailedCache.has(code)) {
    console.debug(`Skipping previously failed SRID fetch for ${code}`);
    return;
  }

  // If there's already a fetch in progress for this SRID, reuse it
  if (sridFetchPromises.has(code)) {
    return sridFetchPromises.get(code);
  }

  const fetchPromise = (async () => {
    try {
      console.debug(`Fetching proj4 definition for ${code}`);
      const response = await fetch(`https://epsg.io/${srid}.proj4`);
      if (response.ok) {
        const proj4Def = await response.text();
        if (proj4Def && !proj4.defs(code)) {
          proj4.defs(code, proj4Def);
          console.debug(`Registered SRID ${srid} with proj4: ${proj4Def}`);
        }
      } else {
        console.warn(`Failed to fetch proj4 definition for SRID ${srid}, status: ${response.status}`);
        // Mark as failed to avoid repeated attempts in current runtime
        sridFailedCache.add(code);
      }
    } catch (error) {
      console.error(`Error fetching proj4 definition for SRID ${srid}:`, error);
      // In case of transient network errors don't mark as permanently failed,
      // so future attempts may still retry (optional: could add rate limiting)
    } finally {
      // Clean up in-flight cache
      sridFetchPromises.delete(code);
    }
  })();

  sridFetchPromises.set(code, fetchPromise);
  return fetchPromise;
};


/**
 * Recursively reprojects all coordinates in a GeoJSON geometry
 * from a source CRS to WGS84 (EPSG:4326).
 * Handles GeometryCollection by recursing into sub-geometries.
 *
 * @param {Object} geometry - GeoJSON geometry object
 * @param {string} fromCRS - Source CRS string (e.g. 'EPSG:25832')
 * @returns {Object} New geometry with reprojected coordinates
 */
const reprojectGeometry = (geometry, fromCRS) => {
  if (!geometry) return geometry;
  if (geometry.type === 'GeometryCollection') {
    return {
      ...geometry,
      geometries: geometry.geometries.map(g => reprojectGeometry(g, fromCRS)),
    };
  }
  const transformCoords = (coords) => {
    if (!Array.isArray(coords)) return coords;
    if (typeof coords[0] === 'number') {
      const [lng, lat] = proj4(fromCRS, 'EPSG:4326', [coords[0], coords[1]]);
      return coords.length > 2 ? [lng, lat, coords[2]] : [lng, lat];
    }
    return coords.map(transformCoords);
  };
  return { ...geometry, coordinates: transformCoords(geometry.coordinates) };
};

/**
 * Recursively swaps lat/lon axis order in a GeoJSON geometry.
 * Used for OGC WKT with the EPSG:4326 URI, which stores coordinates as (lat, lon).
 * Handles GeometryCollection by recursing into sub-geometries.
 *
 * @param {Object} geometry - GeoJSON geometry object
 * @returns {Object} New geometry with swapped axes
 */
const swapLatLon = (geometry) => {
  if (!geometry) return geometry;
  if (geometry.type === 'GeometryCollection') {
    return {
      ...geometry,
      geometries: geometry.geometries.map(swapLatLon),
    };
  }
  const swapCoords = (coords) => {
    if (!Array.isArray(coords)) return coords;
    if (typeof coords[0] === 'number') {
      return coords.length > 2 ? [coords[1], coords[0], coords[2]] : [coords[1], coords[0]];
    }
    return coords.map(swapCoords);
  };
  return { ...geometry, coordinates: swapCoords(geometry.coordinates) };
};

/**
 * Normalize a parsed GeoJSON geometry, collapsing empty geometries to null so
 * they are skipped cleanly during rendering. betterknown returns `null` for
 * `... EMPTY` WKT when parsed plainly, but returns degenerate geometries with
 * empty `coordinates` (e.g. `{type:'Point', coordinates:[]}`) when the `proj`
 * option is passed — those crash Leaflet with "Invalid LatLng object".
 * Recurses into GeometryCollection, dropping empty sub-geometries.
 *
 * @param {Object|null} geometry - GeoJSON geometry object
 * @returns {Object|null} the geometry, or null when it carries no coordinates
 */
const normalizeGeometry = (geometry) => {
  if (!geometry) return null;
  if (geometry.type === 'GeometryCollection') {
    const geometries = (geometry.geometries || [])
      .map(normalizeGeometry)
      .filter((g) => g !== null);
    return geometries.length ? { ...geometry, geometries } : null;
  }
  const coords = geometry.coordinates;
  if (!Array.isArray(coords) || coords.length === 0) return null;
  return geometry;
};

/**
 * Reproject a geometry from a WKT literal with an EPSG URI or URN to WGS84.
 * Such literals follow the axis order of the EPSG definition: geographic
 * systems (ETRS89 4258, NAD83 4269, ...) put latitude first, so their
 * coordinates are swapped before proj4, which expects (lon lat).
 * @param {Object} geometry - GeoJSON geometry as parsed from the WKT
 * @param {string} code - e.g. 'EPSG:4258'
 * @returns {Object}
 */
const reprojectAuthority = (geometry, code) => reprojectGeometry(
  isGeographicCrs(code) ? swapLatLon(geometry) : geometry,
  code,
);

const parseWKTRaw = async (wkt) => {
  const trimmed = wkt.trimStart();

  // CRS84 — longitude/latitude, WGS84. Treat as plain WKT.
  const crs84Match = trimmed.match(/^<(?:http:\/\/www\.opengis\.net\/def\/crs\/OGC\/[^>]*\/CRS84|urn:ogc:def:crs:OGC:[^:]*:CRS84)>\s*([\s\S]*)$/i);
  if (crs84Match) {
    return wktToGeoJSON(crs84Match[1].trim());
  }

  // urn:ogc:def:crs:EPSG::<code> — OGC URN form. Same semantics as
  // <http://www.opengis.net/def/crs/EPSG/0/...>: axis order follows the
  // authority definition (lat,lon for 4326).
  const urnMatch = trimmed.match(/^<urn:ogc:def:crs:EPSG:[^:]*:(\d+)>\s*([\s\S]*)$/i);
  if (urnMatch) {
    const epsgCode = urnMatch[1];
    const rawWkt = urnMatch[2].trim();
    if (epsgCode === '4326') return swapLatLon(wktToGeoJSON(rawWkt));
    await ensureSridRegistered(epsgCode);
    return reprojectAuthority(wktToGeoJSON(rawWkt), `EPSG:${epsgCode}`);
  }

  // OGC URI with EPSG:4326 — coordinates are in (lat, lon) order per the OGC standard.
  // Parse the raw WKT without betterknown's SRID handling, then swap axes ourselves.
  // This also correctly handles GeometryCollection sub-geometries, unlike betterknown's
  // built-in proj integration which loses the inherited SRID for nested geometries.
  if (trimmed.startsWith('<http://www.opengis.net/def/crs/EPSG/0/4326>')) {
    const match = trimmed.match(/^<http:\/\/www\.opengis\.net\/def\/crs\/EPSG\/0\/4326>\s*([\s\S]*)$/);
    if (match) {
      return swapLatLon(wktToGeoJSON(match[1].trim()));
    }
  }
  // OGC URI with other EPSG codes — parse raw WKT and reproject manually.
  // betterknown's proj4 integration is bypassed because it loses the inherited SRID
  // when recursing into GeometryCollection sub-geometries (sets srid: null on inner geoms).
  if (trimmed.startsWith('<http://www.opengis.net/def/crs/EPSG/0/')) {
    const match = trimmed.match(/^<http:\/\/www\.opengis\.net\/def\/crs\/EPSG\/0\/(\d+)>\s*([\s\S]*)$/);
    if (match) {
      const epsgCode = match[1];
      await ensureSridRegistered(epsgCode);
      return reprojectAuthority(wktToGeoJSON(match[2].trim()), `EPSG:${epsgCode}`);
    }
  }
  // SRID=xxxx; prefix — same issue with betterknown, reproject manually.
  if (trimmed.startsWith('SRID=') || trimmed.startsWith('srid=')) {
    const match = trimmed.match(/^SRID=(\d+);([\s\S]*)$/i);
    if (match) {
      const epsgCode = match[1];
      const rawWkt = match[2].trim();
      if (epsgCode === '4326') {
        return wktToGeoJSON(rawWkt);
      }
      await ensureSridRegistered(epsgCode);
      return reprojectGeometry(wktToGeoJSON(rawWkt), `EPSG:${epsgCode}`);
    }
  }
  // Plain WKT with no CRS prefix — assumed WGS84 (lon/lat), pass through as-is.
  return wktToGeoJSON(wkt, { proj: proj4 });
}

/**
 * Parse a WKT literal (optionally CRS-prefixed) into a WGS84 GeoJSON geometry,
 * with empty geometries normalized to null.
 * @param {string} wkt
 * @returns {Promise<Object|null>}
 */
const parseWKT = async (wkt) => normalizeGeometry(await parseWKTRaw(wkt));

/**
 * Detect the CRS URI used in a geometry column by scanning binding values for a
 * leading <uri> prefix. Returns the first CRS URI found, or null for plain WKT.
 * @param {Array} bindings
 * @param {string} colName
 * @returns {string|null}
 */
const detectWktCRS = (bindings, colName) => {
  for (const row of bindings) {
    const val = row[colName]?.value;
    if (val) {
      const m = val.trimStart().match(/^<([^>]+)>/);
      if (m) return m[1];
    }
  }
  return null;
};

/**
 * Map of supported RDF datatype URIs to converter functions.
 * Converter functions accept a string (literal value) and may return synchronously or return a Promise.
 * Synchronous converter example: JSON.parse (for geoJSONLiteral).
 *
 * @type {Object.<string, function(string): (Object|Promise<Object>)>}
 */
const conversions = {
  'http://www.opengis.net/ont/geosparql#wktLiteral': parseWKT,
  'http://www.openlinksw.com/schemas/virtrdf#Geometry': parseWKT,
  'http://www.w3.org/2003/01/geo/wgs84_pos#geometry': parseWKT,
  'http://www.opengis.net/ont/geosparql#geoJSONLiteral': JSON.parse,
  'http://www.opengis.net/ont/geosparql#gmlLiteral': parseGML,
  'http://www.opengis.net/ont/geosparql#geoHashLiteral': parseGeoHash,
};

/**
 * Creates a GeoJSON object from SPARQL query bindings.
 *
 * @param {Array} bindings - An array of binding objects from a SPARQL query result.
 * @param {string} wktColumn - The key in the binding objects that contains the WKT (Well-Known Text) geometry.
 * @returns {Object} A GeoJSON object representing the features.
 */
const createGeojson = async (bindings, column, stats = null) => {
  let firstError = null;
  let firstRow = Infinity;
  const unreadable = (item, row, error) => {
    if (stats) {
      stats.unreadable += 1;
      // Parsing runs concurrently: keep the example of the first row.
      if (row < firstRow) {
        firstRow = row;
        stats.example = String(item[column].value);
      }
    }
    if (error && !firstError) firstError = error;
  };
  const features = (await Promise.all(
    bindings.map(async (item, row) => {
      if (!item[column]) return null; // Skip rows where this binding is absent (OPTIONAL)
      if (stats) stats.total += 1;
      const converter = conversions[item[column].datatype];
      if (!converter) {
        // No geometry datatype (a plain string, an IRI, ...): nothing to draw.
        unreadable(item, row);
        return {
          type: 'Feature',
          properties: item,
          geometry: null,
        };
      }
      try {
        const geometry = await converter(item[column].value);
        return {
          type: 'Feature',
          properties: item,
          geometry,
        };
      } catch (error) {
        unreadable(item, row, error);
        return null; // Skip this feature
      }
    }),
  )).filter(feature => feature !== null);
  if (firstError) {
    // One warning per column, not one per row.
    console.warn(`yasgui-geo-plugin: could not read some geometries of ?${column}, first error:`, firstError);
  }
  return { type: 'FeatureCollection', features };
};

/**
 * Recursively extract all [lon, lat] coordinate pairs from a GeoJSON geometry.
 * @param {Object} geometry
 * @returns {number[][]}
 */
const extractAllCoords = (geometry) => {
  if (!geometry) return [];
  if (geometry.type === 'GeometryCollection') {
    return geometry.geometries.flatMap(extractAllCoords);
  }
  const result = [];
  const collect = (c) => {
    if (!Array.isArray(c)) return;
    if (typeof c[0] === 'number') result.push(c);
    else c.forEach(collect);
  };
  if (geometry.coordinates) collect(geometry.coordinates);
  return result;
};

/**
 * Compute a fit-bounds bounding box from per-feature Leaflet bounds, using
 * a 3 × IQR fence on feature centers to exclude geographic
 * outliers caused by mismatched CRS axis order or bad data.
 * Falls back to the full union when all features are consistent or there
 * are too few features to apply the heuristic.
 * @param {L.LatLngBounds[]} featureBounds
 * @returns {L.LatLngBounds|null}
 */
const computeRobustFitBounds = (featureBounds) => {
  const valid = featureBounds.filter(b => b.isValid());
  if (valid.length === 0) return null;
  if (valid.length <= 2) {
    return valid.reduce((acc, b) => acc.extend(b), L.latLngBounds([]));
  }
  const centers = valid.map(b => b.getCenter());
  const sortedLats = centers.map(c => c.lat).sort((a, b) => a - b);
  const sortedLons = centers.map(c => c.lng).sort((a, b) => a - b);
  const n = sortedLats.length;
  const q1Lat = sortedLats[Math.floor(n * 0.25)];
  const q3Lat = sortedLats[Math.floor(n * 0.75)];
  const q1Lon = sortedLons[Math.floor(n * 0.25)];
  const q3Lon = sortedLons[Math.floor(n * 0.75)];
  // 3× IQR is conservative enough to include legitimate geographic extremes
  // (e.g. northern Scandinavia in a European dataset) while still excluding
  // CRS-swap outliers that land thousands of kilometres away.
  // MIN_FENCE guards against floating-point near-zero IQR collapsing the
  // window so tightly that reprojected duplicates are incorrectly excluded.
  const MULT = 3;
  const MIN_FENCE = 0.001; // degrees (~100 m)
  const minLat = q1Lat - Math.max(MULT * (q3Lat - q1Lat), MIN_FENCE);
  const maxLat = q3Lat + Math.max(MULT * (q3Lat - q1Lat), MIN_FENCE);
  const minLon = q1Lon - Math.max(MULT * (q3Lon - q1Lon), MIN_FENCE);
  const maxLon = q3Lon + Math.max(MULT * (q3Lon - q1Lon), MIN_FENCE);
  const robust = L.latLngBounds([]);
  for (let i = 0; i < valid.length; i++) {
    const { lat, lng } = centers[i];
    if (lat >= minLat && lat <= maxLat && lng >= minLon && lng <= maxLon) {
      robust.extend(valid[i]);
    }
  }
  // Fall back to full union if the fence excluded everything
  return robust.isValid() ? robust : valid.reduce((acc, b) => acc.extend(b), L.latLngBounds([]));
};

/**
 * Default plugin options. Override per-instance via Yasgui config:
 *   yasr: { plugins: { geo: { ...overrides } } }
 */
/**
 * Point display modes cycled by the map's display-mode button (fallback UI
 * when the host has no plugin toolbar). Each entry shows its own icon and
 * names the next mode in its title.
 */
const DISPLAY_MODES = [
  { mode: 'heatmap', icon: 'flame', label: 'Heatmap', title: 'Switch to cluster view' },
  { mode: 'cluster', icon: 'group', label: 'Clustered points', title: 'Disable grouping (show all)' },
  { mode: 'all', icon: 'map-pin', label: 'All points', title: 'Switch to heatmap view' },
];

/** Name of the point column built from numeric lat/lon columns. */
const LATLON_POINT_COLUMN = 'geo_point';

const DEFAULT_OPTIONS = {
  latLonAutoDetect: true,
  defaultColor: '#3388ff',
  defaultBasemap: 'openStreetMap',
  initialView: { center: [50.6411, 4.6680], zoom: 5 },
  maxZoom: 14,
  minHeight: 500,
  basemaps: null, // null = use built-in `basemaps`
  tileOverlays: null, // null = use built-in tile overlays, {} = none
  clustering: true,
  clusterMinPoints: 50,
  maxClusterRadius: 50,
  clusterIconSize: 20,
  heatmap: false,
  heatmapControl: true,
  heatmapRadius: 50,
  heatmapBlur: 5,
  drawing: true,
  simplifyTolerance: 0,
  simplifyControl: true,
  simplifyMaxTolerance: 0.05,
  simplifyStep: 0.0001,
  exportControl: true,
  permalink: true,
  showCoordinates: true,
  measure: true,
  styleControl: true,
  styleStorageKey: null,
  timeSlider: true,
  timeBindingNames: null,
  timeMode: 'cumulative', // 'cumulative' | 'instant'
  darkMode: 'auto', // 'auto' | true | false
  highlightOnHover: true,
  highlightColor: DEFAULT_HIGHLIGHT_COLOR,
  labels: false,
  labelControl: true,
  pickOverlapping: true,
};

/**
 * The names under which a plugin class is registered with Yasr. MatGUI
 * registers this plugin as `Geo`; other pages pick their own name.
 * @param {Object} yasr
 * @param {Function} PluginClass
 * @returns {string[]}
 */
const registeredNames = (yasr, PluginClass) => {
  const registry = yasr?.constructor?.plugins;
  if (!registry || typeof registry !== 'object') return [];
  return Object.keys(registry).filter((name) => registry[name] === PluginClass);
};

/**
 * Options the embedding page set for this plugin. Yasr passes the config of
 * a plugin under the name it was registered with (`Geo` in MatGUI). The
 * lower-case `geo` slot that older versions read is still honoured, and the
 * registered name wins over it. In each slot the plugin's stored
 * `dynamicConfig` comes first, as before.
 * @param {Object} yasr
 * @param {Function} PluginClass
 * @returns {Object}
 */
const readPluginConfig = (yasr, PluginClass) => {
  const plugins = yasr?.config?.plugins || {};
  const registered = registeredNames(yasr, PluginClass);
  const names = ['geo', ...(registered.length ? registered : ['Geo'])];
  const merged = {};
  for (const name of new Set(names)) {
    const slot = plugins[name];
    if (!slot || typeof slot !== 'object') continue;
    const { enabled, dynamicConfig, ...config } = slot;
    Object.assign(merged, dynamicConfig || {}, config);
  }
  return merged;
};

/**
 * GeoPlugin: YASR plugin that displays geographic results in a Leaflet map.
 *
 * @class
 */
class GeoPlugin {
  /**
   * Create a new GeoPlugin instance.
   *
   * @param {Object} yasr - The YASR instance the plugin is attached to. Expected to expose results.json.results.bindings and resultsEl.
   */
  constructor(yasr) {
    this.yasr = yasr;
    this.priority = 30;
    this.label = 'Geo';
    this.helpReference = 'https://matgui-doc.matdata.eu/docs/user-guide#geo-plugin';
    this.geometryColumns = [];
    this._userOptions = readPluginConfig(yasr, GeoPlugin);
    this.options = { ...DEFAULT_OPTIONS, ...this._userOptions };
    this.styleStorageKey = getStyleStorageKey(yasr, this.options);
    this.styleState = loadStyleState(this.styleStorageKey);
    this.timeSelection = null;
    // 'heatmap' | 'cluster' | 'all'
    this._displayMode = this.options.heatmap ? 'heatmap' : 'cluster';
    this._showLabels = !!this.options.labels;
    this.updateColumns();
  }

  /**
   * Update detected geometry columns based on current YASR results.
   * Scans all rows (not just the first) so optional geometry bindings are
   * still detected when the first row happens to lack them.
   * @returns {void}
   */
  updateColumns() {
    const bindings = this.yasr?.results?.json?.results?.bindings ?? [];
    // Synthesize a WKT POINT column from numeric lat/lon pairs (best-effort).
    // The point column built from lat/lon has no variable in the query: the
    // spatial filter then compares the lat/lon variables instead.
    this._latLonPair = null;
    if (this.options?.latLonAutoDetect !== false) {
      injectLatLonPointColumn(bindings, LATLON_POINT_COLUMN);
      const vars = this.yasr?.results?.json?.head?.vars;
      const pair = findLatLonPairInBindings(bindings);
      if (pair && !(Array.isArray(vars) && vars.includes(LATLON_POINT_COLUMN))) this._latLonPair = pair;
    }
    const seen = new Map();
    for (const row of bindings) {
      for (const colName of Object.keys(row)) {
        if (seen.has(colName)) continue;
        const datatype = row[colName]?.datatype;
        if (datatype && Object.keys(conversions).includes(datatype)) {
          seen.set(colName, { colName, datatype });
        }
      }
    }
    this.geometryColumns = Array.from(seen.values());
  }

  /**
   * What a drawn spatial filter can constrain: one entry per geometry column
   * in the results, in column order. The lat/lon point column maps to its
   * lat/lon variables. `visible` says whether the column's layer is on the map.
   * @returns {Array<object>}
   * @private
   */
  _spatialFilterTargets() {
    const bindings = this.yasr?.results?.json?.results?.bindings ?? [];
    return this.geometryColumns.map(({ colName }) => {
      const layer = this.columnLayers?.get(colName);
      const visible = layer && this.map ? this.map.hasLayer(layer) : true;
      if (colName === LATLON_POINT_COLUMN && this._latLonPair) {
        const { lat, lon, numeric } = this._latLonPair;
        return { kind: 'latlon', lat, lon, numeric, visible };
      }
      return { kind: 'geometry', variable: colName, crs: detectWktCRS(bindings, colName), visible };
    });
  }

  /**
   * Called by YASR to render the visualization.
   * @returns {Promise<void>}
   */
  async draw() {
    this.updateColumns();
    this._mapFitted = false;
    // updateMap() builds the map and its toolbar synchronously before its
    // first await, so the toolbar can be put into the host's slot right away
    // instead of after the geometries are parsed. yasr empties the slot
    // before every draw(), hence the mount on each draw.
    const updating = this.updateMap();
    this._mountToolbar();
    await updating;
  }

  /**
   * Put the plugin toolbar into the host's toolbar slot, when the host has one.
   * @private
   */
  _mountToolbar() {
    if (!this.toolbar) return;
    const bar = getHostToolbar(this.yasr);
    if (bar) this.toolbar.mount(bar);
  }

  /**
   * Build or update the Leaflet map with the current results.
   * @returns {Promise<void>}
   */
  async updateMap() {
    const opts = this.options;
    if (!this.container) {
      const basemaps = buildBasemaps(opts.basemaps || builtInBasemapFactories);
      this.container = document.createElement('div');
      this.container.className = 'yasgui-geo-map';
      this.container.style.height = '100%';
      this.container.style.width = '100%';
      // A host with the plugin toolbar (MatGUI) sizes the results pane, so
      // the map fills that pane, however small, instead of overflowing it.
      // Other hosts let the results grow with their content: there the map
      // keeps its minimum height.
      const hostSized = hasHostToolbar(this.yasr);
      const minHeight = hostSized ? this._configuredMinHeight() : opts.minHeight;
      if (minHeight) this.container.style.minHeight = `${minHeight}px`;
      // Attach to the DOM before L.map() so Leaflet reads the real container
      // dimensions at init time and loads the correct tile range immediately.
      this.yasr.resultsEl.appendChild(this.container);
      if (hostSized) this._fillResultsPane();
      const map = L.map(this.container, {
        center: opts.initialView.center,
        zoom: opts.initialView.zoom,
      });
      const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
      const isDark = opts.darkMode === true || (opts.darkMode === 'auto' && prefersDark);
      const initialBasemapName = opts.defaultBasemap;
      const initialBasemap = basemaps[initialBasemapName] || Object.values(basemaps)[0];
      initialBasemap.addTo(map);
      const tileOverlays = buildBasemaps(opts.tileOverlays || builtInOverlayFactories);
      // With a host toolbar the background map is picked in the toolbar, so
      // the layers control only lists the overlays (tile overlays and one
      // entry per geometry column). Without one it works as it always did.
      const useHostToolbar = hasHostToolbar(this.yasr);
      if (useHostToolbar) {
        // Keep background maps under the overlays the layers control numbers from 1.
        for (const layer of Object.values(basemaps)) layer.setZIndex?.(0);
      }
      this.layerControl = L.control.layers(useHostToolbar ? {} : basemaps, tileOverlays).addTo(map);
      this.map = map;
      this._a11y = setupMapA11y(map);
      // Marker clusters re-render on moveend too: sync after them.
      map.on('moveend', () => setTimeout(() => this._syncFeatureFocus(), 0));
      this.basemaps = basemaps;
      this.columnLayers = new Map();
      this._featureCollections = new Map();
      const getFeatureCollection = () => ({
        type: 'FeatureCollection',
        features: Array.from(this._featureCollections.values())
          .flatMap(fc => fc.features || []),
      });
      if (opts.drawing) {
        this.drawing = enableDrawing(map, {
          toolbar: !useHostToolbar,
          getTargets: () => this._spatialFilterTargets(),
          getPrefixes: () => getQueryPrefixes(this.yasr),
        });
      }
      if (opts.exportControl && !useHostToolbar) {
        addExportControl(map, getFeatureCollection);
      }
      if (opts.permalink) {
        this.hashState = bindHashState(map, {
          basemaps,
          currentBasemapName: opts.defaultBasemap,
          getVisibleLayers: () => Array.from(this.columnLayers.entries())
            .filter(([, layer]) => this.map.hasLayer(layer))
            .map(([name]) => name),
          setVisibleLayers: (visibleNames) => {
            const visible = new Set(visibleNames);
            for (const [name, layer] of this.columnLayers.entries()) {
              if (visible.has(name) && !this.map.hasLayer(layer)) layer.addTo(this.map);
              if (!visible.has(name) && this.map.hasLayer(layer)) this.map.removeLayer(layer);
            }
          },
        });
        // A restored permalink view is an explicit user intent (shared link);
        // suppress this draw's automatic fit-to-data so it isn't clobbered by
        // the deferred moveend the restore emits once the map is sized.
        if (this.hashState.restoredView) this._mapFitted = true;
      }
      if (opts.showCoordinates) addCoordinateDisplay(map);
      if (opts.measure) addMeasureControl(map);
      const onStyleChange = (nextStyle) => {
        this.styleState = saveStyleState(this.styleStorageKey, nextStyle);
        this.updateMap();
      };
      const onLabelsChange = (on) => {
        this._showLabels = on;
        this.updateMap();
      };
      const onSimplifyChange = (tolerance) => {
        this.options.simplifyTolerance = tolerance;
        this.updateMap();
      };
      const simplifyOptions = { max: opts.simplifyMaxTolerance, step: opts.simplifyStep };
      if (useHostToolbar) {
        this.toolbar = buildToolbar({
          basemaps: {
            names: Object.keys(basemaps),
            getCurrent: () => Object.keys(basemaps).find(name => map.hasLayer(basemaps[name])) ?? initialBasemapName,
            select: (name) => this._selectBasemap(name),
          },
          displayMode: opts.heatmapControl ? {
            get: () => this._displayMode,
            set: (mode) => { this._displayMode = mode; this.updateMap(); },
          } : null,
          labels: opts.labelControl ? { get: () => this._showLabels, set: onLabelsChange } : null,
          drawing: this.drawing ?? null,
          exportMenu: opts.exportControl ? { map, getFeatureCollection } : null,
          style: opts.styleControl ? { initial: this.styleState, onChange: onStyleChange } : null,
          simplify: opts.simplifyControl ? { initial: opts.simplifyTolerance, options: simplifyOptions, onChange: onSimplifyChange } : null,
        });
      }
      if (opts.styleControl && !useHostToolbar) {
        addStyleControl(map, this.styleState, onStyleChange);
      }
      if (opts.heatmapControl && !useHostToolbar) {
        const HeatToggle = L.Control.extend({
          options: { position: 'topleft' },
          onAdd: () => {
            const div = L.DomUtil.create('div', 'leaflet-bar yasgui-geo-heatmap-toggle');
            const btn = document.createElement('a');
            btn.href = '#';
            btn.setAttribute('role', 'button');
            const currentEntry = () => DISPLAY_MODES.find(d => d.mode === this._displayMode) || DISPLAY_MODES[1];
            const nextEntry = () => {
              const idx = DISPLAY_MODES.findIndex(d => d.mode === this._displayMode);
              return DISPLAY_MODES[(idx + 1) % DISPLAY_MODES.length];
            };
            const syncBtn = () => {
              setIcon(btn, currentEntry().icon);
              btn.title = nextEntry().title;
              btn.setAttribute('aria-label', `${currentEntry().label}. ${nextEntry().title}`);
            };
            syncBtn();
            btn.addEventListener('click', (e) => {
              e.preventDefault();
              e.stopPropagation();
              this._displayMode = nextEntry().mode;
              syncBtn();
              this.updateMap();
            });
            div.append(btn);
            L.DomEvent.disableClickPropagation(div);
            return div;
          },
        });
        new HeatToggle().addTo(map);
      }
      if (opts.labelControl && !useHostToolbar) {
        addLabelControl(map, this._showLabels, onLabelsChange);
      }
      if (opts.simplifyControl && !useHostToolbar) {
        addSimplifyControl(map, opts.simplifyTolerance, simplifyOptions, onSimplifyChange);
      }
    }
    this.yasr.resultsEl.appendChild(this.container);
    this._fitResultsPane?.();

    // Several updates can overlap: draw() and a setting change in the same
    // tick, or a change while a CRS definition is fetched. Only the latest
    // one draws; an older one stops after its await. Without this, both
    // added a layer and the first could never be removed again.
    const run = (this._updateRun = (this._updateRun ?? 0) + 1);

    const palette = ['#3388ff', '#e6550d', '#31a354', '#756bb1', '#d62728', '#17becf'];
    const allBounds = L.latLngBounds([]);
    const allFeatureBounds = []; // Per-feature bounds for robust fitBounds
    const prepared = [];
    const readStats = [];

    for (const [idx, geometryColumn] of this.geometryColumns.entries()) {
      const colName = geometryColumn.colName;
      const stats = { colName, total: 0, unreadable: 0, example: undefined };
      const geojson = await createGeojson(
        this.yasr.results.json.results.bindings,
        colName,
        stats,
      );
      if (run !== this._updateRun) return;
      readStats.push(stats);
      const simplified = opts.simplifyTolerance > 0
        ? simplifyFeatureCollection(geojson, opts.simplifyTolerance)
        : geojson;
      prepared.push({ idx, colName, featureCollection: simplified });
    }
    if (run !== this._updateRun) return;

    // Remove the previous overlays from the map and the layers control. From
    // here on nothing awaits, so no other update can add layers in between.
    for (const lg of this._overlayLayers ?? []) {
      this.layerControl.removeLayer(lg);
      this.map.removeLayer(lg);
    }
    this._overlayLayers = new Set();
    this.columnLayers.clear();
    this._featureCollections.clear();
    if (this.timeControl) {
      this.map.removeControl(this.timeControl);
      this.timeControl = null;
    }
    setNotice(this.container, unreadableText(readStats));

    const allTimeValues = collectTimeValues(
      prepared.flatMap(item => item.featureCollection.features || []),
      opts.timeBindingNames || undefined,
    );
    if (opts.timeSlider && allTimeValues.length > 0) {
      if (this.timeSelection == null || !allTimeValues.includes(this.timeSelection)) {
        this.timeSelection = allTimeValues[allTimeValues.length - 1];
      }
      this.timeControl = addTimeSliderControl(this.map, allTimeValues, this.timeSelection, (selectedTime) => {
        this.timeSelection = selectedTime;
        this.updateMap();
      });
    }

    for (const { idx, colName, featureCollection } of prepared) {
      const visibleCollection = opts.timeSlider && this.timeSelection != null
        ? filterFeatureCollectionByTime(featureCollection, this.timeSelection, {
          bindingNames: opts.timeBindingNames || undefined,
          mode: opts.timeMode,
        })
        : featureCollection;
      this._featureCollections.set(colName, visibleCollection);
      // Collect per-feature bounds for outlier-resistant fitBounds
      for (const feature of (visibleCollection.features || [])) {
        if (!feature.geometry) continue;
        const coords = extractAllCoords(feature.geometry);
        if (coords.length === 0) continue;
        const lats = coords.map(([, lat]) => lat);
        const lons = coords.map(([lon]) => lon);
        allFeatureBounds.push(L.latLngBounds(
          [Math.min(...lats), Math.min(...lons)],
          [Math.max(...lats), Math.max(...lons)],
        ));
      }
      const layerColor = palette[idx % palette.length];
      const DEFAULT_COLOR = opts.defaultColor === DEFAULT_OPTIONS.defaultColor
        ? layerColor
        : opts.defaultColor;

      const lg = L.featureGroup();
      const newLayers = L.geoJson(visibleCollection, {
        pointToLayer: (feature, latlng) => {
          const style = resolveFeatureStyle(feature, this.styleState, DEFAULT_COLOR);
          return L.circleMarker(latlng, {
            radius: style.radius,
            weight: style.weight,
            color: style.color,
            fillColor: style.fillColor,
            opacity: style.opacity,
            fillOpacity: style.fillOpacity,
          });
        },
        onEachFeature: (feature, layer) => {
          const p = feature.properties;
          if (p.wktLabel?.value) {
            const span = document.createElement('span');
            span.textContent = p.wktLabel.value;
            span.style.overflowWrap = 'anywhere';
            layer.bindPopup(span, POPUP_OPTIONS);
          } else {
            layer.bindPopup(renderPopup(p, {
              skip: ['wktLabel', 'wktTooltip', 'wktColor'],
              geometryDatatypes: Object.keys(conversions),
              onIriCtrlClick: (iri, direction) => this.describe(iri, direction),
            }), POPUP_OPTIONS);
          }
          // Ctrl/Cmd+click describes the feature's entity instead of opening
          // its popup; Shift asks for the triples where it is the object.
          layer.off('click', layer._openPopup, layer);
          layer.on('click', (e) => {
            const entity = findEntityIri(p);
            if (isDescribeClick(e.originalEvent) && entity) {
              L.DomEvent.stop(e);
              this.describe(entity, describeDirection(e.originalEvent));
              return;
            }
            // Several features under the click: let the user pick one.
            const hits = opts.pickOverlapping
              ? featuresAt(this.map, this.columnLayers, e.latlng, { clicked: layer })
              : [];
            if (hits.length > 1) {
              L.DomEvent.stop(e);
              openPicker(this.map, e.latlng, hits, {
                popupOptions: POPUP_OPTIONS,
                onDescribe: (iri, direction) => this.describe(iri, direction),
                highlightColor: opts.highlightOnHover ? opts.highlightColor : null,
              });
            } else if (typeof layer._openPopup === 'function') {
              layer._openPopup(e);
            } else {
              layer.openPopup(e.latlng);
            }
          });
          // Swatch color in the overlap picker (the hover highlight changes options.color).
          layer.pickerColor = resolveFeatureStyle(feature, this.styleState, DEFAULT_COLOR).color;
          bindFeatureLabel(layer, p, this._showLabels);
          tagFeature(layer, featureName(p, colName, feature.geometry?.type));
          if (opts.highlightOnHover) attachHoverHighlight(layer, opts.highlightColor);
        },
        style: (feature) => {
          const style = resolveFeatureStyle(feature, this.styleState, DEFAULT_COLOR);
          return {
            color: style.color,
            fillColor: style.fillColor,
            weight: style.weight,
            opacity: style.opacity,
            fillOpacity: style.fillOpacity,
          };
        },
      });

      const pointCount = (visibleCollection.features || []).filter(
        f => f.geometry?.type === 'Point' || f.geometry?.type === 'MultiPoint',
      ).length;

      if (this._displayMode === 'heatmap' && pointCount > 0) {
        const heatPoints = [];
        for (const f of visibleCollection.features) {
          if (f.geometry?.type === 'Point') {
            const [lon, lat] = f.geometry.coordinates;
            heatPoints.push([lat, lon, 1]);
          } else if (f.geometry?.type === 'MultiPoint') {
            for (const [lon, lat] of f.geometry.coordinates) heatPoints.push([lat, lon, 1]);
          }
        }
        const heat = new HeatLayer(heatPoints, {
          radius: opts.heatmapRadius,
          blur: opts.heatmapBlur,
        });
        lg.addLayer(heat);
        // Still add non-point features as vector overlays
        const vectorOnly = {
          ...visibleCollection,
          features: visibleCollection.features.filter(f =>
            f.geometry?.type !== 'Point' && f.geometry?.type !== 'MultiPoint'),
        };
        if (vectorOnly.features.length) lg.addLayer(L.geoJson(vectorOnly, newLayers.options));
      } else {
        const useCluster = this._displayMode !== 'all'
          && opts.clustering
          && pointCount >= opts.clusterMinPoints;
        if (useCluster) {
          const sz = opts.clusterIconSize || 24;
          const cluster = new MarkerClusterGroup({
            maxClusterRadius: opts.maxClusterRadius,
            iconCreateFunction(c) {
              const count = c.getChildCount();
              const s = count < 10 ? sz : (count < 100 ? Math.round(sz * 1.4) : Math.round(sz * 1.7));
              return L.divIcon({
                html: `<div style="width:${s}px;height:${s}px;line-height:${s}px;border-radius:50%;background:rgba(110,204,57,0.6);border:2px solid rgba(110,204,57,1);text-align:center;font:bold ${Math.round(s * 0.5)}px sans-serif;">${count}</div>`,
                className: 'yasgui-geo-cluster',
                iconSize: [s, s],
                iconAnchor: [s / 2, s / 2],
              });
            },
          });
          newLayers.eachLayer(layer => {
            if (typeof layer.getLatLng === 'function') {
              cluster.addLayer(layer);
            } else {
              lg.addLayer(layer);
            }
          });
          lg.addLayer(cluster);
        } else {
          lg.addLayer(newLayers);
        }
      }
      lg.addTo(this.map);
      this.layerControl.addOverlay(lg, `?${colName}`);
      this.columnLayers.set(colName, lg);
      this._overlayLayers.add(lg);
      const b = newLayers.getBounds();
      if (b.isValid()) allBounds.extend(b);
    }

    this.hashState?.applyLayerVisibility?.();
    this._syncFeatureFocus();
    // A shape drawn on an earlier result: rebuild its filter for these columns.
    this.drawing?.refresh();

    setTimeout(() => {
      this.map.invalidateSize();
      if (!this._mapFitted && allBounds.isValid()) {
        this._mapFitted = true;
        const fitB = computeRobustFitBounds(allFeatureBounds) || allBounds;
        // animate: false ensures zoomend/moveend fire synchronously so
        // MarkerClusterGroup re-renders immediately rather than waiting for
        // the CSS transition to complete (~250-500 ms), which caused clusters
        // to be invisible until the user manually toggled the display mode.
        this.map.fitBounds(fitB, { padding: [20, 20], maxZoom: opts.maxZoom, animate: false });
      }
    }, 100);
  }

  /**
   * Make the features in view tab stops (see src/a11y.js).
   * @private
   */
  _syncFeatureFocus() {
    if (!this.map) return;
    const stops = syncFeatureFocus(this.map, this._overlayLayers ?? []);
    this._a11y?.setSkipVisible(stops > 0);
  }

  /**
   * The minHeight option when the embedding page set it, else 0.
   * @returns {number}
   * @private
   */
  _configuredMinHeight() {
    const value = this._userOptions?.minHeight;
    return Number(value) > 0 ? Number(value) : 0;
  }

  /**
   * Keep the map as high as the host's results pane. A percentage height
   * doesn't resolve in every host layout, so the pane is measured, as the
   * graph plugin does, and Leaflet is told when the size changes.
   * @private
   */
  _fillResultsPane() {
    const pane = this.yasr.resultsEl;
    const fit = () => {
      if (!this.container?.isConnected || this.container.parentElement !== pane) return;
      const before = this.container.style.height;
      // Measure the pane without the map in it, or a pane that grew with the
      // map (full screen and back) would never shrink again.
      this.container.style.height = '0px';
      const style = getComputedStyle(pane);
      const height = pane.clientHeight
        - (parseFloat(style.paddingTop) || 0)
        - (parseFloat(style.paddingBottom) || 0);
      // A pane that collapses without content isn't sized by the host after
      // all: fall back to the minimum height.
      const px = height > 0 ? `${Math.floor(height)}px` : `${this.options.minHeight}px`;
      this.container.style.height = px;
      if (px !== before) this.map?.invalidateSize();
    };
    fit();
    if (typeof ResizeObserver === 'function') {
      this._resizeObserver?.disconnect();
      this._resizeObserver = new ResizeObserver(fit);
      this._resizeObserver.observe(pane);
    }
    this._fitResultsPane = fit;
  }

  /**
   * Switch the background map (host toolbar). Fires Leaflet's
   * `baselayerchange`, as the layers control does, so the permalink follows.
   * @param {string} name - a key of the basemaps
   * @private
   */
  _selectBasemap(name) {
    const next = this.basemaps?.[name];
    if (!next || !this.map) return;
    for (const [other, layer] of Object.entries(this.basemaps)) {
      if (other !== name && this.map.hasLayer(layer)) this.map.removeLayer(layer);
    }
    if (!this.map.hasLayer(next)) next.addTo(this.map);
    this.map.fire('baselayerchange', { layer: next, name });
  }

  /**
   * Show the triples where `iri` is the subject or the object, fetched with a
   * background query so the map keeps its results. Hosts with the yasr host
   * API show them in their shared describe panel (`yasr.describe`); other
   * hosts get the plugin's own modal.
   * @param {string} iri
   * @param {'subject'|'object'|'outgoing'|'incoming'} [direction] - default 'subject' (outgoing)
   * @returns {Promise<void>}
   */
  describe(iri, direction) {
    if (hasHostDescribe(this.yasr)) {
      try {
        return Promise.resolve(this.yasr.describe(iri, {
          direction: toHostDirection(direction),
          source: DESCRIBE_SOURCE,
        }));
      } catch (error) {
        console.warn('yasgui-geo-plugin: yasr.describe() failed, using the plugin modal', error);
      }
    }
    if (!this.describeModal) this.describeModal = new DescribeModal(this.yasr);
    return this.describeModal.describe(iri, toPluginDirection(direction));
  }

  /**
   * Return an element used as a icon for the plugin.
   * @returns {HTMLElement}
   */
  getIcon() {
    const el = document.createElement('div');
    el.className = 'yasgui-geo-plugin-icon';
    el.appendChild(icon('map'));
    el.setAttribute('role', 'img');
    el.setAttribute('aria-label', 'Geo map view');
    el.title = 'Geo map view';
    return el;
  }

  /**
   * Check whether current results contain supported geometry columns.
   * @returns {boolean}
   */
  canHandleResults() {
    this.updateColumns();
    return this.geometryColumns && this.geometryColumns.length > 0;
  }

  /**
   * Called by YASR to provide the default download action (GeoJSON).
   * @param {string} [filename]
   * @returns {{ contentType: string, getData: () => string, filename: string, title: string } | undefined}
   */
  download(filename) {
    const fc = {
      type: 'FeatureCollection',
      features: Array.from(this._featureCollections?.values() ?? [])
        .flatMap(fc => fc.features || []),
    };
    return {
      contentType: 'application/geo+json',
      getData: () => toGeoJSON(fc),
      filename: filename || 'results.geojson',
      title: 'Download as GeoJSON',
    };
  }
}

export default GeoPlugin;

/**
 * Fetch the proj4 definition of an EPSG code from epsg.io and register it,
 * for systems the plugin doesn't embed. Redraw the plugin afterwards.
 * @param {string|number} srid - e.g. '25832'
 * @returns {Promise<void>}
 */
export { ensureSridRegistered as ensureProjDef };
