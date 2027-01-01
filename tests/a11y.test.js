import { describe, it, expect, vi, beforeAll } from 'vitest';
import L from 'leaflet';
import { featureName, MAX_FEATURE_TAB_STOPS } from '../src/a11y.js';
import { renderPopup } from '../src/popup.js';

globalThis.L = L;
let GeoPlugin;
beforeAll(async () => {
  ({ default: GeoPlugin } = await import('../index.js'));
});

const WKT = 'http://www.opengis.net/ont/geosparql#wktLiteral';
const row = (i, value) => ({
  s: { type: 'uri', value: `http://example.org/f${i}` },
  name: { type: 'literal', value: `Feature ${i}` },
  wkt: { type: 'literal', datatype: WKT, value },
});
const makeYasr = (rows, { plugins, constructor } = {}) => {
  const resultsEl = document.createElement('div');
  document.body.appendChild(resultsEl);
  const yasr = {
    config: { plugins: plugins || { geo: { permalink: false, clustering: false } } },
    results: { json: { head: { vars: ['s', 'name', 'wkt'] }, results: { bindings: rows } } },
    resultsEl,
  };
  if (constructor) Object.setPrototypeOf(yasr, constructor.prototype);
  return yasr;
};

// jsdom has no layout: give the map a size so bounds and views work.
const sized = async (plugin) => {
  await plugin.draw();
  Object.defineProperty(plugin.map.getContainer(), 'clientWidth', { configurable: true, value: 800 });
  Object.defineProperty(plugin.map.getContainer(), 'clientHeight', { configurable: true, value: 600 });
  plugin.map.invalidateSize();
  plugin.map.setView([50.5, 4.5], 7, { animate: false });
  plugin._syncFeatureFocus();
};

const featurePaths = (plugin) => [...plugin.container.querySelectorAll('path.leaflet-interactive')];

describe('map container (#47)', () => {
  it('is a named region with a key hint and a skip link', async () => {
    const plugin = new GeoPlugin(makeYasr([row(0, 'POINT(4.4 50.8)')]));
    await sized(plugin);
    const c = plugin.map.getContainer();
    expect(c.getAttribute('role')).toBe('region');
    expect(c.getAttribute('aria-label')).toBe('Map of the results');
    expect(document.getElementById(c.getAttribute('aria-describedby')).textContent).toMatch(/Escape closes/);
    const skip = c.querySelector('.yasgui-geo-skip');
    expect(skip.hidden).toBe(false);
    skip.click();
    expect(document.activeElement.className).toBe('yasgui-geo-skip-target');
  });
});

