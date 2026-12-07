import { loadData, refreshLive, state } from "./data.js";
import { fmt, fmtDate, toast, haptic, esc, isNum } from "./util.js";
import { watchlist, toggleWatch } from "./portfolio.js";
import { withScores } from "./score.js";
import * as today from "./views/today.js";
import * as market from "./views/market.js";
import * as picks from "./views/picks.js";
import * as screener from "./views/screener.js";
import * as forecast from "./views/forecast.js";
import * as learn from "./views/learn.js";
import { sheetBody } from "./views/detail.js";

const TABS = ["today", "market", "picks", "screener", "forecast", "learn"];
const VIEWS = { today, market, picks, screener, forecast, learn };

const ui = {
  market: { range: 252, metric: "m1" },
  picks: { mode: "short" },
  screener: { filters: screener.defaultFilters() },
};

const viewEl = document.getElementById("view");
const tabbar = document.getElementById("tabbar");
const sheetRoot = document.getElementById("sheet-root");
const asofEl = document.getElementById("asof");
const asofText = document.getElementById("asof-text");

/* ------------------------------------------------------------------ */
/* boot                                                                */
/* ------------------------------------------------------------------ */

(async function init() {
  wireGlobal();
  try {
    await loadData();
    render();
  } catch (err) {
    console.error(err);
    viewEl.innerHTML = errorCard(err);
  }
})();

function errorCard(err) {
  return `<div class="card" style="margin-top:16vh;text-align:center;padding:28px 18px">
    <div style="font-size:14px;font-weight:700;margin-bottom:6px">Could not load market data</div>
    <div class="note" style="margin-bottom:14px">${esc(err?.message || "Unknown error")}. Check your connection and try again.</div>
    <button class="chip accent" id="btn-retry" style="border:0;padding:9px 16px;cursor:pointer">Retry</button>
  </div>`;
}

/* ------------------------------------------------------------------ */
/* routing                                                            */
/* ------------------------------------------------------------------ */

