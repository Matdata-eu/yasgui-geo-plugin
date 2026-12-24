import { describe, it, expect, vi, beforeAll } from 'vitest';
import L from 'leaflet';
import proj4 from 'proj4';
import { polygonToWKT } from '../src/draw-helpers.js';
import { unreadableText } from '../src/notice.js';

// leaflet-draw and leaflet.markercluster read the global L.
globalThis.L = L;
let GeoPlugin;
beforeAll(async () => {
  ({ default: GeoPlugin } = await import('../index.js'));
});

const WKT = 'http://www.opengis.net/ont/geosparql#wktLiteral';
const wkt = (value) => ({ type: 'literal', datatype: WKT, value });
const resultsOf = (values) => ({
  head: { vars: ['wkt'] },
  results: { bindings: values.map((v) => ({ wkt: typeof v === 'string' ? wkt(v) : v })) },
});

const makeYasr = (values, { host = false, geo = {} } = {}) => {
  const resultsEl = document.createElement('div');
  document.body.appendChild(resultsEl);
  const yasr = {
    config: { plugins: { geo: { permalink: false, ...geo } } },
    results: { json: resultsOf(values) },
    resultsEl,
  };
  if (host) {
    const toolbar = document.createElement('div');
    document.body.insertBefore(toolbar, resultsEl);
    Object.assign(yasr, {
      hostApi: { version: 1, describe: true, toolbar: true },
      describe: vi.fn(async () => {}),
      getPluginToolbar: () => toolbar,
    });
  }
  return yasr;
};

/** Every feature path or marker drawn on the map. */
const drawnFeatures = (plugin) => {
  let count = 0;
  plugin.map.eachLayer((layer) => {
    if (layer instanceof L.CircleMarker || layer instanceof L.Polyline) count += 1;
  });
  return count;
};

const exported = (plugin) => JSON.parse(plugin.download().getData());

describe('overlapping map updates (#42)', () => {
  it('draws one layer when two updates start in the same tick', async () => {
    const plugin = new GeoPlugin(makeYasr(['POINT(4.4 50.8)', 'POINT(4.7 50.9)']));
    await Promise.all([plugin.draw(), plugin.updateMap()]);
    expect(plugin._overlayLayers.size).toBe(1);
    expect(drawnFeatures(plugin)).toBe(2);
    const overlays = plugin.layerControl._layers.filter((l) => l.overlay && l.name === '?wkt');
    expect(overlays).toHaveLength(1);
  });

  it('removes the features of an earlier result', async () => {
    const yasr = makeYasr(['POINT(4.4 50.8)', 'POINT(4.7 50.9)']);
    const plugin = new GeoPlugin(yasr);
    await Promise.all([plugin.draw(), plugin.updateMap(), plugin.updateMap()]);
    yasr.results = { json: resultsOf(['POINT(12.5 41.9)']) };
    await plugin.draw();
    expect(drawnFeatures(plugin)).toBe(1);
    expect(exported(plugin).features).toHaveLength(1);
  });
});

describe('unreadable geometries (#43)', () => {
  it('counts rows that cannot be read and shows a notice with an example', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const plugin = new GeoPlugin(makeYasr([
      'POINT(4.4 50.8)',
      'CIRCULARSTRING(0 0, 1 1, 2 0)',
      'not a geometry',
      { type: 'literal', value: 'POINT(4 50)' },
      'POINT EMPTY',
    ]));
    await plugin.draw();
    const notice = plugin.container.querySelector('.yasgui-geo-notice');
    expect(notice).not.toBeNull();
    expect(notice.getAttribute('role')).toBe('status');
    expect(notice.textContent).toContain('3 of 5 rows have a ?wkt value the map can\'t read');
    expect(notice.textContent).toContain('for example "CIRCULARSTRING(0 0, 1 1, 2 0)"');
    // One warning for the column, not one per row.
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('removes the notice when the next result is readable, and can be dismissed', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const yasr = makeYasr(['nonsense']);
    const plugin = new GeoPlugin(yasr);
    await plugin.draw();
    const notice = plugin.container.querySelector('.yasgui-geo-notice');
    notice.querySelector('button').click();
    expect(plugin.container.querySelector('.yasgui-geo-notice')).toBeNull();
    await plugin.updateMap();
    expect(plugin.container.querySelector('.yasgui-geo-notice')).not.toBeNull();
    yasr.results = { json: resultsOf(['POINT(4.4 50.8)']) };
    await plugin.draw();
    expect(plugin.container.querySelector('.yasgui-geo-notice')).toBeNull();
    warn.mockRestore();
  });

  it('shortens long example values', () => {
    const text = unreadableText([{ colName: 'g', total: 1, unreadable: 1, example: 'x'.repeat(200) }]);
    expect(text).toMatch(/^1 of 1 row have a \?g value/);
    expect(text).toContain(`"${'x'.repeat(80)}…"`);
    expect(unreadableText([{ colName: 'g', total: 4, unreadable: 0 }])).toBeNull();
  });
});

