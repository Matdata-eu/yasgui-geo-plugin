# yasgui-geo-plugin

This is an independent fork of https://github.com/Thib-G/yasgui-geo-tg

A geographic extension for YASGUI. This plugin allows the visualisation of SPARQL results on a map.
It depends on [Leaflet](https://leafletjs.com/) and now uses [betterknown](https://github.com/placemark/betterknown) instead of [wellknown](https://github.com/mapbox/wellknown).

## Description

This package extends the YASGUI (Yet Another SPARQL GUI) interface with geographic data visualization capabilities.

## Features

- WKT, GeoJSON, GML, GeoHash and DBpedia/WGS84 geometry rendering on a Leaflet map
- On-the-fly reprojection using proj4 — 15+ embedded SRIDs plus automatic fetch from epsg.io for unknown ones
- OGC URN, CRS84 and `SRID=` prefix support
- A **notice over the map** when rows have a geometry value that can't be read, with the number of rows and an example
- The map **fills the results pane** in hosts that size it (MatGUI), also in full screen
- **Auto-detection** of numeric `?lat`/`?lon` column pairs (no WKT required)
- One **toggleable overlay per geometry column** in the layers control
- Persisted style control for default color, opacity, fill, stroke width and marker radius; per-feature `?wktColor` still overrides color
- **Marker clustering** for large point sets (leaflet.markercluster)
- Optional **heatmap** rendering (leaflet.heat)
- **Drawing tools** that emit a ready-to-paste GeoSPARQL `sfWithin` filter on the geometry variable of your query (or a bounding-box filter on its lat/lon variables)
- **Geometry simplification** via turf-simplify with a live tolerance slider
- **Export** current results to GeoJSON, KML, CSV or map PNG, or copy GeoJSON to the clipboard
- **Permalink** mode: map view, basemap and visible geometry columns encoded in the URL hash
- **Time slider** for result sets with `?time` / `?date` bindings, including play/pause animation
- Live **coordinate readout** and **distance-measure** tool
- **Dark-mode-aware** default basemap
- **Background maps** without API keys (OpenStreetMap, OSM Humanitarian, CyclOSM, OpenTopoMap, Esri imagery/topo/light/dark gray), a **None** option to hide the background, and OpenRailwayMap / place-name overlays
- **Describe entities**: Ctrl+click (Cmd+click on macOS) a feature or an IRI in its popup to list the triples where it is the subject; add Shift for the triples where it is the object. Shown in the host's shared describe panel when the host has one, else in the plugin's own modal (see [Host compatibility](#host-compatibility))
- **Hover highlight and labels**: the hovered feature is outlined and brought to the front, its label (`?label`, `?name`, `?xLabel`, …) shows on hover, and a Labels control toggles permanent labels on the map
- **Plugin toolbar** on hosts that offer one: background map, point display, labels, spatial filter, export and View settings sit above the map instead of on it
- **Overlapping features**: when several features lie under a click, a popup lists them (label, geometry column and type) and you pick the one to open; hovering a row highlights that feature on the map and a link brings you back to the list. Ctrl+click a row to describe it. Switch off with `pickOverlapping: false`
- **Safe popups**: SPARQL bindings rendered as DOM (no XSS), with IRI linkification and inline image previews; long IRIs wrap, geometry literals are collapsed behind a "show more" toggle, and tall popups scroll
- **Keyboard and screen readers**: the map is a named region; the features in view are named tab stops (up to 100, with a skip link past them), Enter opens one and Ctrl+Enter describes it; a popup opened from the keyboard takes focus and Escape closes it and returns to the feature. Real buttons and an ARIA-labeled plugin icon
- TypeScript declarations included
- Configurable basemaps, default view, clustering thresholds, simplification tolerance, etc. — see [docs/options.md](docs/options.md)

## Host compatibility

The plugin works with both today's published Yasgui packages and the new
MatGUI. It detects what the host offers (`yasr.hostApi`) and never checks
version numbers.

| | Hosts with the yasr host API (new MatGUI) | Other hosts (published `@matdata/yasgui`, `@zazuko/yasgui`) |
|---|---|---|
| Settings | Plugin toolbar above the map (`yasr.getPluginToolbar()`) | Leaflet controls on the map, as before |
| Describe (Ctrl+click) | Host's shared describe panel (`yasr.describe(iri, { direction, source: "Map" })`) | Plugin's own describe modal |

In the plugin toolbar:

- **Background** select: the background map (overlays such as OpenRailwayMap and the per-column layers stay in the layers control on the map)
- **Points** select: clustered, all points or heatmap
- **Labels** button: permanent feature labels
- **Rectangle**, **Polygon** and clear buttons: the spatial filter
- **Export** menu: copy GeoJSON, or save as GeoJSON, PNG, KML or CSV
- **View settings** (far right): style (stroke colour, opacities, thickness, marker size) and geometry simplification

Zoom, the layers control (overlays), the distance measure, the coordinate
readout, the time slider and the spatial-filter snippet stay on the map on
every host, because they act on the map itself.

The plugin's own describe modal and map settings controls are kept as the
fallback for hosts without the host API. They are deprecated and will be
removed in the next major version. All icons are inline
[Lucide](https://lucide.dev) SVGs drawn in the current text colour, and the
plugin's CSS reads the host's `--yasgui-*` theme variables with fallbacks.

## Additional documentation

- [Plugin options reference](docs/options.md)
- [Drawing spatial filters](docs/drawing.md)
- [Exporting results](docs/export.md)

## Getting started

### Installation of dependencies

You need to have a YasGUI installed. You can use [@zazuko/yasgui](https://www.npmjs.com/package/@zazuko/yasgui) or [yasgui](https://www.npmjs.com/package/yasgui). See instructions on their respective pages to get started with that package.

MatGUI (`@matdata/yasgui`) already includes this plugin, registered as `Geo`. For another Yasgui:

```bash
npm install @zazuko/yasgui @matdata/yasgui-geo-plugin
```

### Registering plugin with Yasgui

```js
import GeoPlugin from '@matdata/yasgui-geo-plugin';
import '@zazuko/yasgui/build/yasgui.min.css';
import Yasgui from '@zazuko/yasgui';

// Register the plugin to Yasr, under the name you want for it
Yasgui.Yasr.registerPlugin('Geo', GeoPlugin);

// Options go under that same name, after registering (see docs/options.md)
Yasgui.Yasr.defaults.plugins.Geo.defaultColor = '#ff5722';
```

The plugin imports its CSS and Leaflet, which need a browser. With a server-rendered framework (Next.js, Nuxt, SvelteKit, ...) load it on the client only, for example with a dynamic `import('@matdata/yasgui-geo-plugin')` in a client-side effect.

### Use the plugin with Yasgui

Launch any SPARQL query on a GeoSPARQL enabled endpoint returning geometries as WKT literals (http://www.opengis.net/ont/geosparql#wktLiteral) and select the "geo" plugin in the results area.

Here's an example SPARQL query:

```sparql
PREFIX geo: <http://www.opengis.net/ont/geosparql#>
PREFIX geof: <http://www.opengis.net/def/function/geosparql/>
PREFIX spatialf: <http://jena.apache.org/function/spatial#>

# Test transforming between coordinate systems using Jena vendor functions
SELECT * WHERE {  
  VALUES (?name ?lat ?lon ?wktColor) {
    ("Antwerpen Centraal" 51.2133 4.4231 "blue")
    ("Charleroi Central" 50.4050 4.4396 "red")
    ("Leuven Station" 50.8830 4.7147 "green")
  }
  # Create point geometry from coordinates
  BIND(STRDT(CONCAT("POINT(", STR(?lon), " ", STR(?lat), ")"), geo:wktLiteral) AS ?point_no_crs_defined)
  BIND(STRDT(CONCAT("SRID=4326;POINT(", STR(?lon), " ", STR(?lat), ")"), geo:wktLiteral) AS ?point_ewkt_4326)
  BIND(STRDT(CONCAT("<http://www.opengis.net/def/crs/EPSG/0/4326> POINT(", STR(?lat), " ", STR(?lon), ")"), geo:wktLiteral) AS ?point_opengis_4326)
  BIND(spatialf:transformSRS(?point_opengis_4326, "http://www.opengis.net/def/crs/EPSG/0/25831") AS ?point_utm_zone_31N)
  BIND(spatialf:transformSRS(?point_opengis_4326, "http://www.opengis.net/def/crs/EPSG/0/31370") AS ?point_lambert_belge_72)
  BIND(?name AS ?wktTooltip)
  BIND(CONCAT("Station: ", ?name) AS ?wktLabel)
}
```

### Alternative: Using the Minified Bundle in a Browser (HTML/JS)

After building the project (or downloading the release assets), you can include the minified IIFE bundle directly in a plain HTML page. The bundle exposes the plugin on a global variable named `YasguiGeoPlugin` (or `YasguiGeoPlugin.default` depending on how the bundler/runtime handles default exports).

Minimal example:

```html
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>YASGUI Geo Demo</title>
    <!-- YASGUI CSS & JS -->
    <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@zazuko/yasgui@4.6.2/build/yasgui.min.css" />
    <script src="https://cdn.jsdelivr.net/npm/@zazuko/yasgui@4.6.2/build/yasgui.min.js"></script>
    <!-- Plugin CSS and bundle (Leaflet is included) -->
    <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@matdata/yasgui-geo-plugin/dist/yasgui-geo-plugin.min.css" />
    <script src="https://cdn.jsdelivr.net/npm/@matdata/yasgui-geo-plugin/dist/yasgui-geo-plugin.min.js"></script>
  </head>
  <body>
    <div id="yasgui" style="height:600px"></div>

    <script>
      // The bundle exposes the plugin constructor on window.YasguiGeoPlugin
      const GeoPlugin = window.YasguiGeoPlugin.default || window.YasguiGeoPlugin;

      // Register the plugin with YASR before creating Yasgui, then set its options
      Yasgui.Yasr.registerPlugin('Geo', GeoPlugin);
      Yasgui.Yasr.defaults.plugins.Geo.defaultColor = '#ff5722';

      const yasgui = new Yasgui(document.getElementById('yasgui'), {
        requestConfig: { endpoint: 'https://dbpedia.org/sparql' },
        yasr: { pluginOrder: ['table', 'response', 'Geo'], defaultPlugin: 'Geo' },
      });
    </script>
  </body>
</html>
```

## Development & testing

In order to test and develop the plugin, you can use the demo environment provided.

Clone this repository locally and install its dependencies: 

```bash
npm install
```

Then run the local dev server (uses `vite`):

```bash
npm run dev
```

Then go to `http://localhost:3000/index.html` to see the demo. It shows the plugin in MatGUI's own results pane (Yasr from `@matdata/yasgui`), the way it looks in MatGUI: with the plugin toolbar, the shared describe panel and the light and dark theme. Pick a sample dataset at the top. This environment will be updated while you make changes to the code. You can also add this configuration in VS Code (in .vscode/launch.json) to launch the demo directly from the debugger:

```json
{
  "version": "0.2.0",
  "configurations": [
      {
          "type": "msedge",
          "request": "launch",
          "name": "Launch Demo",
          "url": "http://localhost:3000/index.html",
          "webRoot": "${workspaceFolder}"
      }
  ]
}
```

## Online demo

- You can try it here: https://yasgui.matdata.eu/
- Or click [HERE](<https://linked-data.goelff.be/yasgui/#query=PREFIX%20gsp%3A%20%3Chttp%3A%2F%2Fwww.opengis.net%2Font%2Fgeosparql%23%3E%0APREFIX%20rdf%3A%20%3Chttp%3A%2F%2Fwww.w3.org%2F1999%2F02%2F22-rdf-syntax-ns%23%3E%0APREFIX%20xsd%3A%20%3Chttp%3A%2F%2Fwww.w3.org%2F2001%2FXMLSchema%23%3E%0APREFIX%20xyz%3A%20%3Chttp%3A%2F%2Fsparql.xyz%2Ffacade-x%2Fdata%2F%3E%0APREFIX%20fx%3A%20%3Chttp%3A%2F%2Fsparql.xyz%2Ffacade-x%2Fns%2F%3E%0A%0ASELECT%20*%20WHERE%20%0A%7B%0A%20%20FILTER%20(%3Fshort_name_iso2%20!%3D%20'RU')%0A%20%20%7B%20%20%20%20%0A%20%20%20%20SELECT%20%3Fname%20%3Fshort_name_fips%20%3Fshort_name_iso2%20%3Fshort_name_iso3%20(STRDT(CONCAT(%22POLYGON(%22%2CGROUP_CONCAT(CONCAT(%3Fcoordinate_string)%3B%20SEPARATOR%3D%22%2C%20%22)%2C%22)%22)%2C%20gsp%3AwktLiteral)%20AS%20%3Fwkt)%0A%20%20%20%20WHERE%20%7B%0A%20%20%20%20%20%20SELECT%20%3Fname%20%3Fshort_name_fips%20%3Fshort_name_iso2%20%3Fshort_name_iso3%20%3Fpolygon_index%20(CONCAT(%22(%22%2CGROUP_CONCAT(CONCAT(%3Fwkt_coordinate)%3B%20SEPARATOR%3D%22%2C%20%22)%2C%22)%22)%20AS%20%3Fcoordinate_string)%0A%20%20%20%20%20%20WHERE%20%7B%0A%20%20%20%20%20%20%20%20SERVICE%20%3Cx-sparql-anything%3Alocation%3A%3E%20%7B%0A%20%20%20%20%20%20%20%20%20%20fx%3Aproperties%20fx%3Alocation%20%22https%3A%2F%2Fraw.githubusercontent.com%2FleakyMirror%2Fmap-of-europe%2Frefs%2Fheads%2Fmaster%2FGeoJSON%2Feurope.geojson%22%20%3B%0A%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20fx%3Amedia-type%20%20%22application%2Fjson%22%20.%09%0A%20%20%20%20%20%20%20%20%20%20%3Fs%20xyz%3Atype%20%22Feature%22%3B%0A%20%20%20%20%20%20%20%20%20%20xyz%3Ageometry%20%3Fgeom%3B%0A%20%20%20%20%20%20%20%20%20%20xyz%3Aproperties%20%3Fprops.%0A%0A%20%20%20%20%20%20%20%20%20%20%3Fprops%20xyz%3ANAME%20%3Fname%3B%0A%20%20%20%20%20%20%20%20%20%20xyz%3AFIPS%20%3Fshort_name_fips%3B%0A%20%20%20%20%20%20%20%20%20%20xyz%3AISO2%20%3Fshort_name_iso2%3B%0A%20%20%20%20%20%20%20%20%20%20xyz%3AISO3%20%3Fshort_name_iso3.%0A%0A%20%20%20%20%20%20%20%20%20%20%3Fgeom%20xyz%3Atype%20%3Fwkt_type%3B%0A%20%20%20%20%20%20%20%20%20%20xyz%3Acoordinates%20%3Fmulti_polygon.%0A%0A%20%20%20%20%20%20%20%20%20%20%3Fmulti_polygon%20%3Flist_polygon_element%20%3Fpolygon%20.%0A%20%20%20%20%20%20%20%20%20%20BIND%20(xsd%3Ainteger(replace(STR(%3Flist_polygon_element)%2C'http%3A%2F%2Fwww.w3.org%2F1999%2F02%2F22-rdf-syntax-ns%23_'%2C''))%20AS%20%3Fpolygon_index)%0A%0A%20%20%20%20%20%20%20%20%20%20%3Fpolygon%20%3Flist_coordinate_element%20%3Fcoordinate%20.%0A%20%20%20%20%20%20%20%20%20%20BIND%20(xsd%3Ainteger(replace(STR(%3Flist_coordinate_element)%2C'http%3A%2F%2Fwww.w3.org%2F1999%2F02%2F22-rdf-syntax-ns%23_'%2C''))%20AS%20%3Fcoordinate_index)%0A%0A%20%20%20%20%20%20%20%20%20%20%3Fcoordinate%20rdf%3A_1%20%3Flongitude%3B%0A%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20rdf%3A_2%20%3Flatitude.%0A%0A%20%20%20%20%20%20%20%20%20%20BIND%20(CONCAT(str(%3Flongitude)%2C%20%22%20%22%2C%20str(%3Flatitude))%20AS%20%3Fwkt_coordinate)%20%20%0A%20%20%20%20%20%20%20%20%20%20%0A%20%20%20%20%20%20%20%20%20%20FILTER%20(str(%3Fwkt_type)%20%3D%20%22Polygon%22)%0A%20%20%20%20%20%20%20%20%7D%0A%20%20%20%20%20%20%7D%0A%20%20%20%20%20%20GROUP%20BY%20%3Fname%20%3Fshort_name_fips%20%3Fshort_name_iso2%20%3Fshort_name_iso3%20%3Fpolygon_index%0A%20%20%20%20%20%20ORDER%20BY%20%3Fcoordinate_index%20%0A%20%20%20%20%7D%0A%20%20%20%20GROUP%20BY%20%3Fname%20%3Fshort_name_fips%20%3Fshort_name_iso2%20%3Fshort_name_iso3%0A%20%20%20%20ORDER%20BY%20%3Fpolygon_index%20%0A%20%20%7D%0A%20%20UNION%0A%20%20%7B%0A%20%20%20%20SELECT%20%3Fname%20%3Fshort_name_fips%20%3Fshort_name_iso2%20%3Fshort_name_iso3%20(STRDT(CONCAT(%22MULTIPOLYGON(%22%2CGROUP_CONCAT(CONCAT(%3Fpolygon_string)%3B%20SEPARATOR%3D%22%2C%20%22)%2C%22)%22)%2C%20gsp%3AwktLiteral)%20AS%20%3Fwkt)%0A%20%20%20%20WHERE%20%7B%0A%20%20%20%20%20%20SELECT%20%3Fname%20%3Fshort_name_fips%20%3Fshort_name_iso2%20%3Fshort_name_iso3%20%3Fmultipolygon_index%20(CONCAT(%22(%22%2CGROUP_CONCAT(CONCAT(%3Fcoordinate_string)%3B%20SEPARATOR%3D%22)%2C%20(%22)%2C%22)%22)%20AS%20%3Fpolygon_string)%0A%20%20%20%20%20%20WHERE%20%7B%0A%20%20%20%20%20%20%20%20SELECT%20%3Fname%20%3Fshort_name_fips%20%3Fshort_name_iso2%20%3Fshort_name_iso3%20%3Fmultipolygon_index%20%3Fpolygon_index%20(CONCAT(%22(%22%2CGROUP_CONCAT(CONCAT(%3Fwkt_coordinate)%3B%20SEPARATOR%3D%22%2C%20%22)%2C%22)%22)%20AS%20%3Fcoordinate_string)%0A%20%20%20%20%20%20%20%20WHERE%20%7B%0A%20%20%20%20%20%20%20%20SERVICE%20%3Cx-sparql-anything%3Alocation%3A%3E%20%7B%0A%20%20%20%20%20%20%20%20%20%20fx%3Aproperties%20fx%3Alocation%20%22https%3A%2F%2Fraw.githubusercontent.com%2FleakyMirror%2Fmap-of-europe%2Frefs%2Fheads%2Fmaster%2FGeoJSON%2Feurope.geojson%22%20%3B%0A%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20fx%3Amedia-type%20%20%22application%2Fjson%22%20.%09%0A%20%20%20%20%20%20%20%20%20%20%20%20%3Fs%20xyz%3Atype%20%22Feature%22%3B%0A%20%20%20%20%20%20%20%20%20%20%20%20xyz%3Ageometry%20%3Fgeom%3B%0A%20%20%20%20%20%20%20%20%20%20%20%20xyz%3Aproperties%20%3Fprops.%0A%0A%20%20%20%20%20%20%20%20%20%20%20%20%3Fprops%20xyz%3ANAME%20%3Fname%3B%0A%20%20%20%20%20%20%20%20%20%20%20%20xyz%3AFIPS%20%3Fshort_name_fips%3B%0A%20%20%20%20%20%20%20%20%20%20%20%20xyz%3AISO2%20%3Fshort_name_iso2%3B%0A%20%20%20%20%20%20%20%20%20%20%20%20xyz%3AISO3%20%3Fshort_name_iso3.%0A%0A%20%20%20%20%20%20%20%20%20%20%20%20%3Fgeom%20xyz%3Atype%20%3Fwkt_type%3B%0A%20%20%20%20%20%20%20%20%20%20%20%20%0A%20%20%20%20%20%20%20%20%20%20%20%20xyz%3Acoordinates%20%3Fmulti_polygon_collection.%0A%0A%20%20%20%20%20%20%20%20%20%20%20%20%3Fmulti_polygon_collection%20%3Flist_multipolygon_element%20%3Fmulti_polygon.%0A%20%20%20%20%20%20%20%20%20%20%20%20BIND%20(xsd%3Ainteger(replace(STR(%3Flist_multipolygon_element)%2C'http%3A%2F%2Fwww.w3.org%2F1999%2F02%2F22-rdf-syntax-ns%23_'%2C''))%20AS%20%3Fmultipolygon_index)%0A%0A%20%20%20%20%20%20%20%20%20%20%20%20%3Fmulti_polygon%20%3Flist_polygon_element%20%3Fpolygon%20.%0A%20%20%20%20%20%20%20%20%20%20%20%20BIND%20(xsd%3Ainteger(replace(STR(%3Flist_polygon_element)%2C'http%3A%2F%2Fwww.w3.org%2F1999%2F02%2F22-rdf-syntax-ns%23_'%2C''))%20AS%20%3Fpolygon_index)%0A%0A%20%20%20%20%20%20%20%20%20%20%20%20%3Fpolygon%20%3Flist_coordinate_element%20%3Fcoordinate%20.%0A%20%20%20%20%20%20%20%20%20%20%20%20BIND%20(xsd%3Ainteger(replace(STR(%3Flist_coordinate_element)%2C'http%3A%2F%2Fwww.w3.org%2F1999%2F02%2F22-rdf-syntax-ns%23_'%2C''))%20AS%20%3Fcoordinate_index)%0A%0A%20%20%20%20%20%20%20%20%20%20%20%20%3Fcoordinate%20rdf%3A_1%20%3Flongitude%3B%0A%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20%20rdf%3A_2%20%3Flatitude.%0A%0A%20%20%20%20%20%20%20%20%20%20%20%20BIND%20(CONCAT(str(%3Flongitude)%2C%20%22%20%22%2C%20str(%3Flatitude))%20AS%20%3Fwkt_coordinate)%20%20%0A%20%20%20%20%20%20%20%20%20%20%20%20%0A%20%20%20%20%20%20%20%20%20%20%20%20FILTER%20(str(%3Fwkt_type)%20%3D%20%22MultiPolygon%22)%0A%20%20%20%20%20%20%20%20%20%20%7D%0A%20%20%20%20%20%20%20%20%7D%0A%20%20%20%20%20%20%20%20GROUP%20BY%20%3Fname%20%3Fshort_name_fips%20%3Fshort_name_iso2%20%3Fshort_name_iso3%20%3Fmultipolygon_index%20%3Fpolygon_index%0A%20%20%20%20%20%20%20%20ORDER%20BY%20%3Fcoordinate_index%20%0A%20%20%20%20%20%20%7D%0A%20%20%20%20%20%20GROUP%20BY%20%3Fname%20%3Fshort_name_fips%20%3Fshort_name_iso2%20%3Fshort_name_iso3%20%3Fmultipolygon_index%0A%20%20%20%20%20%20ORDER%20BY%20%3Fpolygon_index%20%0A%20%20%20%20%7D%0A%20%20%20%20GROUP%20BY%20%3Fname%20%3Fshort_name_fips%20%3Fshort_name_iso2%20%3Fshort_name_iso3%0A%20%20%20%20ORDER%20BY%20%3Fmultipolygon_index%20%0A%20%20%7D%0A%7D&endpoint=https%3A%2F%2Flinked-data.goelff.be%2Fsparql.anything&requestMethod=POST&tabTitle=Query&headers=%7B%7D&contentTypeConstruct=application%2Fn-triples%2C*%2F*%3Bq%3D0.9&contentTypeSelect=application%2Fsparql-results%2Bjson%2C*%2F*%3Bq%3D0.9&outputFormat=geo&outputSettings=%7B%7D>) to see [MathiasVDA](https://github.com/MathiasVDA)'s [crazy query](crazy-query.sparql) to convert a geojson file to RDF and then to `http://www.opengis.net/ont/geosparql#wktLiteral` using [Sparql Anything](https://github.com/SPARQL-Anything/sparql.anything).

![Crazy Query](crazy-query.png 'Crazy Query')

## Plugin options

The plugin reads its options from `Yasgui.Yasr.defaults.plugins.<name>`, where `<name>` is the name it was registered with (`Geo` in MatGUI): basemaps, default color, initial view, etc. The lower-case `geo` slot of older versions still works. See [docs/options.md](docs/options.md) for the full reference.

## Coordinate Transformations

- **Supported SRIDs (embedded):** `4326`, `3857`, `31370`, `4258`, `3035`, `25831`, `25832`, `25833`, `2154`, `27700`, `28992`, `3006`, `2056`, `4269`, `3978`.
- **Behavior:** The plugin accepts WKT literals (and Geosparql WKT strings) and will following the GeoSPARQL standard. Note that when an EPSG URI or URN of a geographic CRS is specified (`4326`, ETRS89 `4258`, NAD83 `4269`, ...), the coordinate order should be latitude, longitude, as in the EPSG definition. When no CRS is specified, or with CRS84 or an `SRID=` prefix, the order should be longitude, latitude. Projected systems keep their x, y order.
- **Auto download of CRS:**  CRS definitions will be automatically downloaded from `https://epsg.io/` when not embedded (see next section).

### Auto-loading proj4 Definitions

- The package includes embedded proj4 definitions for common SRIDs listed above and registers them at module initialization.
- For SRIDs not embedded, the helper `ensureProjDef(srid)` can be used to fetch a proj4 definition from `https://epsg.io/<srid>.proj4` and register it with `proj4` at runtime. After fetching, re-render the plugin (call the plugin's `draw()` or `updateMap()` method) to apply reprojection.

API notes:
- `ensureProjDef(srid)`: Async helper to fetch and register a proj4 definition for a numeric SRID (exported).

Example (in application code):
```javascript
import { ensureProjDef } from '@matdata/yasgui-geo-plugin';
// ensure EPSG:25832 is registered, then redraw the plugin
await ensureProjDef('25832');
geoPlugin.draw();
```

## Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

## License

MIT
