import { fmt, fmtPct, fmtNpr, signClass, esc, isNum } from "../util.js";
import { withScores } from "../score.js";
import { icon } from "../icons.js";

export const SORTS = [
  { key: "short", label: "Short score" },
  { key: "long", label: "Long score" },
  { key: "m1", label: "1M return" },
  { key: "m12", label: "12M return" },
  { key: "pe", label: "Lowest P/E" },
  { key: "yield", label: "Dividend yield" },
  { key: "cap", label: "Market cap" },
];

export function defaultFilters() {
  return { q: "", sector: "All", sort: "short", loss: false, expensive: false, tracked: false };
}

export function render(ctx, ui = {}) {
  const f = ui.filters || defaultFilters();
  const sectors = [...new Set(ctx.stocks.map((s) => s.sector))].sort();

  return `
  <div class="toolbar">
    <label class="search">
      ${icon("search", 15)}
      <input id="screen-q" type="search" placeholder="Symbol or company" autocomplete="off" value="${esc(f.q)}" />
    </label>
    <select class="select" id="screen-sort" aria-label="Sort by">
      ${SORTS.map((s) => `<option value="${s.key}" ${f.sort === s.key ? "selected" : ""}>${s.label}</option>`).join("")}
    </select>
  </div>

  <div class="chips-scroll">
    <button class="chip ${f.sector === "All" ? "on" : "off"}" data-sector-filter="All">All</button>
    ${sectors.map((s) => `<button class="chip ${f.sector === s ? "on" : ""}" data-sector-filter="${esc(s)}">${esc(s)}</button>`).join("")}
  </div>

  <div class="chips-scroll">
    <button class="chip ${f.loss ? "on" : "ghost"}" data-flag="loss">Profitable only</button>
    <button class="chip ${f.expensive ? "on" : "ghost"}" data-flag="expensive">P/E under 60</button>
    <button class="chip ${f.tracked ? "on" : "ghost"}" data-flag="tracked">With momentum data</button>
  </div>

  <div id="screen-count" class="note" style="margin:0 2px">${countText(ctx, f)}</div>
  <div class="card flush" id="screen-rows">${rowsHtml(ctx, f)}</div>

  <p class="note" style="text-align:center">
    P/E and yield are from the latest reported financials, not forward estimates. “—” means the metric is unavailable, not zero.
  </p>`;
}

export function rowsHtml(ctx, f) {
  withScores(ctx);
  const q = f.q.trim().toUpperCase();
  let list = ctx.stocks.filter((s) => {
    if (f.sector !== "All" && s.sector !== f.sector) return false;
    if (q && !s.symbol.includes(q) && !(s.name || "").toUpperCase().includes(q)) return false;
    if (f.loss && (!isNum(s.eps) || s.eps <= 0)) return false;
    if (f.expensive && (!isNum(s.pe) || s.pe >= 60 || s.pe <= 0)) return false;
    if (f.tracked && !isNum(s.m1)) return false;
    return true;
  });

  const key = f.sort;
  list = list.sort((a, b) => {
    if (key === "short") return (b.short.score ?? -1) - (a.short.score ?? -1);
    if (key === "long") return (b.long.score ?? -1) - (a.long.score ?? -1);
    if (key === "pe") return (a.pe ?? 1e9) - (b.pe ?? 1e9);
    if (key === "yield") return (b.divYield ?? -1) - (a.divYield ?? -1);
    if (key === "cap") return (b.marketCap ?? 0) - (a.marketCap ?? 0);
    return (b[key] ?? -1e9) - (a[key] ?? -1e9);
  });

  if (!list.length) {
    return `<div style="padding:26px 14px;text-align:center;color:var(--muted);font-size:12px">No stocks match these filters.</div>`;
  }

  return `<div class="rows">${list
    .slice(0, 120)
    .map((s) => {
      const score = key === "long" ? s.long.score : s.short.score;
      return `
      <button class="row" data-stock="${esc(s.symbol)}">
        <div class="row-main">
          <div style="display:flex;align-items:center;gap:6px">
            <span class="row-sym">${esc(s.symbol)}</span>
            ${s.flags?.includes("spike") ? `<span class="tag warn" style="padding:1px 4px;font-size:8px">spike</span>` : ""}
            ${s.flags?.includes("very-expensive") ? `<span class="tag warn" style="padding:1px 4px;font-size:8px">PE!</span>` : ""}
            ${s.flags?.includes("loss-making") ? `<span class="tag bad" style="padding:1px 4px;font-size:8px">loss</span>` : ""}
          </div>
          <div class="row-name" style="max-width:180px">${esc(s.name)}</div>
          <div class="mono faint" style="font-size:9.5px;margin-top:2px">
            ${isNum(s.m1) ? "1M " + fmtPct(s.m1, 1) : "1M —"} · ${isNum(s.pe) ? fmt(s.pe, 1) + "x" : "P/E —"} · ${isNum(s.divYield) ? fmt(s.divYield, 2) + "%" : "—"}
          </div>
        </div>
        <div class="row-right">
          <div class="row-price">${fmt(s.price, 2)}</div>
          <div class="row-sub ${signClass(s.changePct)}">${fmtPct(s.changePct)}</div>
          <div style="margin-top:3px"><span class="pill ${isNum(score) && score > 60 ? "up" : "flat"}" style="font-size:9px">${isNum(score) ? score.toFixed(0) : "—"}</span></div>
        </div>
      </button>`;
    })
    .join("")}</div>`;
}

function countText(ctx, f) {
  withScores(ctx);
  const total = ctx.stocks.length;
  return `${total} covered names · ${ctx.sectors.length} sectors · tap a row for the full picture`;
}
