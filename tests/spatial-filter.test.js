import { describe, it, expect, beforeAll } from 'vitest';
import L from 'leaflet';

// leaflet-draw reads the global L.
globalThis.L = L;
let GeoPlugin;
beforeAll(async () => {
  ({ default: GeoPlugin } = await import('../index.js'));
});

const WKT = 'http://www.opengis.net/ont/geosparql#wktLiteral';
const DECIMAL = 'http://www.w3.org/2001/XMLSchema#decimal';

const makeYasr = (vars, rows, { prefixes } = {}) => {
  const resultsEl = document.createElement('div');
  document.body.appendChild(resultsEl);
  const yasr = {
    config: { plugins: { geo: { permalink: false } } },
    results: { json: { head: { vars }, results: { bindings: rows } } },
    resultsEl,
  };
  if (prefixes) yasr.getPrefixes = () => prefixes;
  return yasr;
};

const drawRectangle = (plugin) => {
  const layer = L.rectangle([[50, 4], [51, 5]]);
  plugin.map.fire(L.Draw.Event.CREATED, { layer, layerType: 'rectangle' });
};

const panel = (plugin) => plugin.container.querySelector('.yasgui-geo-draw-panel');
const snippet = (plugin) => panel(plugin).querySelector('textarea').value;

describe('spatial filter snippet (#14)', () => {
  it('uses the geometry variable of the query', async () => {
    const plugin = new GeoPlugin(makeYasr(['item', 'location'], [
      { location: { type: 'literal', datatype: WKT, value: 'POINT(4.4 50.8)' } },
    ], { prefixes: { geo: 'http://www.opengis.net/ont/geosparql#', geof: 'http://www.opengis.net/def/function/geosparql/' } }));
    await plugin.draw();
    drawRectangle(plugin);
    expect(snippet(plugin)).toMatch(/^FILTER\(geof:sfWithin\(\?location, "POLYGON\(\(4 50, /);
    // Prefixes are declared: no extra block.
    expect(panel(plugin).querySelectorAll('textarea')).toHaveLength(1);
  });

  it('offers the prefixes the query lacks', async () => {
    const plugin = new GeoPlugin(makeYasr(['wkt'], [
      { wkt: { type: 'literal', datatype: WKT, value: 'POINT(4.4 50.8)' } },
    ], { prefixes: {} }));
    await plugin.draw();
    drawRectangle(plugin);
    const areas = panel(plugin).querySelectorAll('textarea');
    expect(areas).toHaveLength(2);
    expect(areas[1].value).toContain('PREFIX geof: <http://www.opengis.net/def/function/geosparql/>');
  });

  it('lets the user pick between several geometry variables', async () => {
    const plugin = new GeoPlugin(makeYasr(['a', 'b'], [
      {
        a: { type: 'literal', datatype: WKT, value: 'POINT(4.4 50.8)' },
        b: { type: 'literal', datatype: WKT, value: '<http://www.opengis.net/def/crs/EPSG/0/4326> POINT(50.8 4.4)' },
      },
    ]));
    await plugin.draw();
    drawRectangle(plugin);
    const select = panel(plugin).querySelector('select');
    expect([...select.options].map((o) => o.textContent)).toEqual(['?a', '?b']);
    expect(snippet(plugin)).toContain('sfWithin(?a, "POLYGON');
    select.value = 'geometry:b';
    select.dispatchEvent(new Event('change'));
    // ?b is in EPSG:4326, so the shape is written lat/lon with the CRS IRI.
    expect(snippet(plugin)).toContain('sfWithin(?b, "<http://www.opengis.net/def/crs/EPSG/0/4326>POLYGON((50 4,');
  });

  it('filters the lat/lon variables when the points come from lat/lon columns', async () => {
    const plugin = new GeoPlugin(makeYasr(['station', 'lat', 'long'], [
      { lat: { type: 'literal', datatype: DECIMAL, value: '50.8' }, long: { type: 'literal', datatype: DECIMAL, value: '4.4' } },
    ]));
    await plugin.draw();
    drawRectangle(plugin);
    expect(snippet(plugin)).toBe('FILTER(?lat >= 50 && ?lat <= 51 && ?long >= 4 && ?long <= 5)');
    expect(panel(plugin).textContent).toContain('Bounding box filter');
  });

  it('rebuilds the snippet for the next result', async () => {
    const yasr = makeYasr(['wkt'], [{ wkt: { type: 'literal', datatype: WKT, value: 'POINT(4.4 50.8)' } }]);
    const plugin = new GeoPlugin(yasr);
    await plugin.draw();
    drawRectangle(plugin);
    expect(snippet(plugin)).toContain('?wkt');
    yasr.results = { json: { head: { vars: ['shape'] }, results: { bindings: [
      { shape: { type: 'literal', datatype: WKT, value: 'POINT(4.4 50.8)' } },
    ] } } };
    await plugin.draw();
    expect(snippet(plugin)).toContain('sfWithin(?shape,');
  });
});
