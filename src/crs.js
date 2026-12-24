// Axis order of EPSG coordinate reference systems.

import proj4 from 'proj4';

/**
 * True when an EPSG CRS is geographic (proj4 `+proj=longlat`). The EPSG
 * definition of every geographic CRS (4326, 4258 ETRS89, 4269 NAD83, 4937, ...)
 * lists latitude first, so a WKT literal with such an EPSG URI or URN holds
 * (lat lon) pairs. Projected systems keep their (x y) order.
 *
 * The CRS must already be registered with proj4.
 * @param {string} code - e.g. 'EPSG:4258'
 * @returns {boolean}
 */
export const isGeographicCrs = (code) => {
  const def = proj4.defs(code);
  return !!def && def.projName === 'longlat';
};
