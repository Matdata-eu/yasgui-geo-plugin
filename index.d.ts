// Type declarations for @matdata/yasgui-geo-plugin.
// A YASR plugin that renders SPARQL results containing WKT, GeoJSON or GML
// geometries on a Leaflet map.

import type * as L from 'leaflet';
import type { FeatureCollection } from 'geojson';

export interface InitialView {
  /** [lat, lon] center of the initial map view. */
  center: [number, number];
  /** Initial zoom level. */
  zoom: number;
}

export type DarkModeOption = 'auto' | boolean;
export type TimeModeOption = 'cumulative' | 'instant';

export interface GeoPluginOptions {
  /** Auto-detect numeric `?lat`/`?lon` column pairs and synthesize a point column. Default `true`. */
  latLonAutoDetect?: boolean;
  /** Default stroke / fill color for features lacking `?wktColor`. Default `'#3388ff'`. */
  defaultColor?: string;
  /** Name of the default basemap; `'None'` starts without a background map. Default `'openStreetMap'`. */
  defaultBasemap?: string;
  /** Initial map center and zoom. */
  initialView?: InitialView;
  /** Maximum zoom for fitting bounds. Default `14`. */
  maxZoom?: number;
  /**
   * Minimum container height in pixels. Default `500`. In a host with the
   * plugin toolbar (MatGUI) the map fills the results pane, and this only
   * applies when set explicitly.
   */
  minHeight?: number;
  /** Custom basemaps dictionary. When omitted, a built-in set is used. */
  basemaps?: Record<string, L.Layer> | null;
  /** Custom tile overlays offered in the layer control. When omitted, built-in overlays (OpenRailwayMap, Esri place names) are used; `{}` disables them. */
  tileOverlays?: Record<string, L.Layer | (() => L.Layer)> | null;
  /** Cluster point layers above `clusterMinPoints`. Default `true`. */
  clustering?: boolean;
  /** Minimum number of points before clustering kicks in. Default `50`. */
  clusterMinPoints?: number;
  /** Cluster radius passed to leaflet.markercluster. Default `60`. */
  maxClusterRadius?: number;
  /** Render a heatmap overlay for point layers. Default `false`. */
  heatmap?: boolean;
  /** Heatmap blob radius. Default `25`. */
  heatmapRadius?: number;
  /** Heatmap blur. Default `15`. */
  heatmapBlur?: number;
  /** Enable polygon/rectangle drawing tools that emit a spatial filter for the query's geometry variable. Default `true`. */
  drawing?: boolean;
  /** Simplification tolerance in degrees (turf-simplify). `0` disables. Default `0`. */
  simplifyTolerance?: number;
  /** Show interactive simplification tolerance slider. Default `true`. */
  simplifyControl?: boolean;
  /** Max simplification tolerance exposed by the slider. Default `0.05`. */
  simplifyMaxTolerance?: number;
  /** Step size for the simplification slider. Default `0.0001`. */
  simplifyStep?: number;
  /** Show export-to-GeoJSON/KML/CSV control. Default `true`. */
  exportControl?: boolean;
  /** Persist map state in the URL hash. Default `false`. */
  permalink?: boolean;
  /** Show live coordinate readout. Default `true`. */
  showCoordinates?: boolean;
  /** Show distance-measure tool. Default `true`. */
  measure?: boolean;
  /** Show persisted style controls for default color/opacity/weight/radius. Default `true`. */
  styleControl?: boolean;
  /** Override the localStorage key used for persisted style controls. */
  styleStorageKey?: string | null;
  /** Show a time slider when common date/time bindings are present. Default `true`. */
  timeSlider?: boolean;
  /** Binding names considered temporal by the time slider. */
  timeBindingNames?: string[] | null;
  /** Whether the time slider shows only one instant or all features up to that time. Default `'cumulative'`. */
  timeMode?: TimeModeOption;
  /** Use dark basemap when OS prefers dark color scheme. Default `'auto'`. */
  darkMode?: DarkModeOption;
  /** Outline a feature in `highlightColor` while the mouse is over it. Default `true`. */
  highlightOnHover?: boolean;
  /** Outline color of a hovered feature. Default `'#ff1493'`. */
  highlightColor?: string;
  /** Show feature labels permanently on the map at startup. Default `false`. */
  labels?: boolean;
  /** Show the map control that toggles permanent labels. Default `true`. */
  labelControl?: boolean;
  /** When several features lie under a click, list them in a popup so the user picks one. Default `true`. */
  pickOverlapping?: boolean;
}

/** Capabilities of the yasr host API (MatGUI yasr). Detected, never version-checked. */
export interface YasrHostApi {
  version: 1;
  /** The host draws the shared describe panel: `yasr.describe()`. */
  describe?: boolean;
  /** The host offers a plugin toolbar slot: `yasr.getPluginToolbar()`. */
  toolbar?: boolean;
}

export type DescribeDirection = 'subject' | 'object' | 'outgoing' | 'incoming';

export interface YasrLike {
  results?: {
    getBindings(): Array<Record<string, { value: string; type?: string; datatype?: string }>>;
  };
  resultsEl?: HTMLElement;
  /**
   * Plugin options go under the name the plugin is registered with (`Geo` in
   * MatGUI). The lower-case `geo` slot is still read for older pages.
   */
  config?: { plugins?: Record<string, GeoPluginOptions & { enabled?: boolean; dynamicConfig?: GeoPluginOptions }> };
  /** Present on hosts with the yasr host API; absent on today's published yasgui. */
  hostApi?: YasrHostApi;
  describe?(iri: string, options?: { direction?: 'outgoing' | 'incoming'; source?: string; newHistory?: boolean }): Promise<void>;
  getPluginToolbar?(): HTMLDivElement;
}

export default class GeoPlugin {
  static readonly priority: number;
  static readonly hideFromSelection: boolean;
  label: string;
  priority: number;
  helpReference: string;
  options: Required<GeoPluginOptions>;
  constructor(yasr: YasrLike);
  draw(): Promise<void>;
  canHandleResults(): boolean;
  getIcon(): HTMLElement;
  /**
   * Show the triples of `iri`: in the host's shared describe panel when the
   * host has one (`yasr.hostApi.describe`), else in the plugin's own modal.
   * `'subject'`/`'outgoing'` (default) lists the triples where it is the subject.
   */
  describe(iri: string, direction?: DescribeDirection): Promise<void>;
}

/**
 * Fetch the proj4 definition of an EPSG code from epsg.io and register it, for
 * systems the plugin doesn't embed. Redraw the plugin afterwards.
 */
export function ensureProjDef(srid: string | number): Promise<void>;