describe('features (#47)', () => {
  it('are named buttons, and only those in view are tab stops', async () => {
    const plugin = new GeoPlugin(makeYasr([
      row(0, 'LINESTRING(4 50, 5 51)'),
      row(1, 'POINT(4.4 50.8)'),
      row(2, 'LINESTRING(120 10, 121 11)'),
    ]));
    await sized(plugin);
    const paths = featurePaths(plugin);
    expect(paths).toHaveLength(3);
    const byName = Object.fromEntries(paths.map((p) => [p.getAttribute('aria-label'), p]));
    expect(Object.keys(byName).sort()).toEqual([
      'Feature 0, ?wkt, Line', 'Feature 1, ?wkt, Point', 'Feature 2, ?wkt, Line',
    ]);
    for (const p of paths) expect(p.getAttribute('role')).toBe('button');
    expect(byName['Feature 0, ?wkt, Line'].getAttribute('tabindex')).toBe('0');
    expect(byName['Feature 1, ?wkt, Point'].getAttribute('tabindex')).toBe('0');
    expect(byName['Feature 2, ?wkt, Line'].getAttribute('tabindex')).toBe('-1');
  });

  it(`are not tab stops when more than ${MAX_FEATURE_TAB_STOPS} are in view`, async () => {
    const rows = Array.from({ length: MAX_FEATURE_TAB_STOPS + 1 }, (_, i) => row(i, `POINT(${4 + i * 0.001} 50.5)`));
    const plugin = new GeoPlugin(makeYasr(rows));
    await sized(plugin);
    const paths = featurePaths(plugin);
    expect(paths.length).toBe(MAX_FEATURE_TAB_STOPS + 1);
    expect(paths.every((p) => p.getAttribute('tabindex') === '-1')).toBe(true);
    expect(plugin.map.getContainer().querySelector('.yasgui-geo-skip').hidden).toBe(true);
  });

  it('open their popup with Enter, which takes focus; Escape closes it and returns focus', async () => {
    const plugin = new GeoPlugin(makeYasr([row(0, 'POINT(4.4 50.8)')]));
    await sized(plugin);
    const [path] = featurePaths(plugin);
    path.focus();
    path.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    const popup = plugin.container.querySelector('.leaflet-popup');
    expect(popup).not.toBeNull();
    expect(popup.getAttribute('role')).toBe('dialog');
    expect(popup.getAttribute('aria-label')).toBe('Feature 0, ?wkt, Point');
    expect(popup.contains(document.activeElement)).toBe(true);
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.activeElement).toBe(path);
    // Leaflet fades the popup out before it removes it.
    await vi.waitFor(() => expect(plugin.container.querySelector('.leaflet-popup')).toBeNull());
  });

  it('describe with Ctrl+Enter', async () => {
    const plugin = new GeoPlugin(makeYasr([row(0, 'POINT(4.4 50.8)')]));
    await sized(plugin);
    const spy = vi.spyOn(plugin, 'describe').mockImplementation(() => Promise.resolve());
    const [path] = featurePaths(plugin);
    path.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));
    expect(spy).toHaveBeenCalledWith('http://example.org/f0', 'subject');
  });
});

describe('popup table (#47)', () => {
  it('is a named table, not a presentation table', () => {
    const el = renderPopup({ a: { type: 'literal', value: 'x' } });
    const table = el.querySelector('table');
    expect(table.getAttribute('role')).toBeNull();
    expect(table.getAttribute('aria-label')).toBe('Feature properties');
    expect(table.querySelector('th').scope).toBe('row');
  });
});

describe('featureName', () => {
  it('falls back to the IRI local name', () => {
    expect(featureName({ s: { type: 'uri', value: 'http://example.org/station/BXL' } }, 'g', 'Point'))
      .toBe('BXL, ?g, Point');
  });
});

describe('options under the registered name (#45)', () => {
  class FakeYasr {}
  FakeYasr.plugins = {};

  it('reads the slot of the name the plugin is registered with', () => {
    FakeYasr.plugins = { Geo: GeoPlugin };
    const plugin = new GeoPlugin(makeYasr([], {
      constructor: FakeYasr,
      plugins: { Geo: { enabled: true, defaultColor: '#ff5722', dynamicConfig: { maxZoom: 9 } } },
    }));
    expect(plugin.options.defaultColor).toBe('#ff5722');
    expect(plugin.options.maxZoom).toBe(9);
    expect(plugin.options.enabled).toBeUndefined();
  });

  it('works under any registered name and lets it win over the old geo slot', () => {
    FakeYasr.plugins = { Map: GeoPlugin };
    const plugin = new GeoPlugin(makeYasr([], {
      constructor: FakeYasr,
      plugins: { geo: { defaultColor: '#111111', maxZoom: 12 }, Map: { defaultColor: '#222222' } },
    }));
    expect(plugin.options.defaultColor).toBe('#222222');
    expect(plugin.options.maxZoom).toBe(12);
  });

  it('reads Geo when the registry is unknown', () => {
    const plugin = new GeoPlugin(makeYasr([], { plugins: { Geo: { defaultColor: '#333333' } } }));
    expect(plugin.options.defaultColor).toBe('#333333');
  });
});