function parseHash() {
  const raw = location.hash.replace(/^#\/?/, "");
  const [tab, sub] = raw.split("/");
  return { tab: TABS.includes(tab) ? tab : "today", sub };
}

function render() {
  const ctx = state.ctx;
  if (!ctx) return;
  const { tab, sub } = parseHash();
  if (tab === "picks" && ["short", "long", "avoid"].includes(sub)) ui.picks.mode = sub;

  const mod = VIEWS[tab];
  viewEl.innerHTML = mod.render(ctx, ui[tab] || {});
  tabbar.querySelectorAll("button").forEach((b) => {
    const on = b.dataset.tab === tab;
    b.classList.toggle("on", on);
    if (on) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
  document.title = `${cap(tab)} · Stocker`;
  setAsOf();
  if (tab === "learn") calcPosition();
  window.scrollTo({ top: 0, behavior: "instant" in window ? "instant" : "auto" });
}

function setAsOf() {
  const ctx = state.ctx;
  if (!ctx) return;
  const asOf = ctx.meta.asOf;
  if (!asOf) return;
  asofText.textContent = fmtDate(asOf, "short");
  const days = (Date.now() - new Date(asOf + "T00:00:00").getTime()) / 86400000;
  const stale = days > 4;
  asofEl.classList.toggle("stale", stale);
  asofEl.title = stale ? `Data may be stale — last trading day ${asOf}` : `Prices as of ${asOf}`;
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

window.addEventListener("hashchange", () => {
  closeSheet();
  render();
});

/* ------------------------------------------------------------------ */
/* events                                                             */
/* ------------------------------------------------------------------ */

function wireGlobal() {
  document.addEventListener("click", (e) => {
    const t = e.target;
    if (!(t instanceof Element)) return;

    const watchBtn = t.closest("[data-watch]");
    if (watchBtn) {
      e.preventDefault();
      const sym = watchBtn.dataset.watch;
      const added = toggleWatch(sym);
      haptic();
      toast(added ? `${sym} added to watchlist` : `${sym} removed`);
      const body = t.closest(".sheet-body");
      const scroll = body?.scrollTop || 0;
      const stock = state.ctx?.bySymbol[sym];
      if (stock) {
        openSheet("Profile", sheetBody(withCtxScored(stock), state.ctx), { keep: true });
        const nb = sheetRoot.querySelector(".sheet-body");
        if (nb) nb.scrollTop = scroll;
      }
      return;
    }

    const stockEl = t.closest("[data-stock]");
    if (stockEl) {
      e.preventDefault();
      openStock(stockEl.dataset.stock);
      return;
    }

    const go = t.closest("[data-go]");
    if (go) {
      e.preventDefault();
      location.hash = go.dataset.go;
      return;
    }

    const tabBtn = t.closest("[data-tab]");
    if (tabBtn) {
      e.preventDefault();
      location.hash = tabBtn.dataset.tab;
      return;
    }

    const sectorEl = t.closest("[data-sector]");
    if (sectorEl) {
      ui.screener.filters.sector = sectorEl.dataset.sector;
      ui.screener.filters.q = "";
      location.hash = "screener";
      return;
    }

    const range = t.closest("[data-range]");
    if (range) {
      ui.market.range = Number(range.dataset.range);
      render();
      return;
    }

    const metric = t.closest("[data-metric]");
    if (metric) {
      ui.market.metric = metric.dataset.metric;
      render();
      return;
    }

    const pickMode = t.closest("[data-picks]");
    if (pickMode) {
      location.hash = `picks/${pickMode.dataset.picks}`;
      return;
    }

    const sectorFilter = t.closest("[data-sector-filter]");
    if (sectorFilter) {
      ui.screener.filters.sector = sectorFilter.dataset.sectorFilter;
      refreshScreener();
      return;
    }

    const flag = t.closest("[data-flag]");
    if (flag) {
      const key = flag.dataset.flag;
      ui.screener.filters[key] = !ui.screener.filters[key];
      refreshScreener();
      return;
    }

    if (t.closest("#btn-retry")) {
      location.reload();
      return;
    }

    if (t.closest("#btn-refresh")) {
      doRefresh();
      return;
    }

    if (t.closest("#btn-watch")) {
      openWatchlist();
      return;
    }

    if (t.closest("[data-close-sheet]")) {
      closeSheet();
    }
  });

  document.addEventListener("input", (e) => {
    const t = e.target;
    if (!(t instanceof HTMLInputElement)) return;
    if (t.id === "screen-q") {
      ui.screener.filters.q = t.value;
      clearTimeout(t._deb);
      t._deb = setTimeout(refreshScreener, 140);
      return;
    }
    if (t.id?.startsWith("calc-")) calcPosition();
  });

  document.addEventListener("change", (e) => {
    const t = e.target;
    if (t instanceof HTMLSelectElement && t.id === "screen-sort") {
      ui.screener.filters.sort = t.value;
      refreshScreener();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeSheet();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const el = e.target;
    if (el instanceof Element && el.matches('[data-stock][role="button"], [data-sector][role="button"]')) {
      e.preventDefault();
      el.click();
    }
  });
}

/* ------------------------------------------------------------------ */
/* actions                                                            */
/* ------------------------------------------------------------------ */

async function doRefresh() {
  const btn = document.getElementById("btn-refresh");
  if (!btn || btn.classList.contains("spinning")) return;
  btn.classList.add("spinning");
  try {
    const payload = await refreshLive();
    render();
    toast(`${Object.keys(payload.quotes).length} live quotes merged`);
  } catch (err) {
    console.warn(err);
    toast("Live refresh failed — showing stored snapshot");
  } finally {
    btn.classList.remove("spinning");
  }
}

function refreshScreener() {
  const ctx = state.ctx;
  if (!ctx) return;
  const box = document.getElementById("screen-rows");
  if (box) box.innerHTML = screener.rowsHtml(ctx, ui.screener.filters);
  syncChips();
}

function syncChips() {
  const f = ui.screener.filters;
  document.querySelectorAll("[data-sector-filter]").forEach((b) => {
    b.classList.toggle("on", b.dataset.sectorFilter === f.sector);
    if (b.dataset.sectorFilter !== f.sector) b.classList.remove("on");
  });
  document.querySelectorAll("[data-flag]").forEach((b) => {
    b.classList.toggle("on", Boolean(f[b.dataset.flag]));
    b.classList.toggle("ghost", !f[b.dataset.flag]);
  });
}

function calcPosition() {
  const out = document.getElementById("calc-out");
  if (!out) return;
  const num = (id) => {
    const el = document.getElementById(id);
    return el ? Number(el.value) : NaN;
  };
  const capital = num("calc-capital");
  const riskPct = num("calc-risk");
  const entry = num("calc-entry");
  const stop = num("calc-stop");

  if (![capital, riskPct, entry, stop].every((v) => Number.isFinite(v)) || entry <= 0) {
    out.innerHTML = `<span class="muted">Enter capital, risk and prices to size the position.</span>`;
    return;
  }
  if (stop >= entry) {
    out.innerHTML = `<span class="down">Stop must be below the entry price for a long position.</span>`;
    return;
  }
  const riskAmount = capital * (riskPct / 100);
  const perShare = entry - stop;
  let qty = Math.floor(riskAmount / perShare);
  const boardLot = 10;
  qty = Math.floor(qty / boardLot) * boardLot;
  const value = qty * entry;
  const exposure = capital ? (value / capital) * 100 : 0;
  const stopLoss = qty * perShare;

  out.innerHTML = `
    <div style="display:flex;justify-content:space-between"><span class="muted">Buy</span><strong class="mono">${qty.toLocaleString("en-US")} shares</strong></div>
    <div style="display:flex;justify-content:space-between"><span class="muted">Position value</span><span class="mono">Rs ${value.toLocaleString("en-US", { maximumFractionDigits: 0 })}</span></div>
    <div style="display:flex;justify-content:space-between"><span class="muted">Share of capital</span><span class="mono">${exposure.toFixed(1)}%</span></div>
    <div style="display:flex;justify-content:space-between"><span class="muted">Loss if stopped</span><span class="mono down">Rs ${stopLoss.toLocaleString("en-US", { maximumFractionDigits: 0 })} (${riskPct.toFixed(1)}%)</span></div>
    ${exposure > 35 ? `<div class="note" style="margin-top:6px;color:var(--amber)">That is a heavy concentration for one name. Consider widening the stop or cutting size.</div>` : ""}
  `;
}

/* ------------------------------------------------------------------ */
/* sheets                                                             */
/* ------------------------------------------------------------------ */

function withCtxScored(s) {
  const ctx = state.ctx;
  withScores(ctx);
  return ctx.bySymbol[s.symbol] || s;
}

function openStock(symbol) {
  const ctx = state.ctx;
  if (!ctx) return;
  withScores(ctx);
  const s = ctx.bySymbol[symbol];
  if (!s) return;
  openSheet("Profile", sheetBody(s, ctx));
}

function openWatchlist() {
  const ctx = state.ctx;
  if (!ctx) return;
  withScores(ctx);
  const list = watchlist().map((sym) => ctx.bySymbol[sym]).filter(Boolean);
  const body = list.length
    ? `<div class="card flush"><div class="rows">${list
        .map(
          (s) => `<button class="row" data-stock="${esc(s.symbol)}">
            <div class="row-main">
              <div class="row-sym">${esc(s.symbol)}</div>
              <div class="row-name">${esc(s.name)}</div>
              <div class="mono faint" style="font-size:9.5px;margin-top:2px">${isNum(s.long.score) ? "Long " + s.long.score.toFixed(0) : ""} ${isNum(s.m1) ? " · 1M " + fmt(s.m1, 1) + "%" : ""}</div>
            </div>
            <div class="row-right">
              <div class="row-price">${fmt(s.price, 2)}</div>
              <div class="row-sub ${(s.changePct || 0) >= 0 ? "up" : "down"}">${isNum(s.changePct) ? (s.changePct > 0 ? "+" : "") + s.changePct.toFixed(2) + "%" : "—"}</div>
            </div>
          </button>`
        )
        .join("")}</div></div>
      <p class="note" style="margin:11px 2px 0">Saved locally on this device. Tap a name for the full picture.</p>`
    : `<div class="card" style="text-align:center;padding:30px 18px">
        <div style="font-size:13px;font-weight:650;margin-bottom:5px">No names yet</div>
        <div class="note">Open any stock and tap “Add to watchlist”.</div>
        <button class="chip accent" data-go="screener" style="border:0;margin-top:14px;padding:9px 15px;cursor:pointer">Browse the screener</button>
      </div>`;
  openSheet("Watchlist", body);
}

function openSheet(title, bodyHtml, opts = {}) {
  const existing = sheetRoot.querySelector(".sheet");
  if (!existing || !opts.keep) {
    sheetRoot.innerHTML = `
      <div class="sheet-backdrop" data-close-sheet></div>
      <section class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
        <div class="sheet-grip"></div>
        <div class="sheet-head">
          <div class="sheet-title">${esc(title)}</div>
          <button class="close" data-close-sheet aria-label="Close">✕</button>
        </div>
        <div class="sheet-body"></div>
      </section>`;
  }
  const body = sheetRoot.querySelector(".sheet-body");
  if (body) body.innerHTML = bodyHtml;
  document.body.style.overflow = "hidden";
  const first = sheetRoot.querySelector(".sheet");
  if (first && !opts.keep) {
    first.scrollTop = 0;
    requestAnimationFrame(() => first.querySelector(".close")?.focus());
  }
}

function closeSheet() {
  sheetRoot.innerHTML = "";
  document.body.style.overflow = "";
}

/* ------------------------------------------------------------------ */
/* service worker                                                     */
/* ------------------------------------------------------------------ */

if (
  "serviceWorker" in navigator &&
  (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")
) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  });
}

/* Local debugging hook (harmless in production). */
window.__STOCKER__ = { state, ui };
