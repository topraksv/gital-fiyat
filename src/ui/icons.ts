const SVG_NS = 'http://www.w3.org/2000/svg';

/** Stroke icons on a 24×24 grid (drawn in the style of the Lucide set), built with DOM calls, never innerHTML. */
const PATHS: Readonly<Record<string, readonly string[]>> = {
  search: ['M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14', 'M20 20l-4.2-4.2'],
  target: ['M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18', 'M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8', 'M12 11.5v1'],
  sliders: ['M4 6h10', 'M18 6h2', 'M16 4v4', 'M4 12h4', 'M12 12h8', 'M10 10v4', 'M4 18h12', 'M20 18h0', 'M18 16v4'],
  external: ['M14 4h6v6', 'M20 4l-9 9', 'M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5'],
  check: ['M5 12.5l4.5 4.5L19 7.5'],
  x: ['M6 6l12 12', 'M18 6L6 18'],
  minus: ['M6 12h12'],
  plus: ['M12 6v12', 'M6 12h12'],
  info: ['M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18', 'M12 11v5', 'M12 8h0'],
  alert: ['M12 4l9 16H3z', 'M12 10v4', 'M12 17h0'],
  truck: ['M3 7h11v9H3z', 'M14 10h4l3 3v3h-7', 'M7 18.5a1.5 1.5 0 1 0 0-3a1.5 1.5 0 1 0 0 3', 'M17 18.5a1.5 1.5 0 1 0 0-3a1.5 1.5 0 1 0 0 3'],
  shield: ['M12 3l7 3v6c0 4.5-3 7.5-7 9c-4-1.5-7-4.5-7-9V6z'],
  tag: ['M3 12V4h8l9 9l-8 8z', 'M7.5 8.5h0'],
  image: ['M4 5h16v14H4z', 'M8 10a1.5 1.5 0 1 0 0-3a1.5 1.5 0 1 0 0 3', 'M20 15l-5-5l-9 9'],
  sparkle: ['M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z'],
  store: ['M4 9l1.5-5h13L20 9', 'M4 9h16v11H4z', 'M9 20v-6h6v6'],
  chevron: ['M8 10l4 4l4-4'],
  refresh: ['M20 11a8 8 0 0 0-14.5-4.5L4 8', 'M4 4v4h4', 'M4 13a8 8 0 0 0 14.5 4.5L20 16', 'M20 20v-4h-4'],
  download: ['M12 4v11', 'M7 10l5 5l5-5', 'M5 20h14'],
  bell: ['M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z', 'M10 20a2 2 0 0 0 4 0'],
  cart: ['M3 4h2l2.4 11h10.2L20 7H6.2', 'M9 20a1 1 0 1 0 0-2a1 1 0 1 0 0 2', 'M17 20a1 1 0 1 0 0-2a1 1 0 1 0 0 2'],
  columns: ['M4 5h16v14H4z', 'M12 5v14'],
  back: ['M15 6l-6 6l6 6'],
  trash: ['M5 7h14', 'M10 7V4h4v3', 'M7 7l1 13h8l1-13'],
};

export type IconName = keyof typeof PATHS;

export function icon(name: IconName, size = 16, extraClass = ''): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', `icon ${extraClass}`.trim());
  for (const d of PATHS[name] ?? []) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

/**
 * Similarity ring: an arc that fills to the score. A new ring fills once ("fresh"); later score changes
 * slide to the new value (setRing), and moving the card in the list never replays the fill.
 */
export function ring(score: number, size = 48): SVGSVGElement {
  const r = 18;
  const circumference = 2 * Math.PI * r;
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 44 44');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'ring fresh');
  const track = document.createElementNS(SVG_NS, 'circle');
  const arc = document.createElementNS(SVG_NS, 'circle');
  for (const c of [track, arc]) {
    c.setAttribute('cx', '22');
    c.setAttribute('cy', '22');
    c.setAttribute('r', String(r));
  }
  track.setAttribute('class', 'ring-track');
  arc.setAttribute('class', 'ring-arc');
  arc.setAttribute('stroke-dasharray', circumference.toFixed(2));
  arc.style.setProperty('--ring-empty', circumference.toFixed(2));
  arc.addEventListener('animationend', () => svg.classList.remove('fresh'), { once: true });
  svg.append(track, arc);
  setRing(svg, score);
  return svg;
}

export function setRing(svg: SVGSVGElement, score: number): void {
  const arc = svg.querySelector<SVGCircleElement>('.ring-arc');
  if (!arc) return;
  const circumference = 2 * Math.PI * 18;
  arc.style.setProperty('--ring-fill', (circumference * (1 - score / 100)).toFixed(2));
}
