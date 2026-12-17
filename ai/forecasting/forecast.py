"""
Medicine demand forecasting.

Trains an XGBoost regressor on consumption.csv + patient_visits.csv to predict
daily medicine consumption per PHC per medicine, then rolls it forward over a
short horizon (default 7 days) to estimate expected daily demand.

Honest evaluation: the model is validated on the LAST 30 DAYS (chronological
split, no leakage) and compared with a naive 7-day-average baseline.

Run directly to retrain:
    python forecast.py
"""

import os
from functools import lru_cache

import joblib
import numpy as np
import pandas as pd
from sklearn.metrics import mean_absolute_error
from xgboost import XGBRegressor

DATA_DIR = os.path.join(os.path.dirname(__file__), "..", "..", "data")
MODEL_PATH = os.path.join(os.path.dirname(__file__), "xgboost_model.pkl")

FEATURES = ["patient_count", "day_of_week", "day_of_year",
            "consumption_7d_avg", "phc_code", "medicine_code"]
HORIZON_DAYS = 7
TEST_DAYS = 30


def _load_frames():
    consumption = pd.read_csv(os.path.join(DATA_DIR, "consumption.csv"), parse_dates=["date"])
    visits = pd.read_csv(os.path.join(DATA_DIR, "patient_visits.csv"), parse_dates=["date"])
    return consumption, visits


def build_features():
    consumption, visits = _load_frames()
    df = consumption.merge(visits, on=["date", "phc_id"], how="left")
    df = df.sort_values(["phc_id", "medicine_id", "date"]).reset_index(drop=True)

    df["day_of_week"] = df["date"].dt.dayofweek
    df["day_of_year"] = df["date"].dt.dayofyear
    df["consumption_7d_avg"] = (
        df.groupby(["phc_id", "medicine_id"])["quantity_used"]
        .transform(lambda s: s.shift(1).rolling(7, min_periods=1).mean())
    )
    df["consumption_7d_avg"] = df["consumption_7d_avg"].fillna(df["quantity_used"])

    # Stable numeric codes (PHC012 -> 12). The old category codes changed
    # whenever the data changed, which silently broke a saved model.
    df["phc_code"] = df["phc_id"].str[3:].astype(int)
    df["medicine_code"] = df["medicine_id"].str[3:].astype(int)
    return df


def _new_model():
    return XGBRegressor(n_estimators=200, max_depth=5, learning_rate=0.1, random_state=42)


def train():
    df = build_features()
    cutoff = df["date"].max() - pd.Timedelta(days=TEST_DAYS)
    train_df, test_df = df[df["date"] <= cutoff], df[df["date"] > cutoff]

    model = _new_model().fit(train_df[FEATURES], train_df["quantity_used"])
    preds = model.predict(test_df[FEATURES])

    mae = mean_absolute_error(test_df["quantity_used"], preds)
    naive = mean_absolute_error(test_df["quantity_used"], test_df["consumption_7d_avg"])
    print(f"Holdout = last {TEST_DAYS} days (chronological split)")
    print(f"  XGBoost MAE (next-day, uses same-day footfall): {mae:.2f}")
    print(f"  Naive 7-day-average baseline MAE:               {naive:.2f}")
    print(f"  Mean daily demand in holdout:                   {test_df['quantity_used'].mean():.1f}")

    # Refit on all data for serving
    final = _new_model().fit(df[FEATURES], df["quantity_used"])
    joblib.dump(final, MODEL_PATH)
    print(f"Model saved to {MODEL_PATH}")
    _all_forecasts.cache_clear()
    return final


def _model():
    if not os.path.exists(MODEL_PATH):
        train()
    return joblib.load(MODEL_PATH)


@lru_cache(maxsize=1)
def _all_forecasts():
    """
    Expected daily demand for every PHC x medicine over the next HORIZON_DAYS.

    Future footfall is unknown, so each future day uses that PHC's average
    footfall for the same weekday over the last 8 weeks. Predictions are
    rolled forward (each prediction feeds the next day's 7-day average).
    """
    model = _model()
    df = build_features()
    consumption, visits = _load_frames()
    as_of = df["date"].max()

    recent = visits[visits["date"] > as_of - pd.Timedelta(days=56)].copy()
    recent["dow"] = recent["date"].dt.dayofweek
    footfall = recent.groupby(["phc_id", "dow"])["patient_count"].mean()
    phc_mean_footfall = recent.groupby("phc_id")["patient_count"].mean()

    series = []
    for (phc, med), g in df.groupby(["phc_id", "medicine_id"]):
        q = g["quantity_used"].values
        series.append({
            "phc_id": phc, "medicine_id": med,
            "last7": list(q[-7:]),
            "avg_30d": float(q[-30:].mean()),
            "preds": [],
        })

    for step in range(1, HORIZON_DAYS + 1):
        day = as_of + pd.Timedelta(days=step)
        rows = []
        for s in series:
            ff = footfall.get((s["phc_id"], day.dayofweek), phc_mean_footfall[s["phc_id"]])
            rows.append({
                "patient_count": ff,
                "day_of_week": day.dayofweek,
                "day_of_year": day.dayofyear,
                "consumption_7d_avg": float(np.mean(s["last7"][-7:])),
                "phc_code": int(s["phc_id"][3:]),
                "medicine_code": int(s["medicine_id"][3:]),
            })
        preds = np.clip(model.predict(pd.DataFrame(rows)[FEATURES]), 0, None)
        for s, p in zip(series, preds):
            s["preds"].append(float(p))
            s["last7"].append(float(p))

    results = []
    for s in series:
        results.append({
            "phc_id": s["phc_id"],
            "medicine_id": s["medicine_id"],
            "forecast_daily_demand": round(float(np.mean(s["preds"])), 2),
            "forecast_7_days": round(float(np.sum(s["preds"])), 1),
            "avg_30d": round(s["avg_30d"], 2),
            "horizon_days": HORIZON_DAYS,
            "as_of_date": str(as_of.date()),
        })
    return results


def forecast_all():
    return {"forecasts": _all_forecasts()}


def predict_demand(phc_id: str):
    """Per-PHC view (kept for the existing /forecasts/{phc_id} endpoint)."""
    rows = [r for r in _all_forecasts() if r["phc_id"] == phc_id]
    if not rows:
        return {"error": f"No data found for PHC: {phc_id}"}
    return {
        "phc_id": phc_id,
        "forecasts": [{
            "medicine_id": r["medicine_id"],
            "forecasted_daily_demand": r["forecast_daily_demand"],
            "forecast_7_days": r["forecast_7_days"],
            "avg_30d": r["avg_30d"],
        } for r in rows],
    }


if __name__ == "__main__":
    train()