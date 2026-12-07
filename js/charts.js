/* Hand-rolled SVG charts. No dependencies, no canvas, crisp on every phone. */

import { clamp, isNum } from "./util.js";

let uid = 0;

function normalize(values, w, h, pad) {
  const nums = values.filter(isNum);
  if (nums.length < 2) return null;
  let min = Math.min(...nums);
  let max = Math.max(...nums);
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const span = max - min;
  const x = (i) => pad + (i / (values.length - 1)) * (w - pad * 2);
  const y = (v) => pad + (1 - (v - min) / span) * (h - pad * 2);
  return { x, y, min, max };
}

export function sparkline(values, opts = {}) {
  const { w = 340, h = 64, color = "#4cc2ff", fill = true, strokeWidth = 1.8 } = opts;
  const pad = 4;
  const n = normalize(values, w, h, pad);
  if (!n) return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"></svg>`;
  const pts = values.map((v, i) => `${n.x(i).toFixed(1)},${n.y(v).toFixed(1)}`).join(" ");
  const gid = `sg${++uid}`;
  const area = `${pad},${h - pad} ${pts} ${w - pad},${h - pad}`;
  const last = values[values.length - 1];
  const cx = n.x(values.length - 1);
  const cy = n.y(last);
  return `
  <svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="price trend">
    <defs>
      <linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${color}" stop-opacity="0.28"/>
        <stop offset="100%" stop-color="${color}" stop-opacity="0"/>
      </linearGradient>
    </defs>
    ${fill ? `<polygon points="${area}" fill="url(#${gid})"/>` : ""}
    <polyline points="${pts}" fill="none" stroke="${color}" stroke-width="${strokeWidth}"
      stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
    <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="2.4" fill="${color}"/>
  </svg>`;
}

export function lineChart(values, opts = {}) {
  const {
    w = 340,
    h = 170,
    color = "#4cc2ff",
    labels = null,
    yTicks = 3,
    showAxis = true,
    zeroLine = false,
    fill = true,
    format = (v) => v.toFixed(0),
  } = opts;
  const leftPad = showAxis ? 38 : 8;
  const bottomPad = showAxis ? 20 : 8;
  const padTop = 10;
  const pad = { l: leftPad, r: 12, t: padTop, b: bottomPad };
  const innerW = w - pad.l - pad.r;
  const innerH = h - pad.t - pad.b;
  const nums = values.filter(isNum);
  if (nums.length < 2) return `<svg viewBox="0 0 ${w} ${h}"></svg>`;

  let min = Math.min(...nums);
  let max = Math.max(...nums);
  if (zeroLine) {
    min = Math.min(min, 0);
    max = Math.max(max, 0);
  }
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const padV = (max - min) * 0.08;
  min -= padV;
  max += padV;
  const span = max - min;

  const x = (i) => pad.l + (i / (values.length - 1)) * innerW;
  const y = (v) => pad.t + (1 - (v - min) / span) * innerH;

  const pts = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const gid = `lg${++uid}`;
  const zeroY = zeroLine ? y(0) : null;
  const baseY = zeroLine ? zeroY : h - pad.b;

  const ticks = [];
  for (let i = 0; i <= yTicks; i++) {
    const val = min + (span * i) / yTicks;
    ticks.push(
      `<line x1="${pad.l}" x2="${w - pad.r}" y1="${y(val).toFixed(1)}" y2="${y(val).toFixed(1)}"
        stroke="#1a2531" stroke-width="1" stroke-dasharray="2 4"/>
       <text x="${pad.l - 6}" y="${(y(val) + 3).toFixed(1)}" fill="#5f7183" font-size="8.5"
        text-anchor="end" font-family="ui-monospace, monospace">${format(val)}</text>`
    );
  }

  const xLabels = [];
  if (labels && labels.length === values.length) {
    const idxs = [0, Math.floor((values.length - 1) / 2), values.length - 1];
    for (const i of idxs) {
      const anchor = i === 0 ? "start" : i === values.length - 1 ? "end" : "middle";
      xLabels.push(
        `<text x="${x(i).toFixed(1)}" y="${h - 5}" fill="#5f7183" font-size="8.5" text-anchor="${anchor}"
          font-family="ui-monospace, monospace">${labels[i]}</text>`
      );
    }
  }

  return `
  <svg viewBox="0 0 ${w} ${h}" role="img" aria-label="chart">
    <defs>
      <linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${color}" stop-opacity="0.26"/>
        <stop offset="100%" stop-color="${color}" stop-opacity="0"/>
      </linearGradient>
    </defs>
    ${ticks.join("")}
    ${zeroY !== null ? `<line x1="${pad.l}" x2="${w - pad.r}" y1="${zeroY}" y2="${zeroY}" stroke="#33465a" stroke-width="1"/>` : ""}
    ${fill ? `<polygon points="${pad.l},${baseY} ${pts} ${w - pad.r},${baseY}" fill="url(#${gid})"/>` : ""}
    <polyline points="${pts}" fill="none" stroke="${color}" stroke-width="1.9"
      stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
    <circle cx="${x(values.length - 1).toFixed(1)}" cy="${y(values[values.length - 1]).toFixed(1)}" r="2.6" fill="${color}"/>
    ${xLabels.join("")}
  </svg>`;
}

