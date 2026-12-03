import json
from pathlib import Path
from typing import Any, Dict, List, Optional
import joblib
import numpy as np
import pandas as pd

BASE_DIR = Path(__file__).resolve().parent.parent
ML_DIR = BASE_DIR / "ml"
DATA_DIR = BASE_DIR / "data"

MODEL_PATH = ML_DIR / "fare_model.joblib"
METRICS_PATH = ML_DIR / "model_metrics.json"
DISRUPTION_CSV = DATA_DIR / "disruption_risk.csv"
FLIGHT_CSV = DATA_DIR / "Clean_Dataset.csv"


class MLService:
    def __init__(self) -> None:
        self.bundle: Optional[Dict[str, Any]] = None
        self.metrics: Dict[str, Any] = {}
        self.disruption_df: Optional[pd.DataFrame] = None
        self.options: Dict[str, List[str]] = {
            "airlines": ["AirAsia", "Air_India", "GO FIRST", "Indigo", "SpiceJet", "Vistara"],
            "cities": ["Bangalore", "Chennai", "Delhi", "Hyderabad", "Kolkata", "Mumbai"],
            "departure_times": ["Early_Morning", "Morning", "Afternoon", "Evening", "Night", "Late_Night"],
            "arrival_times": ["Early_Morning", "Morning", "Afternoon", "Evening", "Night", "Late_Night"],
            "classes": ["Economy", "Business"],
        }
        self.load_artifacts()

    def load_artifacts(self) -> None:
        if MODEL_PATH.exists():
            self.bundle = joblib.load(MODEL_PATH)
        if METRICS_PATH.exists():
            with open(METRICS_PATH, "r", encoding="utf-8") as f:
                self.metrics = json.load(f)
        if DISRUPTION_CSV.exists():
            self.disruption_df = pd.read_csv(DISRUPTION_CSV)
        if FLIGHT_CSV.exists():
            sample = pd.read_csv(FLIGHT_CSV, usecols=["airline", "source_city", "destination_city", "departure_time", "arrival_time", "class"])
            cities = sorted(set(sample["source_city"].dropna().unique()).union(set(sample["destination_city"].dropna().unique())))
            if cities:
                self.options["cities"] = cities
            airlines = sorted(sample["airline"].dropna().unique())
            if airlines:
                self.options["airlines"] = airlines
            dep = sorted(sample["departure_time"].dropna().unique())
            if dep:
                self.options["departure_times"] = dep
            arr = sorted(sample["arrival_time"].dropna().unique())
            if arr:
                self.options["arrival_times"] = arr
            cls = sorted(sample["class"].dropna().unique())
            if cls:
                self.options["classes"] = cls

    def _stops_label(self, stops_num: int) -> str:
        if stops_num <= 0:
            return "zero"
        if stops_num == 1:
            return "one"
        return "two_or_more"

    def predict_fare_single(
        self,
        airline: str,
        source_city: str,
        destination_city: str,
        departure_time: str,
        arrival_time: str,
        travel_class: str,
        stops_num: int,
        duration_hrs: float,
        days_left: int,
    ) -> float:
        if not self.bundle:
            base = 9500.0 if travel_class.lower() == "business" else 4200.0
            return round(max(1500.0, base + stops_num * 900 + duration_hrs * 450 - days_left * 35), 2)

        row = pd.DataFrame(
            [
                {
                    "airline": airline,
                    "source_city": source_city,
                    "destination_city": destination_city,
                    "departure_time": departure_time,
                    "arrival_time": arrival_time,
                    "class": travel_class,
                    "stops_num": int(stops_num),
                    "duration": float(duration_hrs),
                    "days_left": int(days_left),
                }
            ]
        )
        prep = self.bundle["preprocessor"]
        model = self.bundle["model"]
        X_proc = prep.transform(row[self.bundle["feature_cols"]])
        pred = float(model.predict(X_proc)[0])
        return round(max(1200.0, pred), 2)

    def get_disruption_info(self, airline: str, source_city: str, destination_city: str) -> Dict[str, Any]:
        route = f"{source_city}->{destination_city}"
        if self.disruption_df is not None and not self.disruption_df.empty:
            match = self.disruption_df[
                (self.disruption_df["airline"] == airline) & (self.disruption_df["route"] == route)
            ]
            if not match.empty:
                r = match.iloc[0]
                score = float(r["disruption_risk_score"])
                level = "High" if score >= 0.30 else ("Moderate" if score >= 0.20 else "Low")
                return {
                    "route": route,
                    "disruption_risk_score": round(score, 3),
                    "risk_level": level,
                    "avg_delay_mins_illustrative": int(r["avg_delay_mins_illustrative"]),
                    "cancel_rate_pct_illustrative": float(r["cancel_rate_pct_illustrative"]),
                    "data_nature": "Illustrative/Assumed - Replace with real DGCA data",
                }
        return {
            "route": route,
            "disruption_risk_score": 0.22,
            "risk_level": "Moderate",
            "avg_delay_mins_illustrative": 28,
            "cancel_rate_pct_illustrative": 1.87,
            "data_nature": "Illustrative/Assumed - Replace with real DGCA data",
        }

    def fare_trajectory(
        self,
        airline: str,
        source_city: str,
        destination_city: str,
        departure_time: str,
        arrival_time: str,
        travel_class: str,
        stops_num: int,
        duration_hrs: float,
        current_days_left: int,
    ) -> List[Dict[str, Any]]:
        checkpoints = sorted(set([1, 2, 5, 7, 10, 14, 21, 30, 45, max(1, min(45, current_days_left))]))
        points = []
        for d in checkpoints:
            fare = self.predict_fare_single(
                airline=airline,
                source_city=source_city,
                destination_city=destination_city,
                departure_time=departure_time,
                arrival_time=arrival_time,
                travel_class=travel_class,
                stops_num=stops_num,
                duration_hrs=duration_hrs,
                days_left=d,
            )
            points.append({"days_left": d, "predicted_fare_inr": fare})
        return points

    def get_dgca_guidance(self, scenario: str, delay_hours: float = 4.0) -> Dict[str, Any]:
        sc = scenario.lower().strip()
        disclaimer = (
            "Educational / informational summary of general Indian passenger rights (DGCA CAR Section 3, Series M, Part II/IV). "
            "Verify exact latest DGCA circulars and airline Conditions of Carriage before taking legal/claim action."
        )
        if "cancel" in sc:
            return {
                "scenario": "Flight Cancellation",
                "passenger_rights": [
                    "Airlines generally inform passengers in advance or offer an alternate flight / full refund as per applicable rules.",
                    "Depending on notice period and alternate flight timing, monetary compensation may apply unless cancelled due to extraordinary circumstances beyond airline control (ATC, weather, security/unrest).",
                    "If waiting for an alternate flight at the airport, basic meals and refreshments are typically required as per delay/waiting rules.",
                ],
                "action_steps": [
                    "Save SMS/email/app cancellation notification and PNR screenshot.",
                    "Ask airline helpdesk for written reason of cancellation (operational vs extraordinary).",
                    "Choose full refund or alternate flight without extra fare difference, and submit refund/compensation request via airline nodal officer / AirSewa if unresolved.",
                ],
                "disclaimer": disclaimer,
            }
        if "board" in sc or "denied" in sc:
            return {
                "scenario": "Denied Boarding (Overbooking)",
                "passenger_rights": [
                    "If boarding is denied due to overbooking against a confirmed ticket, airlines first seek volunteers and otherwise follow compensation rules for involuntary denied boarding.",
                    "Alternate flight arrangement or refund applies as per timing of the replacement flight.",
                ],
                "action_steps": [
                    "Do not sign voluntary surrender/waiver forms hastily unless terms are clear.",
                    "Collect written denied-boarding confirmation and alternate flight itinerary at the counter.",
                    "Escalate to airline grievance/nodal officer or AirSewa portal if compensation/care is denied.",
                ],
                "disclaimer": disclaimer,
            }
        return {
            "scenario": f"Flight Delay (~{delay_hours:.1f} hrs)",
            "passenger_rights": [
                "For qualifying domestic delays beyond prescribed thresholds (commonly 2+ hours / 6+ hours depending on block hours and circular rules), airlines are expected to provide meals/refreshments and, for overnight/extended delays, hotel accommodation and transfers where applicable.",
                "If a delay stretches long enough to affect your travel need, check refund/rebooking options on your ticket class.",
            ],
            "action_steps": [
                "Take timestamped photos of airport flight status boards and save airline delay alerts.",
                "Request meal vouchers / lounge or hotel assistance at the airline customer service desk during long delays.",
                "Keep all receipts and file a formal complaint with the airline's Nodal Officer / Appellate Authority or AirSewa if needed.",
            ],
            "disclaimer": disclaimer,
        }


ml_service = MLService()
