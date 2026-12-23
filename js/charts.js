const SVG_NS = 'http://www.w3.org/2000/svg';

function el(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  Object.entries(attrs).forEach(([k, v]) => {
    node.setAttribute(k, String(v));
  });
  return node;
}

export function renderRadarSvg(statLevels, statXp) {
  const size = 240;
  const cx = size / 2;
  const cy = size / 2;
  const maxR = 72;

  const axes = [
    { key: 'str', label: '筋力', dx: 0, dy: -1, lx: 0, ly: -18, anchor: 'middle', color: '#3B82F6' },
    { key: 'sta', label: '体力', dx: 1, dy: 0, lx: 22, ly: 4, anchor: 'start', color: '#38BDF8' },
    { key: 'int', label: '知力', dx: 0, dy: 1, lx: 0, ly: 22, anchor: 'middle', color: '#818CF8' },
    { key: 'life', label: '生活', dx: -1, dy: 0, lx: -22, ly: 4, anchor: 'end', color: '#2DD4BF' }
  ];

  const svg = el('svg', {
    viewBox: `0 0 ${size} ${size}`,
    class: 'radar-svg',
    role: 'img',
    'aria-label': '4ステータスレーダーチャート'
  });

  const defs = el('defs');
  const grad = el('linearGradient', { id: 'radarFillGrad', x1: '0', y1: '0', x2: '1', y2: '1' });
  grad.appendChild(el('stop', { offset: '0%', 'stop-color': '#38BDF8', 'stop-opacity': '0.45' }));
  grad.appendChild(el('stop', { offset: '100%', 'stop-color': '#2563EB', 'stop-opacity': '0.28' }));
  defs.appendChild(grad);
  svg.appendChild(defs);

  // Concentric diamond grids
  [0.25, 0.5, 0.75, 1].forEach((ratio) => {
    const pts = axes
      .map((a) => `${(cx + a.dx * maxR * ratio).toFixed(1)},${(cy + a.dy * maxR * ratio).toFixed(1)}`)
      .join(' ');
    svg.appendChild(
      el('polygon', {
        points: pts,
        fill: 'none',
        stroke: ratio === 1 ? 'rgba(96, 165, 250, 0.35)' : 'rgba(148, 163, 184, 0.16)',
        'stroke-width': ratio === 1 ? '1.3' : '1'
      })
    );
  });

  // Crosshair axes
  axes.forEach((a) => {
    svg.appendChild(
      el('line', {
        x1: cx,
        y1: cy,
        x2: cx + a.dx * maxR,
        y2: cy + a.dy * maxR,
        stroke: 'rgba(148, 163, 184, 0.2)',
        'stroke-width': '1'
      })
    );
  });

  const rawValues = axes.map((a) => Number(statXp?.[a.key]) || 0);
  const scaleMax = Math.max(100, ...rawValues);

  const dataPoints = axes.map((a, idx) => {
    const ratio = rawValues[idx] <= 0 ? 0.08 : Math.max(0.14, rawValues[idx] / scaleMax);
    return {
      x: cx + a.dx * maxR * ratio,
      y: cy + a.dy * maxR * ratio,
      color: a.color
    };
  });

  svg.appendChild(
    el('polygon', {
      points: dataPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '),
      fill: 'url(#radarFillGrad)',
      stroke: '#60A5FA',
      'stroke-width': '2',
      'stroke-linejoin': 'round'
    })
  );

  dataPoints.forEach((p) => {
    svg.appendChild(
      el('circle', {
        cx: p.x.toFixed(1),
        cy: p.y.toFixed(1),
        r: '4',
        fill: p.color,
        stroke: '#060A12',
        'stroke-width': '1.5'
      })
    );
  });

  // Axis labels + stat levels
  axes.forEach((a) => {
    const lv = statLevels?.[a.key]?.level ?? 1;
    const tx = cx + a.dx * maxR + a.lx;
    const ty = cy + a.dy * maxR + a.ly;

    const label = el('text', {
      x: tx,
      y: ty,
      'text-anchor': a.anchor,
      fill: '#E2E8F0',
      'font-size': '12',
      'font-weight': '700'
    });
    label.textContent = a.label;
    svg.appendChild(label);

    const sub = el('text', {
      x: tx,
      y: ty + (a.key === 'int' ? 14 : a.key === 'str' ? -13 : 13),
      'text-anchor': a.anchor,
      fill: a.color,
      'font-size': '10.5',
      'font-weight': '600'
    });
    sub.textContent = `Lv.${lv}`;
    svg.appendChild(sub);
  });

  return svg;
}
