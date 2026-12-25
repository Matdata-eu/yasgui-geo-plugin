// Keyboard and screen reader access to the map.
//
// - The map container is a labelled region with a short description of its
//   keys.
// - Features inside the current view are tab stops with a role and a name;
//   features outside the view are not. With more than MAX_FEATURE_TAB_STOPS
//   features in view none are, so a dense map is not a long silent tab
//   sequence: zoom in, or use the table view. A skip link jumps past them.
// - Enter or Space on a feature acts as a click; Ctrl/Cmd+Enter describes it.
// - A popup opened from the keyboard takes focus. Escape closes a popup and
//   returns focus to the feature it came from.

import L from 'leaflet';
import { describeFeature } from './overlap.js';

/** Above this many features in view, features are not tab stops. */
export const MAX_FEATURE_TAB_STOPS = 100;

const HINT = 'Arrow keys pan the map, plus and minus zoom. Tab reaches the features in view; '
  + 'Enter opens a feature, Escape closes it.';

/**
 * Accessible name of a feature: its label, else the local name of its IRI,
 * followed by the geometry column and type.
 * @param {Object} properties - SPARQL bindings of the row
 * @param {string} column - geometry column name
 * @param {string} [geometryType] - GeoJSON geometry type
 * @returns {string}
 */
export const featureName = (properties, column, geometryType) => {
  const { title, subtitle } = describeFeature(properties, { column, geometryType });
  return subtitle ? `${title}, ${subtitle.split(' · ').join(', ')}` : title;
};

/**
 * Remember, on every vector path of a feature layer, the feature's name and
 * the layer that owns its click and popup handlers.
 * @param {L.Layer} owner - the layer onEachFeature got
 * @param {string} name
 */
export const tagFeature = (owner, name) => {
  const tag = (layer) => {
    if (typeof layer.eachLayer === 'function') {
      layer.eachLayer(tag);
      return;
    }
    layer._geoName = name;
    layer._geoOwner = owner;
  };
  tag(owner);
};

const pathsOf = (layer, out = []) => {
  if (layer instanceof L.Path) out.push(layer);
  else if (typeof layer.eachLayer === 'function') layer.eachLayer((child) => pathsOf(child, out));
  return out;
};

const isInView = (layer, view) => {
  if (typeof layer.getLatLng === 'function') return view.contains(layer.getLatLng());
  if (typeof layer.getBounds === 'function') {
    const bounds = layer.getBounds();
    return bounds.isValid() && view.intersects(bounds);
  }
  return false;
};

const centerOf = (layer) => (typeof layer.getLatLng === 'function'
  ? layer.getLatLng()
  : layer.getBounds().getCenter());

/**
 * Give the map container its role, name and key hint, and add the skip link.
 * Call once, after L.map().
 * @param {L.Map} map
 * @returns {{ setSkipVisible: (visible: boolean) => void }}
 */
export const setupMapA11y = (map) => {
  const container = map.getContainer();
  container.setAttribute('role', 'region');
  container.setAttribute('aria-label', 'Map of the results');
  const hint = document.createElement('span');
  hint.className = 'yasgui-geo-sr-only';
  hint.id = `yasgui-geo-hint-${L.Util.stamp(map)}`;
  hint.textContent = HINT;
  container.appendChild(hint);
  container.setAttribute('aria-describedby', hint.id);

  // The features come before the controls in the DOM, so the skip link
  // lands right before the controls.
  const end = document.createElement('span');
  end.className = 'yasgui-geo-skip-target';
  end.tabIndex = -1;
  const controls = container.querySelector(':scope > .leaflet-control-container');
  container.insertBefore(end, controls);
  const skip = document.createElement('a');
  skip.href = '#';
  skip.className = 'yasgui-geo-skip';
  skip.textContent = 'Skip the map features';
  skip.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    end.focus();
  });
  L.DomEvent.disableClickPropagation(skip);
  container.insertBefore(skip, container.firstChild);

  bindFeatureKeys(map);
  bindPopupFocus(map);
  return {
    setSkipVisible: (visible) => { skip.hidden = !visible; },
  };
};

/**
 * Make the features in view tab stops, and the others not. Run after each
 * draw and each move or zoom.
 * @param {L.Map} map
 * @param {Iterable<L.Layer>} groups - the overlay layers of the plugin
 * @param {number} [max]
 * @returns {number} the number of features that are tab stops
 */
export const syncFeatureFocus = (map, groups, max = MAX_FEATURE_TAB_STOPS) => {
  const view = map.getBounds();
  const shown = [];
  for (const group of groups) {
    for (const path of pathsOf(group)) {
      const el = path.getElement?.();
      if (!el || !path._map || !el.isConnected) continue;
      shown.push({ path, el, inView: isInView(path, view) });
    }
  }
  const focusable = shown.filter((s) => s.inView).length <= max;
  let stops = 0;
  for (const { path, el, inView } of shown) {
    el._geoLayer = path;
    el.setAttribute('role', 'button');
    if (path._geoName) el.setAttribute('aria-label', path._geoName);
    const stop = focusable && inView;
    el.setAttribute('tabindex', stop ? '0' : '-1');
    if (stop) stops += 1;
  }
  // Cluster icons are Leaflet markers, already tab stops: give them a name.
  for (const icon of map.getContainer().querySelectorAll('.yasgui-geo-cluster')) {
    const count = icon.textContent.trim();
    icon.setAttribute('role', 'button');
    icon.setAttribute('aria-label', `Group of ${count} features, zoom in`);
  }
  return stops;
};

/**
 * Enter or Space on a feature clicks it; Ctrl/Cmd+Enter describes it.
 * @param {L.Map} map
 */
const bindFeatureKeys = (map) => {
  map.getPane('overlayPane').addEventListener('keydown', (e) => {
    const layer = e.target?._geoLayer;
    if (!layer || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    e.stopPropagation();
    const owner = layer._geoOwner || layer;
    map._geoKeyboardOpener = e.target;
    owner.fire('click', { latlng: centerOf(layer), originalEvent: e, layer, sourceTarget: layer });
  });
};

/**
 * Popups: a name and role, focus when opened from the keyboard, Escape to
 * close and return to the feature.
 * @param {L.Map} map
 */
const bindPopupFocus = (map) => {
  const container = map.getContainer();
  let opener = null;
  const onEscape = (e) => {
    if (e.key !== 'Escape' || !map._popup?.isOpen?.()) return;
    const active = document.activeElement;
    if (active && active !== document.body && !container.contains(active)) return;
    e.preventDefault();
    e.stopPropagation();
    const back = opener;
    map.closePopup();
    if (back?.isConnected) back.focus({ preventScroll: true });
  };
  map.on('popupopen', (e) => {
    const el = e.popup.getElement();
    const keyboardOpener = map._geoKeyboardOpener;
    map._geoKeyboardOpener = null;
    const active = document.activeElement;
    opener = keyboardOpener || (active && container.contains(active) ? active : null);
    if (!el) return;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', keyboardOpener?._geoLayer?._geoName || 'Feature details');
    const content = el.querySelector('.leaflet-popup-content');
    if (content && keyboardOpener) {
      content.tabIndex = -1;
      content.focus({ preventScroll: true });
    }
    document.addEventListener('keydown', onEscape, true);
  });
  map.on('popupclose', () => {
    document.removeEventListener('keydown', onEscape, true);
  });
};
