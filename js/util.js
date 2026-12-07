/* Shared helpers: formatting, math, small DOM utilities. */

export const clamp = (v, lo = 0, hi = 100) => Math.min(hi, Math.max(lo, v));
export const isNum = (v) => typeof v === "number" && Number.isFinite(v);
export const sum = (a) => a.reduce((x, y) => x + y, 0);
export const mean = (a) => (a.length ? sum(a) / a.length : 0);

export function median(a) {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function stdev(a) {
  if (a.length < 2) return 0;
  const m = mean(a);
  return Math.sqrt(sum(a.map((x) => (x - m) ** 2)) / (a.length - 1));
}

export function quantile(sorted, q) {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  return sorted[base];
}

export function sma(values, n) {
  if (values.length < n) return null;
  return mean(values.slice(-n));
}

export function pctChange(values, lookback) {
  if (values.length <= lookback) return null;
  const a = values[values.length - 1 - lookback];
  const b = values[values.length - 1];
  if (!a) return null;
  return (b / a - 1) * 100;
}

export function pctRank(value, all) {
  const nums = all.filter(isNum);
  if (!isNum(value) || nums.length < 3) return null;
  const below = nums.filter((v) => v < value).length;
  return (below / (nums.length - 1)) * 100;
}

export function groupBy(arr, key) {
  const out = {};
  for (const item of arr) {
    const k = typeof key === "function" ? key(item) : item[key];
    (out[k] ||= []).push(item);
  }
  return out;
}

/* ---------- numbers ---------- */
export function fmt(n, d = 2) {
  if (!isNum(n)) return "—";
  return n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
}

export function fmtInt(n) {
  if (!isNum(n)) return "—";
  return Math.round(n).toLocaleString("en-US");
}

export function fmtPct(n, d = 2, sign = true) {
  if (!isNum(n)) return "—";
  const s = sign && n > 0 ? "+" : "";
  return `${s}${n.toFixed(d)}%`;
}

export function fmtSigned(n, d = 2) {
  if (!isNum(n)) return "—";
  return `${n > 0 ? "+" : ""}${fmt(n, d)}`;
}

/** Nepali numbering: lakh, crore, arba, kharba. */
export function fmtNpr(n, d = 2) {
  if (!isNum(n)) return "—";
  const abs = Math.abs(n);
  if (abs >= 1e11) return `${(n / 1e11).toFixed(d)} Kharba`;
  if (abs >= 1e9) return `${(n / 1e9).toFixed(d)} Arba`;
  if (abs >= 1e7) return `${(n / 1e7).toFixed(d)} Cr`;
  if (abs >= 1e5) return `${(n / 1e5).toFixed(d)} Lakh`;
  return fmt(n, 0);
}

export function fmtShort(n) {
  if (!isNum(n)) return "—";
  const abs = Math.abs(n);
  if (abs >= 1e11) return `${(n / 1e11).toFixed(1)}Kh`;
  if (abs >= 1e9) return `${(n / 1e9).toFixed(1)}Ar`;
  if (abs >= 1e7) return `${(n / 1e7).toFixed(1)}Cr`;
  if (abs >= 1e5) return `${(n / 1e5).toFixed(1)}L`;
  return `${Math.round(n)}`;
}

export function fmtDate(iso, style = "short") {
  if (!iso) return "—";
  const d = new Date(iso + (iso.length === 10 ? "T00:00:00" : ""));
  if (Number.isNaN(d.getTime())) return iso;
  if (style === "short") return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
  if (style === "long") return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
  return d.toLocaleDateString("en-GB", { month: "short", year: "2-digit" });
}

export const signClass = (n) => (!isNum(n) || n === 0 ? "flat" : n > 0 ? "up" : "down");

export function ordinal(n) {
  const i = Math.round(n);
  const j = i % 10;
  const k = i % 100;
  if (j === 1 && k !== 11) return `${i}st`;
  if (j === 2 && k !== 12) return `${i}nd`;
  if (j === 3 && k !== 13) return `${i}rd`;
  return `${i}th`;
}

/* ---------- DOM ---------- */
export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

export function h(strings, ...values) {
  return strings.reduce((acc, s, i) => acc + s + (values[i] ?? ""), "");
}

export function qs(sel, root = document) {
  return root.querySelector(sel);
}
export function qsa(sel, root = document) {
  return [...root.querySelectorAll(sel)];
}

export function toast(msg, ms = 1900) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("on");
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove("on"), ms);
}

export function haptic() {
  try {
    navigator.vibrate?.(8);
  } catch {
    /* noop */
  }
}

/* Percentile colour for heat tiles */
export function heatColor(pct, max = 2.5) {
  if (!isNum(pct)) return "rgba(139,154,171,0.10)";
  const t = Math.max(-1, Math.min(1, pct / max));
  if (t >= 0) return `rgba(33,208,122,${0.09 + t * 0.32})`;
  return `rgba(255,93,93,${0.09 + -t * 0.32})`;
}
