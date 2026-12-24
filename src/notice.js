// Notice over the map for rows whose geometry could not be read.

import { icon } from './icons.js';

const MAX_EXAMPLE = 80;

/**
 * Text of the notice, or null when every geometry was read.
 * @param {Array<{ colName: string, total: number, unreadable: number, example?: string }>} stats
 * @returns {string|null}
 */
export const unreadableText = (stats) => {
  const parts = stats
    .filter((s) => s.unreadable > 0)
    .map((s) => {
      const rows = s.total === 1 ? 'row' : 'rows';
      let text = `${s.unreadable} of ${s.total} ${rows} have a ?${s.colName} value the map can't read`;
      if (s.example != null) {
        const example = s.example.length > MAX_EXAMPLE ? `${s.example.slice(0, MAX_EXAMPLE)}…` : s.example;
        text += `, for example "${example}"`;
      }
      return `${text}.`;
    });
  return parts.length ? parts.join(' ') : null;
};

/**
 * Show, replace or remove the notice in the map container.
 * @param {HTMLElement} container - the map container
 * @param {string|null} text - null removes the notice
 */
export const setNotice = (container, text) => {
  container.querySelector(':scope > .yasgui-geo-notice')?.remove();
  if (!text) return;
  const notice = document.createElement('div');
  notice.className = 'yasgui-geo-notice';
  notice.setAttribute('role', 'status');
  const message = document.createElement('span');
  message.className = 'yasgui-geo-notice-text';
  message.textContent = text;
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'yasgui-geo-notice-close';
  close.setAttribute('aria-label', 'Dismiss');
  close.title = 'Dismiss';
  close.appendChild(icon('x'));
  close.addEventListener('click', (e) => {
    e.stopPropagation();
    notice.remove();
  });
  // Keep clicks and drags on the notice away from the map.
  for (const type of ['click', 'dblclick', 'mousedown', 'pointerdown', 'touchstart', 'wheel']) {
    notice.addEventListener(type, (e) => e.stopPropagation());
  }
  notice.append(message, close);
  container.appendChild(notice);
};
