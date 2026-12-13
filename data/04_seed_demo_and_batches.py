"""
Step 4: Seed the demo scenario and generate expiry batches.

Run AFTER 03_generate_timeseries.py (from the /data folder):
    python 04_seed_demo_and_batches.py

Idempotent: safe to re-run (overrides are absolute, RNG is seeded).
The data is synthetic. Shelf lives below are illustrative.
"""

import numpy as np
import pandas as pd
from datetime import timedelta

rng = np.random.default_rng(11)

consumption = pd.read_csv("consumption.csv", parse_dates=["date"])
inventory = pd.read_csv("inventory.csv", parse_dates=["date"])

as_of = inventory["date"].max()
print(f"As-of date (latest data): {as_of.date()}")

# Average daily use over the 30 days up to the as-of date
recent = consumption[consumption["date"] > as_of - timedelta(days=30)]
avg30 = recent.groupby(["phc_id", "medicine_id"])["quantity_used"].mean()

# 1. Demo scenario: (phc, medicine) -> days of cover
SCENARIO_DAYS_OF_COVER = {
    # Amoxicillin (Medicine X)
    ("PHC001", "MED003"): 4.0,    # about to run out
    ("PHC003", "MED003"): 45.0,   # surplus
    ("PHC004", "MED003"): 12.0,   # moderate
    # ORS (Medicine Y)
    ("PHC001", "MED002"): 40.0,   # surplus
    ("PHC003", "MED002"): 4.5,    # about to run out
    ("PHC004", "MED002"): 11.0,   # moderate
    # Paracetamol (Medicine Z)
    ("PHC001", "MED001"): 10.0,   # lowish
    ("PHC003", "MED001"): 9.0,    # lowish
    ("PHC004", "MED001"): 50.0,   # surplus
    # Extra over-stocked row so the Expiry page has a MEDIUM-risk example
    ("PHC002", "MED004"): 150.0,  # Insulin, far more than demand needs
}

# Batch layout for scenario rows: list of (share of stock, days to expiry)
SCENARIO_BATCHES = {
    ("PHC001", "MED003"): [(1.0, 150)],
    ("PHC003", "MED003"): [(0.40, 12), (0.35, 120), (0.25, 300)],  # 40% near expiry
    ("PHC004", "MED003"): [(1.0, 200)],
    ("PHC003", "MED002"): [(1.0, 180)],
    ("PHC004", "MED002"): [(1.0, 150)],
    ("PHC001", "MED001"): [(1.0, 160)],
    ("PHC003", "MED001"): [(1.0, 160)],
    ("PHC004", "MED001"): [(0.45, 14), (0.55, 400)],   # HIGH
    ("PHC001", "MED002"): [(0.80, 25), (0.20, 200)],   # HIGH
    ("PHC002", "MED004"): [(0.60, 75), (0.40, 220)],   # MEDIUM
    ("PHC002", "MED007"): [(0.10, -10), (0.90, 200)],  # EXPIRED
}

is_latest = inventory["date"] == as_of
for (phc, med), days in SCENARIO_DAYS_OF_COVER.items():
    row = is_latest & (inventory["phc_id"] == phc) & (inventory["medicine_id"] == med)
    if not row.any():
        raise SystemExit(f"Scenario row not found: {phc} {med}")
    stock = int(round(avg30[(phc, med)] * days))
    inventory.loc[row, "stock"] = stock
    inventory.loc[row, "maximum_stock"] = np.maximum(
        inventory.loc[row, "maximum_stock"], stock
    )

# 2. Expiry batches for every PHC x medicine on the as-of date
SHELF_LIFE_DAYS = {
    "MED001": 730, "MED002": 540, "MED003": 365, "MED004": 270, "MED005": 730,
    "MED006": 540, "MED007": 365, "MED008": 540, "MED009": 540, "MED010": 540,
}

latest = inventory[is_latest]
batch_rows = []

for _, r in latest.iterrows():
    phc, med, stock = r["phc_id"], r["medicine_id"], int(r["stock"])
    if stock <= 0:
        continue

    if (phc, med) in SCENARIO_BATCHES:
        layout = SCENARIO_BATCHES[(phc, med)]
    else:
        n = rng.choice([1, 2, 3], p=[0.25, 0.45, 0.30])
        shares = rng.dirichlet(np.ones(n))
        life = SHELF_LIFE_DAYS[med]
        days = np.sort(rng.integers(20, life, size=n))
        layout = list(zip(shares, days))

    # integer quantities that sum exactly to the stock
    qtys = [int(stock * share) for share, _ in layout]
    qtys[-1] += stock - sum(qtys)

    for k, ((_, d), q) in enumerate(zip(layout, qtys), start=1):
        if q <= 0:
            continue
        batch_rows.append({
            "phc_id": phc,
            "medicine_id": med,
            "batch_no": f"{med}-{phc[-3:]}-{k}",
            "quantity": q,
            "received_date": (as_of - timedelta(days=int(rng.integers(5, 60)))).date().isoformat(),
            "expiry_date": (as_of + timedelta(days=int(d))).date().isoformat(),
        })

batches = pd.DataFrame(batch_rows)

# Sanity check: batches must add up to the snapshot
check = batches.groupby(["phc_id", "medicine_id"])["quantity"].sum()
snap = latest.set_index(["phc_id", "medicine_id"])["stock"]
assert (check == snap.loc[check.index]).all(), "batch totals do not match stock"

batches.to_csv("inventory_batches.csv", index=False)
inventory["date"] = inventory["date"].dt.date.astype(str)
inventory.to_csv("inventory.csv", index=False)

print(f"Wrote inventory_batches.csv: {len(batches)} batches")
print(f"Updated inventory.csv: latest snapshot for {len(SCENARIO_DAYS_OF_COVER)} scenario rows")
for (phc, med), _ in SCENARIO_DAYS_OF_COVER.items():
    s = int(inventory[(inventory.date == str(as_of.date())) & (inventory.phc_id == phc)
                      & (inventory.medicine_id == med)]["stock"].iloc[0])
    print(f"  {phc} {med}: stock {s:5d}  use/day {avg30[(phc, med)]:5.1f}  "
          f"cover {s / avg30[(phc, med)]:5.1f} days")