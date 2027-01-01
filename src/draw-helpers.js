// Pure helper functions for GeoSPARQL draw output.
// Kept separate so they can be unit-tested without importing leaflet-draw.

import proj4 from 'proj4';
import { isGeographicCrs } from './crs.js';

// OGC URIs that mean WGS84 lon/lat (no conversion, no prefix needed)
export const CRS84_URIS = new Set([
  'http://www.opengis.net/def/crs/OGC/1.3/CRS84',
  'http://www.opengis.net/def/crs/OGC/0/CRS84',
  'urn:ogc:def:crs:OGC:1.3:CRS84',
]);

// EPSG URIs whose authority axis order is lat/lon
export const EPSG4326_URIS = new Set([
  'http://www.opengis.net/def/crs/EPSG/0/4326',
  'urn:ogc:def:crs:EPSG::4326',
  'urn:ogc:def:crs:EPSG:4326',
]);

// Extract numeric EPSG code from a CRS URI or URN
export const epsgFromUri = (uri) => {
  if (!uri) return null;
  const m = uri.match(/\/EPSG\/[^/]*\/(\d+)$/) || uri.match(/EPSG::?(\d+)$/);
  return m ? m[1] : null;
};

/**
 * Build a closed WKT POLYGON from an array of {lat, lng} points,
 * applying the correct axis order and coordinate conversion for the given CRS.
 *
 * @param {Array<{lat:number, lng:number}>} latlngs
 * @param {string|null} crsUri
 * @returns {string}
 */
export const polygonToWKT = (latlngs, crsUri) => {
  const ring = [...latlngs, latlngs[0]];

  if (!crsUri || CRS84_URIS.has(crsUri)) {
    // Plain WKT lon/lat (CRS84 or no declared CRS)
    const coords = ring.map(p => `${p.lng} ${p.lat}`).join(', ');
    return `POLYGON((${coords}))`;
  }

  if (EPSG4326_URIS.has(crsUri)) {
    // EPSG:4326 authority axis order is lat/lon — swap relative to Leaflet
    const coords = ring.map(p => `${p.lat} ${p.lng}`).join(', ');
    return `<${crsUri}>POLYGON((${coords}))`;
  }

  // Other EPSG: reproject WGS84 lon/lat → target CRS using proj4, in the
  // axis order of the EPSG definition
  const epsgCode = epsgFromUri(crsUri);
  if (epsgCode) {
    const code = `EPSG:${epsgCode}`;
    if (proj4.defs(code)) {
      try {
        const points = ring.map(({ lat, lng }) => proj4('EPSG:4326', code, [lng, lat]));
        // Geographic systems (ETRS89 4258, NAD83 4269, ...) put latitude first.
        const latFirst = isGeographicCrs(code);
        const coords = points.map(([x, y]) => (latFirst ? `${y} ${x}` : `${x} ${y}`)).join(', ');
        return `<${crsUri}>POLYGON((${coords}))`;
      } catch {
        // fall through to plain WKT
      }
    }
  }

  // Fallback: plain lon/lat WKT
  const coords = ring.map(p => `${p.lng} ${p.lat}`).join(', ');
  return `POLYGON((${coords}))`;
};

export const GEO_NS = 'http://www.opengis.net/ont/geosparql#';
export const GEOF_NS = 'http://www.opengis.net/def/function/geosparql/';
export const XSD_NS = 'http://www.w3.org/2001/XMLSchema#';

/**
 * The prefix name the query already uses for a namespace, or the default one
 * plus a PREFIX line to add when the query doesn't declare it.
 * @param {Record<string,string>} prefixes
 * @param {string} namespace
 * @param {string} preferred
 * @param {string[]} missing - receives PREFIX lines to add
 */
const prefixFor = (prefixes, namespace, preferred, missing) => {
  if (prefixes[preferred] === namespace) return preferred;
  const existing = Object.keys(prefixes).find((name) => prefixes[name] === namespace);
  if (existing !== undefined) return existing;
  // The preferred name is taken by another namespace: fall back to the full IRI.
  if (preferred in prefixes) return null;
  const line = `PREFIX ${preferred}: <${namespace}>`;
  if (!missing.includes(line)) missing.push(line);
  return preferred;
};

const qname = (prefix, namespace, local) => (prefix === null ? `<${namespace}${local}>` : `${prefix}:${local}`);

/**
 * Build the SPARQL filter for a drawn shape.
 *
 * Targets:
 * - `{ kind: 'geometry', variable, crs }`: a GeoSPARQL `sfWithin` filter on
 *   the geometry variable, with the shape as a WKT literal in that CRS.
 * - `{ kind: 'latlon', lat, lon, numeric }`: the query has no geometry
 *   variable (the map built points from numeric lat/lon columns), so the
 *   filter compares those variables with the shape's bounding box.
 *   `numeric: false` casts plain literals with `xsd:double`.
 *
 * @param {Array<{lat:number, lng:number}>} points - the shape's outer ring (WGS84)
 * @param {{kind:'geometry', variable:string, crs?:string|null}
 *   | {kind:'latlon', lat:string, lon:string, numeric?:boolean}} target
 * @param {{ shape?: 'rectangle'|'polygon', prefixes?: Record<string,string> }} [opts]
 * @returns {{ filter: string, prefixLines: string[] }}
 */
export const buildSpatialFilter = (points, target, { shape = 'polygon', prefixes = {} } = {}) => {
  const missing = [];
  // Six decimals is about 10 cm: enough for a hand-drawn shape, and readable.
  const round = (n) => Math.round(n * 1e6) / 1e6;
  const latlngs = points.map(({ lat, lng }) => ({ lat: round(lat), lng: round(lng) }));
  if (target.kind === 'latlon') {
    const lats = latlngs.map((p) => p.lat);
    const lngs = latlngs.map((p) => p.lng);
    const cast = (v) => {
      if (target.numeric !== false) return `?${v}`;
      const xsd = prefixFor(prefixes, XSD_NS, 'xsd', missing);
      return `${qname(xsd, XSD_NS, 'double')}(?${v})`;
    };
    const lat = cast(target.lat);
    const lon = cast(target.lon);
    const filter = `FILTER(${lat} >= ${Math.min(...lats)} && ${lat} <= ${Math.max(...lats)}`
      + ` && ${lon} >= ${Math.min(...lngs)} && ${lon} <= ${Math.max(...lngs)})`;
    const note = shape === 'polygon' ? '# Bounding box of the drawn polygon\n' : '';
    return { filter: note + filter, prefixLines: missing };
  }
  const variable = target.variable || 'geom';
  const wkt = polygonToWKT(latlngs, target.crs ?? null);
  const geof = prefixFor(prefixes, GEOF_NS, 'geof', missing);
  const geo = prefixFor(prefixes, GEO_NS, 'geo', missing);
  const filter = `FILTER(${qname(geof, GEOF_NS, 'sfWithin')}(?${variable}, "${wkt}"^^${qname(geo, GEO_NS, 'wktLiteral')}))`;
  return { filter, prefixLines: missing };
};
