#!/usr/bin/env python3
"""
Stocker data collector.

Sources
-------
1. nepsedata.com sector pages      -> full listed universe, sector, price, market cap
2. nepsetracker sector reports     -> rich fundamentals (ROE, NPL, yield, 52w)
3. yonepse company financials      -> EPS / book value fallback for other sectors
4. yonepse monthly index files     -> daily NEPSE + sector index OHLC and turnover
5. nepsedata stock pages           -> 5 years of monthly returns (momentum)

Usage
-----
    python scripts/collect.py --full      # rebuild monthly history too (~4 min)
    python scripts/collect.py --update    # daily incremental refresh (~30 s)
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import time
import urllib.error
import urllib.request
from datetime import date, datetime
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
CACHE = DATA / ".cache"

UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
)

SECTORS = [
    ("commercial-banks", "Commercial Banks"),
    ("development-banks", "Development Banks"),
    ("hydropower", "Hydropower"),
    ("life-insurance", "Life Insurance"),
    ("non-life-insurance", "Non-Life Insurance"),
    ("finance", "Finance"),
    ("microfinance", "Microfinance"),
    ("manufacturing-and-processing", "Manufacturing"),
    ("hotels-and-tourism", "Hotels & Tourism"),
    ("trading", "Trading"),
    ("others", "Others"),
    ("investment", "Investment"),
    ("mutual-fund", "Mutual Fund"),
]

RICH_SECTORS = {
    "commercial-banks",
    "development-banks",
    "hydropower",
    "life-insurance",
    "non-life-insurance",
    "finance",
    "microfinance",
    "hotels-and-tourism",
    "others",
    "investment",
}

SECTOR_INDEX = {
    "Commercial Banks": "BANKSUBIND",
    "Development Banks": "DEVBANKIND",
    "Hydropower": "HYDPOWIND",
    "Life Insurance": "LIFINSIND",
    "Non-Life Insurance": "NONLIFIND",
    "Finance": "FININD",
    "Microfinance": "MICRFININD",
    "Manufacturing": "MANPROCIND",
    "Hotels & Tourism": "HOTELIND",
    "Trading": "TRDIND",
    "Others": "OTHERSIND",
    "Investment": "INVIDX",
    "Mutual Fund": "MUTUALIND",
}

START_MONTH = "2018-01"


# --------------------------------------------------------------------------- #
# http
# --------------------------------------------------------------------------- #
def fetch(url: str, retries: int = 3, timeout: int = 45) -> str | None:
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read().decode("utf-8", "replace")
        except urllib.error.HTTPError as exc:
            if exc.code in (403, 404):
                return None
            time.sleep(1.2 * (attempt + 1))
        except Exception:
            time.sleep(1.2 * (attempt + 1))
    return None


def cached(url: str, key: str, max_age_hours: float = 12) -> str | None:
    CACHE.mkdir(parents=True, exist_ok=True)
    path = CACHE / key
    if path.exists():
        if (time.time() - path.stat().st_mtime) / 3600 < max_age_hours:
            return path.read_text(encoding="utf-8", errors="replace")
    body = fetch(url)
    if body:
        path.write_text(body, encoding="utf-8")
        return body
    if path.exists():
        return path.read_text(encoding="utf-8", errors="replace")
    return None


def num(value, default=None):
    if value is None or value == "":
        return default
    try:
        f = float(value)
        return f if f == f else default  # drop NaN
    except (TypeError, ValueError):
        return default


def clean(value):
    return value.strip() if isinstance(value, str) else value


# --------------------------------------------------------------------------- #
# 1. universe from nepsedata sector tables
# --------------------------------------------------------------------------- #
ROW_RE = re.compile(
    r'data-symbol="([A-Z0-9]+)"[^>]*?data-close="([^"]*)"[^>]*?'
    r'data-pct="([^"]*)"[^>]*?data-market-cap="([^"]*)"',
    re.S,
)


def get_universe(force: bool = False) -> dict[str, dict]:
    out: dict[str, dict] = {}
    for slug, label in SECTORS:
        html = cached(
            f"https://nepsedata.com/stock/{slug}/",
            f"sector_{slug}.html",
            0.05 if force else 6,
        )
        if not html:
            print(f"  ! sector page missing: {label}", file=sys.stderr)
            continue
        rows = ROW_RE.findall(html)
        for symbol, close, pct, mcap in rows:
            entry = out.setdefault(symbol, {"symbol": symbol, "sector": label})
            price = num(close)
            if price:
                entry["price"] = round(price, 2)
            if num(pct) is not None:
                entry["changePct"] = round(num(pct), 2)
            if num(mcap) is not None:
                entry["marketCap"] = round(num(mcap) * 1_000_000, 0)  # page uses millions
        print(f"  + {label}: {len(rows)}")
    return out


def get_names() -> dict[str, str]:
    """symbol -> company name, from the full listing select on nepsedata."""
    html = cached("https://nepsedata.com/stock/", "all_stocks.html", 12)
    if not html:
        return {}
    names = {}
    for symbol, label in re.findall(
        r'<option value="([A-Z0-9]+)">([^<]+)</option>', html
    ):
        label = label.strip()
        if " - " in label:
            names[symbol] = label.split(" - ", 1)[1].strip()
    return names


# --------------------------------------------------------------------------- #
# 2. rich fundamentals from nepsetracker
# --------------------------------------------------------------------------- #
FIELD_MAP = {
    "ltp": "price",
    "previous_close": "prevClose",
    "percentage_change": "changePct",
    "market_cap": "marketCap",
    "paid_up_capital": "paidUp",
    "eps": "eps",
    "pe_ratio": "pe",
    "pb_ratio": "pb",
    "dividend_yield": "divYield",
    "fifty_two_week_high": "high52",
    "fifty_two_week_low": "low52",
    "net_profit": "netProfit",
    "reserves": "reserves",
    "total_equity": "equity",
    "book_value": "bookValue",
    "profit_growth_percentage": "profitGrowth",
    "latest_roe": "roe",
    "latest_roa": "roa",
    "latest_npl_ratio": "npl",
    "latest_capital_adequacy_ratio": "car",
    "latest_net_interest_margin": "nim",
    "latest_cost_of_funds": "costOfFunds",
    "latest_cd_ratio": "cdRatio",
    "latest_base_rate": "baseRate",
    "latest_interest_spread_rate": "spread",
    "latest_electricity_sales": "electricitySales",
    "latest_net_premium": "netPremium",
    "latest_claims_paid": "claimsPaid",
}


def get_rich(force: bool = False) -> tuple[dict[str, dict], dict[str, dict], str | None]:
    out: dict[str, dict] = {}
    stats: dict[str, dict] = {}
    stamp = None
    for slug, label in SECTORS:
        if slug not in RICH_SECTORS:
            continue
        html = cached(
            f"https://nepseportfoliotracker.app/reports/{slug}",
            f"report_{slug}.html",
            0.05 if force else 1,
        )
        if not html:
            continue
        m = re.search(r"window\.__REACT_QUERY_STATE__\s*=\s*(\{.*?\});?\s*</script>", html, re.S)
        if not m:
            continue
        try:
            payload = json.loads(m.group(1))["queries"][0]["state"]["data"]
        except Exception:
            continue
        rows = payload.get("companies") or payload.get("banks") or []
        agg = payload.get("aggregates") or {}
        stats[label] = {
            "count": payload.get("total_companies") or len(rows),
            "marketCap": num(agg.get("total_market_cap")),
            "avgPe": num(agg.get("avg_pe_ratio")),
            "avgEps": num(agg.get("avg_eps")),
        }
        if payload.get("updated_at"):
            stamp = payload["updated_at"]
        for row in rows:
            symbol = clean(row.get("symbol"))
            if not symbol:
                continue
            item = {"symbol": symbol, "name": clean(row.get("company_name")) or symbol, "sector": label}
            for src, dst in FIELD_MAP.items():
                item[dst] = num(row.get(src))
            item["fiscalYear"] = clean(row.get("fiscal_year"))
            item["quarter"] = clean(row.get("quarter"))
            item["period"] = clean(row.get("latest_financial_period"))
            item["fundamentalsSource"] = "nepsetracker"
            out[symbol] = item
        print(f"  + {label} fundamentals: {len(rows)}")
    return out, stats, stamp


# --------------------------------------------------------------------------- #
# 3. yonepse financial fallback
# --------------------------------------------------------------------------- #
def get_financials() -> dict[str, dict]:
    body = cached(
        "https://raw.githubusercontent.com/Shubhamnpk/yonepse/main/data/company/financials.json",
        "financials.json",
        12,
    )
    if not body:
        return {}
    try:
        rows = json.loads(body)
    except Exception:
        return {}
    out = {}
    for company in rows:
        symbol = company.get("symbol")
        reports = company.get("reports") or []
        if not symbol or not reports:
            continue

        def submitted(rep):
            docs = rep.get("documents") or []
            best = ""
            for d in docs:
                if isinstance(d, dict) and d.get("submitted_date"):
                    best = max(best, d["submitted_date"])
            return best

        annual = [
            r
            for r in reports
            if r.get("type") == "Annual Report"
            or str(r.get("quarter", "")).lower() == "fourth quarter"
        ]
        pool = annual or reports
        latest = max(pool, key=submitted)
        basis = "annual" if annual else "quarterly"
        out[symbol] = {
            "eps": num(latest.get("eps")),
            "bookValue": num(latest.get("net_worth_per_share")),
            "profit": num(latest.get("profit")),
            "paidUp": num(latest.get("paid_up_capital")),
            "basis": basis,
            "period": f"{latest.get('quarter') or 'Annual'} {latest.get('fy_nepali') or latest.get('fy')}",
            "submitted": submitted(latest),
        }
    return out


# --------------------------------------------------------------------------- #
# 4. index history
# --------------------------------------------------------------------------- #
def month_range(start: str, end: str) -> list[str]:
    y, m = map(int, start.split("-"))
    ey, em = map(int, end.split("-"))
    out = []
    while (y, m) <= (ey, em):
        out.append(f"{y:04d}-{m:02d}")
        m += 1
        if m > 12:
            m, y = 1, y + 1
    return out


def get_index_history() -> dict:
    today = date.today()
    months = month_range(START_MONTH, f"{today.year}-{today.month:02d}")
    dates, closes, turnovers = [], [], []
    sector_series: dict[str, list[list]] = {}

    for idx, month in enumerate(months, 1):
        body = cached(
            "https://raw.githubusercontent.com/Shubhamnpk/yonepse/main/"
            f"data/indices/monthly/{month}.json",
            f"idx_{month}.json",
            6,
        )
        if not body:
            continue
        try:
            blob = json.loads(body)
        except Exception:
            continue
        md = blob.get("dates") or []
        series = blob.get("series") or {}
        cols = blob.get("columns") or []

        def col(name, default):
            return cols.index(name) if name in cols else default

        c_close = col("close", 1)
        c_turn = col("turnover", 5)

        for row in series.get("NEPSE") or []:
            if len(row) <= c_close:
                continue
            try:
                d = md[int(row[0])]
            except Exception:
                continue
            dates.append(d)
            close_val = float(row[c_close])
            if close_val <= 0:
                dates.pop()
                continue
            closes.append(round(close_val, 2))
            turnovers.append(round(num(row[c_turn], 0.0) if len(row) > c_turn else 0.0))

        for label, code in SECTOR_INDEX.items():
            for row in series.get(code) or []:
                if len(row) <= c_close:
                    continue
                try:
                    d = md[int(row[0])]
                except Exception:
                    continue
                val = float(row[c_close])
                if val <= 0:
                    continue
                sector_series.setdefault(label, []).append([d, round(val, 2)])

        if idx % 18 == 0:
            print(f"  · index {idx}/{len(months)}", flush=True)

    pairs = sorted(zip(dates, closes, turnovers))
    seen = set()
    dd, cc, tt = [], [], []
    for d, c, t in pairs:
        if d in seen:
            continue
        seen.add(d)
        dd.append(d)
        cc.append(c)
        tt.append(t)

    sectors = {}
    for label, rows in sector_series.items():
        dedup = {}
        for d, v in rows:
            dedup[d] = v
        sectors[label] = [[d, dedup[d]] for d in sorted(dedup)]

    return {"dates": dd, "close": cc, "turnover": tt, "sectors": sectors}


# --------------------------------------------------------------------------- #
# 5. per-stock monthly closes (yonepse daily LTP, month-end)
# --------------------------------------------------------------------------- #
def months_back(n: int) -> list[str]:
    today = date.today()
    y, m = today.year, today.month
    out = []
    for _ in range(n):
        out.append(f"{y:04d}-{m:02d}")
        m -= 1
        if m == 0:
            m = 12
            y -= 1
    return list(reversed(out))


def get_month_close(month: str, max_age: float = 24) -> dict[str, float]:
    body = cached(
        "https://raw.githubusercontent.com/Shubhamnpk/yonepse/main/"
        f"data/ltp/monthly/{month}.json",
        f"ltp_{month}.json",
        max_age,
    )
    if not body:
        return {}
    try:
        blob = json.loads(body)
    except Exception:
        return {}
    cols = blob.get("columns") or []
    series = blob.get("series") or {}
    c_ltp = cols.index("ltp") if "ltp" in cols else 1
    out = {}
    for symbol, rows in series.items():
        close = None
        for row in rows:
            if len(row) > c_ltp and num(row[c_ltp], 0) > 0:
                close = float(row[c_ltp])
        if close:
            out[symbol] = round(close, 2)
    return out


def rebuild_monthly(full: bool) -> dict:
    """Keep 61 aligned month-end closes per symbol. In update mode only the
    last two months are refetched; everything else comes from data/monthly.json."""
    labels = months_back(61)
    store = {} if full else load_json("monthly.json", {})
    raw: dict[str, dict[str, float]] = {}
    if store.get("months") and store.get("series"):
        for symbol, arr in store["series"].items():
            raw[symbol] = {m: c for m, c in zip(store["months"], arr) if c}

    have = set(store.get("months") or [])
    fetch_months = [m for m in labels if full or m not in have or m >= labels[-2]]
    fetch_months = sorted(set(fetch_months))

    for i, month in enumerate(fetch_months, 1):
        closes = get_month_close(month, 48 if full else 6)
        for symbol, close in closes.items():
            raw.setdefault(symbol, {})[month] = close
        if i % 12 == 0 or i == len(fetch_months):
            print(f"  · monthly closes {i}/{len(fetch_months)}", flush=True)

    series = {}
    for symbol, mmap in raw.items():
        vals = []
        last = None
        count = 0
        for month in labels:
            if month in mmap:
                last = mmap[month]
                count += 1
            vals.append(last)
        first = next((v for v in vals if v), None)
        if first is None or count < 6:
            continue
        vals = [v if v else first for v in vals]
        series[symbol] = [round(v, 2) for v in vals]

    out = {"months": labels, "series": series}
    (DATA / "monthly.json").write_text(json.dumps(out, separators=(",", ":")), encoding="utf-8")
    return out


def momentum_from(closes: list[float]) -> dict:
    def ret(k):
        if len(closes) <= k:
            return None
        base = closes[-1 - k]
        if not base:
            return None
        return round((closes[-1] / base - 1) * 100, 2)

    return {
        "m1": ret(1),
        "m3": ret(3),
        "m6": ret(6),
        "m12": ret(12),
        "m24": ret(24),
    }


def daily_momentum(full: bool) -> dict[str, dict]:
    """Trailing trading-day returns (21/63/126/252) from the last 13 months of
    daily closes. Month-end data alone would turn “1M” into month-to-date."""
    months = months_back(15)
    raw: dict[str, dict[str, float]] = {}
    all_dates: set[str] = set()

    for i, month in enumerate(months, 1):
        body = cached(
            "https://raw.githubusercontent.com/Shubhamnpk/yonepse/main/"
            f"data/ltp/monthly/{month}.json",
            f"ltp_{month}.json",
            48 if full else 6,
        )
        if not body:
            continue
        try:
            blob = json.loads(body)
        except Exception:
            continue
        dates = blob.get("dates") or []
        cols = blob.get("columns") or []
        c_ltp = cols.index("ltp") if "ltp" in cols else 1
        for symbol, rows in (blob.get("series") or {}).items():
            bucket = raw.setdefault(symbol, {})
            for row in rows:
                if len(row) <= c_ltp:
                    continue
                di = int(row[0]) if isinstance(row[0], (int, float)) else -1
                close = num(row[c_ltp], 0)
                if 0 <= di < len(dates) and close > 0:
                    bucket[dates[di]] = float(close)
                    all_dates.add(dates[di])
        if i % 6 == 0 or i == len(months):
            print(f"  · daily momentum {i}/{len(months)}", flush=True)

    dates = sorted(all_dates)[-300:]
    out = {}
    for symbol, bucket in raw.items():
        vals = []
        last = None
        for dt in dates:
            if dt in bucket:
                last = bucket[dt]
            vals.append(last)
        first = next((v for v in vals if v), None)
        if first is None:
            continue
        vals = [v if v else first for v in vals]

        def ret(k):
            if len(vals) <= k:
                return None
            base = vals[-1 - k]
            return round((vals[-1] / base - 1) * 100, 2) if base else None

        window = [v for v in vals[-252:] if v]
        out[symbol] = {
            "m1": ret(21),
            "m3": ret(63),
            "m6": ret(126),
            "m12": ret(252),
            "high52": round(max(window), 2) if window else None,
            "low52": round(min(window), 2) if window else None,
        }
    return out


# --------------------------------------------------------------------------- #
# assemble
# --------------------------------------------------------------------------- #
def load_json(name: str, default):
    path = DATA / name
    if path.exists():
        try:
            return json.loads(path.read_text(encoding="utf-8"))
        except Exception:
            pass
    return default


def build(full: bool) -> None:
    print("-> universe")
    universe = get_universe(force=full)
    names = get_names()
    for symbol, entry in universe.items():
        entry["name"] = names.get(symbol) or entry["symbol"]
    print(f"   {len(universe)} symbols")

    print("-> rich fundamentals")
    rich, sector_stats, stamp = get_rich(force=full)

    # rich reports can include names missing from a stale sector page
    for symbol, r in rich.items():
        entry = universe.setdefault(
            symbol, {"symbol": symbol, "sector": r.get("sector"), "name": r.get("name")}
        )
        entry.setdefault("name", r.get("name"))

    print("-> financial fallback")
    financials = get_financials()

    print("-> monthly closes")
    monthly = rebuild_monthly(full=full)
    months = monthly.get("months") or []

    print("-> momentum (trailing trading days)")
    daily_mom = daily_momentum(full=full)

    print("-> index history")
    index = get_index_history()

    stocks = []
    for symbol, entry in universe.items():
        r = rich.get(symbol, {})
        f = financials.get(symbol, {})
        closes = (monthly.get("series") or {}).get(symbol) or []
        fallback = momentum_from(closes) if closes else {}
        daily = daily_mom.get(symbol) or {}
        m = dict(daily)
        if m:
            m["m24"] = fallback.get("m24")
        else:
            m = fallback

        record = {
            "symbol": symbol,
            "name": r.get("name") or entry.get("name") or symbol,
            "sector": r.get("sector") or entry.get("sector"),
            "price": r.get("price") or entry.get("price"),
            "changePct": r.get("changePct") if r.get("changePct") is not None else entry.get("changePct"),
            "marketCap": r.get("marketCap") or entry.get("marketCap"),
            "high52": r.get("high52") or daily.get("high52"),
            "low52": r.get("low52") or daily.get("low52"),
            "eps": r.get("eps") if r.get("eps") is not None else f.get("eps"),
            "pe": r.get("pe"),
            "pb": r.get("pb"),
            "divYield": r.get("divYield"),
            "roe": r.get("roe"),
            "npl": r.get("npl"),
            "car": r.get("car"),
            "nim": r.get("nim"),
            "profitGrowth": r.get("profitGrowth"),
            "netProfit": r.get("netProfit") or f.get("profit"),
            "bookValue": r.get("bookValue") if r.get("bookValue") is not None else f.get("bookValue"),
            "paidUp": r.get("paidUp") or f.get("paidUp"),
            "period": r.get("period") or f.get("period"),
            "m1": m.get("m1"),
            "m3": m.get("m3"),
            "m6": m.get("m6"),
            "m12": m.get("m12"),
            "m24": m.get("m24"),
            "monthlyCloses": closes,
        }

        # derive what we can
        pe, eps, price, book = record["pe"], record["eps"], record["price"], record["bookValue"]
        annual_fallback = f.get("basis") == "annual" or r.get("fundamentalsSource") == "nepsetracker"
        if not pe and eps and eps > 0 and price and annual_fallback:
            pe = round(price / eps, 2)
        if record["pb"] is None and book and book > 0 and price:
            record["pb"] = round(price / book, 2)
        if record["pe"] is None:
            record["pe"] = pe
        record["epsBasis"] = "annual" if annual_fallback else ("quarterly" if eps is not None else None)
        record["earningsYield"] = round(100 / record["pe"], 2) if record["pe"] and record["pe"] > 0 else None

        if price and record["high52"] and record["low52"] and record["high52"] > record["low52"]:
            record["rangePos"] = round((price - record["low52"]) / (record["high52"] - record["low52"]) * 100, 1)

        flags = []
        if not price:
            flags.append("no-price")
        if record["pe"] and record["pe"] > 80:
            flags.append("very-expensive")
        if record["eps"] is not None and record["eps"] <= 0:
            flags.append("loss-making")
        if record["npl"] and record["npl"] > 4:
            flags.append("high-npl")
        if record["m1"] and record["m1"] > 20:
            flags.append("spike")
        if record["sector"] == "Mutual Fund":
            flags.append("fund")
        if (record["marketCap"] or 0) < 2_000_000_000:
            flags.append("small-cap")
        record["flags"] = flags

        stocks.append(record)

    stocks.sort(key=lambda s: s.get("marketCap") or 0, reverse=True)

    snapshot = {
        "meta": {
            "generatedAt": datetime.utcnow().isoformat(timespec="seconds") + "Z",
            "asOf": index["dates"][-1] if index["dates"] else None,
            "reportStamp": stamp,
            "currency": "NPR",
            "counts": {"stocks": len(stocks), "indexDays": len(index["dates"])},
        },
        "index": index,
        "months": months,
        "sectorStats": sector_stats,
        "stocks": stocks,
        "macro": load_json("macro.json", {"items": []}),
        "seasonality": load_json("seasonality.json", {}),
        "methodology": load_json("methodology.json", {}),
    }

    out = DATA / "snapshot.json"
    out.write_text(json.dumps(snapshot, separators=(",", ":")), encoding="utf-8")
    print(
        f"OK {out} ({out.stat().st_size/1024:.0f} KB) "
        f"- {len(stocks)} stocks, {len(index['dates'])} index days"
    )


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--full", action="store_true")
    parser.add_argument("--update", action="store_true")
    args = parser.parse_args()
    build(full=args.full or not args.update)


if __name__ == "__main__":
    main()
