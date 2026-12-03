import json
from pathlib import Path
import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import GroupKFold
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from xgboost import XGBRegressor


def parse_stops(val: object) -> int:
    s = str(val).strip().lower()
    if s.startswith("zero") or s.startswith("non"):
        return 0
    if s.startswith("one") or s.startswith("1"):
        return 1
    if s.startswith("two") or s.startswith("2"):
        return 2
    digits = "".join(ch for ch in s if ch.isdigit())
    return int(digits) if digits else 1


def find_dataset_csv(data_dir: Path) -> Path:
    csv_files = [p for p in data_dir.glob("*.csv") if p.name != "disruption_risk.csv"]
    for p in csv_files:
        if "clean" in p.name.lower():
            return p
    return max(csv_files, key=lambda p: p.stat().st_size)


def eval_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> dict:
    mae = float(mean_absolute_error(y_true, y_pred))
    rmse = float(np.sqrt(mean_squared_error(y_true, y_pred)))
    r2 = float(r2_score(y_true, y_pred))
    return {"mae": round(mae, 2), "rmse": round(rmse, 2), "r2": round(r2, 4)}


def main() -> None:
    root_dir = Path(__file__).resolve().parent.parent
    data_dir = root_dir / "data"
    ml_dir = root_dir / "ml"
    csv_path = find_dataset_csv(data_dir)

    df = pd.read_csv(csv_path)
    if "Unnamed: 0" in df.columns:
        df = df.drop(columns=["Unnamed: 0"])

    df["stops_num"] = df["stops"].apply(parse_stops)
    df["duration"] = pd.to_numeric(df["duration"], errors="coerce").fillna(2.0)
    df["days_left"] = pd.to_numeric(df["days_left"], errors="coerce").fillna(15).astype(int)
    df["price"] = pd.to_numeric(df["price"], errors="coerce")
    df = df.dropna(subset=["price", "airline", "source_city", "destination_city", "class"]).copy()

    df["route"] = df["source_city"].astype(str) + "->" + df["destination_city"].astype(str)
    groups = df["airline"].astype(str) + "|" + df["route"]

    cat_cols = ["airline", "source_city", "destination_city", "departure_time", "arrival_time", "class"]
    num_cols = ["stops_num", "duration", "days_left"]
    feature_cols = cat_cols + num_cols

    X = df[feature_cols]
    y = df["price"].to_numpy(dtype=float)

    gkf = GroupKFold(n_splits=5)

    models_spec = {
        "Ridge (Baseline)": lambda: Ridge(alpha=10.0),
        "RandomForest": lambda: RandomForestRegressor(
            n_estimators=60,
            max_depth=14,
            min_samples_leaf=5,
            n_jobs=-1,
            random_state=42,
        ),
        "XGBoost": lambda: XGBRegressor(
            n_estimators=180,
            max_depth=7,
            learning_rate=0.1,
            subsample=0.8,
            colsample_bytree=0.8,
            n_jobs=-1,
            random_state=42,
            verbosity=0,
        ),
    }

    comparison = []
    for name, ctor in models_spec.items():
        oof_preds = np.zeros(len(df), dtype=float)
        for train_idx, val_idx in gkf.split(X, y, groups=groups):
            preprocessor = ColumnTransformer(
                transformers=[
                    ("cat", OneHotEncoder(handle_unknown="ignore"), cat_cols),
                    ("num", StandardScaler(), num_cols),
                ]
            )
            pipe = Pipeline([("prep", preprocessor), ("model", ctor())])
            pipe.fit(X.iloc[train_idx], y[train_idx])
            oof_preds[val_idx] = pipe.predict(X.iloc[val_idx])

        m = eval_metrics(y, oof_preds)
        comparison.append({"model": name, **m})
        print(f"{name:18s} -> MAE: Rs.{m['mae']} | RMSE: Rs.{m['rmse']} | R2: {m['r2']}")

    # Fit final XGBoost pipeline on full dataset for serving
    final_prep = ColumnTransformer(
        transformers=[
            ("cat", OneHotEncoder(handle_unknown="ignore"), cat_cols),
            ("num", StandardScaler(), num_cols),
        ]
    )
    X_proc = final_prep.fit_transform(X)
    xgb_model = XGBRegressor(
        n_estimators=180,
        max_depth=7,
        learning_rate=0.1,
        subsample=0.8,
        colsample_bytree=0.8,
        n_jobs=-1,
        random_state=42,
        verbosity=0,
    )
    xgb_model.fit(X_proc, y)

    ohe_names = list(final_prep.named_transformers_["cat"].get_feature_names_out(cat_cols))
    all_feat_names = ohe_names + num_cols
    importances = xgb_model.feature_importances_

    # Aggregate importance back to original feature groups for clear UI display
    agg_imp = {col: 0.0 for col in feature_cols}
    for feat_name, imp in zip(all_feat_names, importances):
        matched = False
        for col in feature_cols:
            if feat_name == col or feat_name.startswith(col + "_"):
                agg_imp[col] += float(imp)
                matched = True
                break
        if not matched:
            agg_imp["days_left"] += float(imp)

    total_imp = sum(agg_imp.values()) or 1.0
    feature_importance = [
        {"feature": k, "importance": round(v / total_imp, 4)}
        for k, v in sorted(agg_imp.items(), key=lambda item: item[1], reverse=True)
    ]

    bundle = {
        "preprocessor": final_prep,
        "model": xgb_model,
        "feature_cols": feature_cols,
        "data_nature": "Trained on 2022 EaseMyTrip snapshot (days_left simulation); Illustrative disruption risk",
    }
    joblib.dump(bundle, ml_dir / "fare_model.joblib")

    metrics_payload = {
        "validation_strategy": "5-Fold GroupKFold by Airline + Route (prevents route/airline leakage)",
        "dataset_note": "2022 EaseMyTrip snapshot (~300k rows) with days_left instead of calendar dates; results may be more modest than ungrouped random splits.",
        "models": comparison,
        "feature_importance": feature_importance,
    }
    with open(ml_dir / "model_metrics.json", "w", encoding="utf-8") as f:
        json.dump(metrics_payload, f, indent=2)

    print(f"\nSaved model: {ml_dir / 'fare_model.joblib'}")
    print(f"Saved metrics: {ml_dir / 'model_metrics.json'}")


if __name__ == "__main__":
    main()
