# Drawing spatial filters

When `options.drawing` is `true` (the default) the plugin offers rectangle and
polygon drawing tools (from `leaflet-draw`): Rectangle, Polygon and clear
buttons in the plugin toolbar on hosts with the yasr host API, or a small
button group at the top left of the map on other hosts. Right-click finishes a
polygon. When you finish a shape, a panel appears in the bottom-left of the map
with a ready-to-paste filter for the query that produced the map.

## Geometry variables

The filter uses the variable the geometries on the map come from. For a query
that returns its geometry as `?location`:

```sparql
FILTER(geof:sfWithin(?location, "POLYGON((4.30 50.80, 4.40 50.80, 4.40 50.90, 4.30 50.90, 4.30 50.80))"^^geo:wktLiteral))
```

- The shape is written in the CRS of that variable's WKT values, with the CRS
  IRI in front when it isn't plain lon/lat (for example EPSG:4326 in lat/lon
  order, or Belgian Lambert 72 in metres).
- When the results have several geometry variables, a **Variable** select in
  the panel picks the one to filter on. It starts on the first variable whose
  layer is shown on the map.
- When you run another query with the shape still on the map, the filter is
  rebuilt for the new variables.
- The shape is always a `geo:wktLiteral`; GeoSPARQL compares it with GML,
  GeoJSON or other geometry literals as well.

## Latitude and longitude variables

When the points on the map were built from numeric latitude and longitude
variables (see `latLonAutoDetect`), the query has no geometry variable. The
panel then gives a **bounding box filter** on those variables instead:

```sparql
FILTER(?lat >= 50.8 && ?lat <= 50.9 && ?long >= 4.3 && ?long <= 4.4)
```

For a polygon this is the polygon's bounding box, marked with a comment. When
the values are plain literals rather than typed numbers, they are cast with
`xsd:double(...)`.

## Prefixes

The filter reuses the prefix names the query declares for the GeoSPARQL
namespaces. When the query doesn't declare them, the panel lists the PREFIX
lines to add at the top of the query, with their own **Copy prefixes**
button:

```sparql
PREFIX geo: <http://www.opengis.net/ont/geosparql#>
PREFIX geof: <http://www.opengis.net/def/function/geosparql/>
```

The prefixes are read from the YASQE editor of the tab (or `yasr.getPrefixes()`).
When the plugin can't read the query, it lists them every time.

## Copying

**Copy** copies the filter to the clipboard. Paste it into the `WHERE` clause
of the query to constrain it to the area you drew.
