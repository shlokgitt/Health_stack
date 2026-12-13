"""
Simulated Federated Learning (FedAvg)

This script demonstrates the privacy-preserving architecture described in the project.
Instead of centralizing all PHC data, we simulate distributing the training across
different districts. Each district trains a local model on its own data, and only
the model weights (coefficients) are sent to a central server for Secure Aggregation (FedAvg).
"""

import os
import pandas as pd
import numpy as np
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error
from sklearn.preprocessing import StandardScaler

DATA_DIR = os.path.join(os.path.dirname(__file__), "..", "..", "data")

def load_data():
    consumption = pd.read_csv(os.path.join(DATA_DIR, "consumption.csv"), parse_dates=["date"])
    phcs = pd.read_csv(os.path.join(DATA_DIR, "phcs.csv"))

    # Merge to get district info
    df = consumption.merge(phcs[["phc_id", "district"]], on="phc_id", how="left")

    # Basic features for the simulation
    df["day_of_week"] = df["date"].dt.dayofweek
    df["day_of_year"] = df["date"].dt.dayofyear

    df["consumption_7d_avg"] = (
        df.groupby(["phc_id", "medicine_id"])["quantity_used"]
        .transform(lambda s: s.shift(1).rolling(7, min_periods=1).mean())
    ).fillna(df["quantity_used"])

    return df

def simulate_fl():
    print("=" * 60)
    print("STARTING FEDERATED LEARNING SIMULATION (FedAvg)")
    print("=" * 60)

    df = load_data()
    districts = df["district"].dropna().unique()

    print(f"Found {len(districts)} districts (nodes) for decentralized training.\n")

    local_weights = []
    local_biases = []
    local_maes = []

    features = ["day_of_week", "day_of_year", "consumption_7d_avg"]

    # Simulate Local Training Phase
    for district in districts:
        district_data = df[df["district"] == district]

        X = district_data[features]
        y = district_data["quantity_used"]

        # In a real FL setup, scaling happens locally or via global stats.
        scaler = StandardScaler()
        X_scaled = scaler.fit_transform(X)

        # Train local model
        model = Ridge(alpha=1.0)
        model.fit(X_scaled, y)

        preds = model.predict(X_scaled)
        mae = mean_absolute_error(y, preds)

        local_weights.append(model.coef_)
        local_biases.append(model.intercept_)
        local_maes.append(mae)

        print(f"[Node: {district}] Trained local model. MAE: {mae:.2f}. Transmitting weights...")

    # Simulate Secure Aggregation Phase (FedAvg)
    print("\nAggregating weights on central server (Secure Aggregation)...")

    global_weights = np.mean(local_weights, axis=0)
    global_bias = np.mean(local_biases)

    print(f"Global model updated. Global Weights: {np.round(global_weights, 3)}")

    # Evaluate Global Model across all data
    X_global = StandardScaler().fit_transform(df[features])
    y_global = df["quantity_used"]

    global_model = Ridge(alpha=1.0)
    global_model.coef_ = global_weights
    global_model.intercept_ = global_bias

    global_preds = global_model.predict(X_global)
    global_mae = mean_absolute_error(y_global, global_preds)

    print("\n" + "=" * 60)
    print(f"FEDERATED TRAINING COMPLETE")
    print(f"Global Model MAE: {global_mae:.2f}")
    print(f"Privacy impact: 0 raw patient/inventory records transmitted centrally.")
    print("=" * 60)

if __name__ == "__main__":
    simulate_fl()
