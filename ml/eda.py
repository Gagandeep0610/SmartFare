from pathlib import Path
import numpy as np
import pandas as pd


def find_dataset_csv(data_dir: Path) -> Path:
    csv_files = [p for p in data_dir.glob("*.csv") if p.name != "disruption_risk.csv"]
    if not csv_files:
        raise FileNotFoundError(f"No flight CSV found in {data_dir}. Paste Clean_Dataset.csv there.")
    for p in csv_files:
        if "clean" in p.name.lower():
            return p
    return max(csv_files, key=lambda p: p.stat().st_size)


def create_illustrative_disruption_csv(df: pd.DataFrame, out_path: Path) -> None:
    rng = np.random.default_rng(42)
    airline_base_risk = {
        "AirAsia": 0.24,
        "GO FIRST": 0.34,
        "Indigo": 0.17,
        "SpiceJet": 0.29,
        "Air_India": 0.23,
        "Vistara": 0.15,
    }
    routes = df[["source_city", "destination_city"]].drop_duplicates().itertuples(index=False)
    airlines = sorted(df["airline"].dropna().unique())
    rows = []
    for src, dst in routes:
        route_key = f"{src}->{dst}"
        is_high_traffic = {src, dst} & {"Delhi", "Mumbai", "Bangalore"}
        route_adj = 0.03 if len(is_high_traffic) == 2 else 0.0
        for airline in airlines:
            base = airline_base_risk.get(airline, 0.22)
            jitter = float(rng.uniform(-0.04, 0.05))
            risk_score = float(np.clip(base + route_adj + jitter, 0.08, 0.55))
            avg_delay_mins = int(round(12 + risk_score * 75))
            cancel_rate_pct = round(risk_score * 8.5, 2)
            rows.append(
                {
                    "airline": airline,
                    "source_city": src,
                    "destination_city": dst,
                    "route": route_key,
                    "disruption_risk_score": round(risk_score, 3),
                    "avg_delay_mins_illustrative": avg_delay_mins,
                    "cancel_rate_pct_illustrative": cancel_rate_pct,
                    "data_nature": "Illustrative/Assumed - Replace with real DGCA data",
                }
            )
    pd.DataFrame(rows).to_csv(out_path, index=False)


def main() -> None:
    root_dir = Path(__file__).resolve().parent.parent
    data_dir = root_dir / "data"
    csv_path = find_dataset_csv(data_dir)
    print(f"=== SMARTFARE EDA REPORT (Dataset: {csv_path.name}) ===")
    df = pd.read_csv(csv_path)
    if "Unnamed: 0" in df.columns:
        df = df.drop(columns=["Unnamed: 0"])
    print(f"Rows: {len(df):,} | Columns: {list(df.columns)}")
    print("\nMissing values per column:")
    print(df.isna().sum())
    print("\nAirlines count:")
    print(df["airline"].value_counts())
    print("\nClass count:")
    print(df["class"].value_counts())
    print("\nStops count:")
    print(df["stops"].value_counts())
    unique_routes = df[["source_city", "destination_city"]].drop_duplicates()
    print(f"\nUnique source-destination pairs: {len(unique_routes)}")
    print(f"Unique flight codes: {df['flight'].nunique()}")
    print(f"days_left min={df['days_left'].min()}, max={df['days_left'].max()}")
    print(
        f"Price (INR): min={df['price'].min()}, median={df['price'].median():.0f}, "
        f"mean={df['price'].mean():.0f}, max={df['price'].max()}"
    )
    risk_csv = data_dir / "disruption_risk.csv"
    create_illustrative_disruption_csv(df, risk_csv)
    print(f"\nGenerated illustrative disruption risk table: {risk_csv}")


if __name__ == "__main__":
    main()