describe('axis order of geographic EPSG systems (#44)', () => {
  const brussels = ([lon, lat]) => {
    expect(lon).toBeCloseTo(4.3572, 3);
    expect(lat).toBeCloseTo(50.8456, 3);
  };

  it.each([
    '<http://www.opengis.net/def/crs/EPSG/0/4326> POINT(50.8456 4.3572)',
    '<http://www.opengis.net/def/crs/EPSG/0/4258> POINT(50.8456 4.3572)',
    '<urn:ogc:def:crs:EPSG::4258> POINT(50.8456 4.3572)',
    '<http://www.opengis.net/def/crs/EPSG/0/4269> POINT(50.8456 4.3572)',
    '<http://www.opengis.net/def/crs/OGC/1.3/CRS84> POINT(4.3572 50.8456)',
    'SRID=4258;POINT(4.3572 50.8456)',
  ])('reads %s as Brussels', async (value) => {
    const plugin = new GeoPlugin(makeYasr([value]));
    await plugin.draw();
    brussels(exported(plugin).features[0].geometry.coordinates);
  });

  it('keeps projected systems in x y order', async () => {
    const plugin = new GeoPlugin(makeYasr(['<http://www.opengis.net/def/crs/EPSG/0/31370> POINT(149000 170000)']));
    await plugin.draw();
    const [lon, lat] = exported(plugin).features[0].geometry.coordinates;
    expect(lon).toBeGreaterThan(4);
    expect(lon).toBeLessThan(5);
    expect(lat).toBeGreaterThan(50);
    expect(lat).toBeLessThan(51.5);
  });

  it('writes drawn shapes in latitude, longitude order for ETRS89', () => {
    proj4.defs('EPSG:4258', '+proj=longlat +ellps=GRS80 +no_defs');
    const shape = polygonToWKT([{ lat: 50, lng: 4 }, { lat: 50, lng: 5 }, { lat: 51, lng: 5 }],
      'http://www.opengis.net/def/crs/EPSG/0/4258');
    expect(shape).toMatch(/^<http:\/\/www\.opengis\.net\/def\/crs\/EPSG\/0\/4258>POLYGON\(\(50 4, 50 5, 51 5, 50 4\)\)$/);
  });
});

describe('map height (#46)', () => {
  it('keeps the minimum height without a host toolbar', async () => {
    const plugin = new GeoPlugin(makeYasr(['POINT(4.4 50.8)']));
    await plugin.draw();
    expect(plugin.container.style.minHeight).toBe('500px');
  });

  it('fills the results pane of a host with a toolbar', async () => {
    const yasr = makeYasr(['POINT(4.4 50.8)'], { host: true });
    Object.defineProperty(yasr.resultsEl, 'clientHeight', { configurable: true, get: () => 261 });
    const plugin = new GeoPlugin(yasr);
    await plugin.draw();
    expect(plugin.container.style.minHeight).toBe('');
    expect(plugin.container.style.height).toBe('261px');
  });

  it('keeps a minimum height the page set explicitly', async () => {
    const plugin = new GeoPlugin(makeYasr(['POINT(4.4 50.8)'], { host: true, geo: { minHeight: 300 } }));
    await plugin.draw();
    expect(plugin.container.style.minHeight).toBe('300px');
  });
});
