import json
from collections import Counter
from pathlib import Path

p = Path(__file__).resolve().parent.parent / "data" / "snapshot.json"
s = json.loads(p.read_text(encoding="utf-8"))
st = s["stocks"]

print("meta:", s["meta"])
print("sectors:", Counter(x["sector"] for x in st).most_common())
for field in ["price", "marketCap", "pe", "pb", "eps", "divYield", "high52", "m1", "m3", "m12", "roe", "npl"]:
    print(f"{field:10s} {sum(1 for x in st if x.get(field) is not None):4d}")
print("index first/last:", s["index"]["dates"][0], s["index"]["close"][0], "->", s["index"]["dates"][-1], s["index"]["close"][-1])
print("index rows:", len(s["index"]["dates"]))
print("months:", len(s.get("months") or []), (s.get("months") or ["?", "?"])[0], "->", (s.get("months") or ["?", "?"])[-1])
print("stocks with 61 month-end closes:", sum(1 for x in st if len(x.get("monthlyCloses") or []) == 61))

print("\nknown symbols:")
for sym in ["NABIL", "GBIME", "ADBL", "SHIVM", "HDL", "NTC", "UPPER", "SIPD", "NLIC", "SAHAS", "PHCL", "CHCL"]:
    row = next((x for x in st if x["symbol"] == sym), None)
    if not row:
        print(sym, "MISSING")
        continue
    print(
        f"{sym:7s} {row['sector'][:20]:20s} px={row['price']} pe={row['pe']} pb={row['pb']} "
        f"eps={row['eps']} dy={row['divYield']} roe={row['roe']} npl={row['npl']} "
        f"m1={row['m1']} m3={row['m3']} m12={row['m12']} cap={row['marketCap']}"
    )

print("\nno price sample:", [x["symbol"] for x in st if not x.get("price")][:20])
print("top 10 cap:", [(x["symbol"], round((x["marketCap"] or 0) / 1e9, 1)) for x in st[:10]])
