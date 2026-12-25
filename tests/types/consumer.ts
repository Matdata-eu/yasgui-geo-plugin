// Compiled by `npm run check:types` (strict, no skipLibCheck): the published
// declarations must type-check in a consumer project, with the types of
// Leaflet and GeoJSON they refer to.
import GeoPlugin, { ensureProjDef, type GeoPluginOptions } from '../../index.js';
import * as L from 'leaflet';

const options: GeoPluginOptions = {
  defaultColor: '#ff5722',
  basemaps: { Tiles: L.tileLayer('https://tiles.example.org/{z}/{x}/{y}.png') },
  minHeight: 300,
};
const plugin = new GeoPlugin({ resultsEl: document.createElement('div'), config: { plugins: { Geo: options } } });
void plugin.draw();
void ensureProjDef('25832');