/** Two-line comparison chart (strategy vs benchmark). */
export function dualChart(seriesA, seriesB, opts = {}) {
  const { w = 340, h = 150, labels = null, colorA = "#21d07a", colorB = "#54677a" } = opts;
  const all = [...seriesA, ...seriesB].filter(isNum);
  if (all.length < 2) return "";
  const pad = { l: 34, r: 10, t: 8, b: 18 };
  const innerW = w - pad.l - pad.r;
  const innerH = h - pad.t - pad.b;
  let min = Math.min(...all);
  let max = Math.max(...all);
  const pv = (max - min) * 0.08 || 1;
  min -= pv;
  max += pv;
  const x = (i, len) => pad.l + (i / (len - 1)) * innerW;
  const y = (v) => pad.t + (1 - (v - min) / (max - min)) * innerH;
  const path = (arr) => arr.map((v, i) => `${x(i, arr.length).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const ticks = [min, (min + max) / 2, max].map(
    (v) =>
      `<line x1="${pad.l}" x2="${w - pad.r}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="#1a2531" stroke-dasharray="2 4"/>
       <text x="${pad.l - 5}" y="${(y(v) + 3).toFixed(1)}" fill="#5f7183" font-size="8" text-anchor="end" font-family="ui-monospace, monospace">${v.toFixed(0)}</text>`
  );
  return `
  <svg viewBox="0 0 ${w} ${h}" role="img" aria-label="backtest">
    ${ticks.join("")}
    <polyline points="${path(seriesB)}" fill="none" stroke="${colorB}" stroke-width="1.4" stroke-dasharray="3 3"/>
    <polyline points="${path(seriesA)}" fill="none" stroke="${colorA}" stroke-width="1.9" stroke-linejoin="round"/>
    ${labels ? `<text x="${pad.l}" y="${h - 4}" fill="#5f7183" font-size="8" font-family="ui-monospace, monospace">${labels[0]}</text>
    <text x="${w - pad.r}" y="${h - 4}" fill="#5f7183" font-size="8" text-anchor="end" font-family="ui-monospace, monospace">${labels[1]}</text>` : ""}
  </svg>`;
}

/** 52-week position gauge. */
export function rangeGauge(low, high, price) {
  if (!isNum(low) || !isNum(high) || !isNum(price) || high <= low) return "";
  const pos = clamp(((price - low) / (high - low)) * 100, 0, 100);
  return `
  <div class="range-wrap">
    <div class="range-labels"><span>52w low ${low.toFixed(0)}</span><span>52w high ${high.toFixed(0)}</span></div>
    <div class="range-track"><div class="range-knob" style="left:${pos.toFixed(1)}%"></div></div>
    <div class="range-labels" style="margin-top:5px"><span>${pos.toFixed(0)}% of range</span><span>now ${price.toFixed(0)}</span></div>
  </div>`;
}

/** Probability band for forecasts. */
export function bandBar(p10, p50, p90, min, max) {
  const span = max - min || 1;
  const p = (v) => clamp(((v - min) / span) * 100, 0, 100);
  return `
  <div class="band">
    <div class="band-track" style="left:0; right:0"></div>
    <div class="band-range" style="left:${p(p10)}%; width:${Math.max(1, p(p90) - p(p10))}%"></div>
    <div class="band-mid" style="left:${p(p50)}%"></div>
  </div>
  <div class="band-scale"><span>${min.toFixed(0)}</span><span>${max.toFixed(0)}</span></div>`;
}

/** Sector rotation bars. */
export function barRows(items, format = (v) => `${v > 0 ? "+" : ""}${v.toFixed(2)}%`) {
  const max = Math.max(...items.map((i) => Math.abs(i.value)), 0.5);
  return `<div class="bars">${items
    .map((it) => {
      const pct = (Math.abs(it.value) / max) * 50;
      const color = it.value >= 0 ? "var(--up)" : "var(--down)";
      const left = it.value >= 0 ? 50 : 50 - pct;
      return `<div class="bar-row">
        <span class="bar-name">${it.label}</span>
        <span class="bar-track">
          <span class="bar-fill" style="left:${left}%; width:${Math.max(1.5, pct)}%; background:${color}; opacity:.85"></span>
          <span style="position:absolute; left:50%; top:-2px; bottom:-2px; width:1px; background:#2a3a49"></span>
        </span>
        <span class="bar-val ${it.value >= 0 ? "up" : "down"}">${format(it.value)}</span>
      </div>`;
    })
    .join("")}</div>`;
}
