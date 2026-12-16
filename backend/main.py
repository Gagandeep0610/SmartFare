from io import BytesIO
import secrets
from typing import List, Optional
from fastapi import Depends, FastAPI, HTTPException, Query, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel, Field
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer
from sqlalchemy.orm import Session

from backend.auth import create_access_token, get_current_user, hash_password, verify_password
from backend.database import Base, engine, get_db
from backend.ml_service import ml_service
from backend.models import Booking, User
from backend.pdf_service import generate_booking_pdf

Base.metadata.create_all(bind=engine)

app = FastAPI(
    title="SmartFare API",
    description="Flight Fare Prediction, Disruption Risk Score & DGCA Passenger Rights Assistant",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class RegisterRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    email: str = Field(..., min_length=5, max_length=180)
    password: str = Field(..., min_length=6, max_length=128)


class LoginRequest(BaseModel):
    email: str
    password: str


class SearchRequest(BaseModel):
    source_city: str
    destination_city: str
    departure_time: str = "Morning"
    arrival_time: str = "Evening"
    travel_class: str = "Economy"
    days_left: int = Field(15, ge=0, le=60)
    airline_filter: Optional[str] = None
    max_stops: Optional[int] = Field(None, ge=0, le=2)


class PredictRequest(BaseModel):
    airline: str
    source_city: str
    destination_city: str
    departure_time: str = "Morning"
    arrival_time: str = "Evening"
    travel_class: str = "Economy"
    stops_num: int = Field(0, ge=0, le=2)
    duration_hrs: float = Field(2.2, gt=0.2, le=30.0)
    days_left: int = Field(15, ge=0, le=60)


class BookingCreateRequest(BaseModel):
    airline: str
    flight_code: Optional[str] = None
    source_city: str
    destination_city: str
    departure_time: str = "Morning"
    arrival_time: str = "Evening"
    travel_class: str = "Economy"
    stops_num: int = Field(0, ge=0, le=2)
    duration_hrs: float = Field(2.2, gt=0.2, le=30.0)
    days_left: int = Field(15, ge=0, le=60)
    passenger_name: Optional[str] = Field(None, min_length=2, max_length=120)
    passenger_names: Optional[List[str]] = None
    passenger_email: str = Field(..., min_length=5, max_length=180)


PNR_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def generate_pnr(db: Session) -> str:
    while True:
        pnr = "".join(secrets.choice(PNR_ALPHABET) for _ in range(6))
        if not db.query(Booking.id).filter(Booking.pnr == pnr).first():
            return pnr


@app.get("/health")
def health_check():
    return {
        "status": "ok",
        "model_loaded": ml_service.bundle is not None,
        "disruption_table_loaded": ml_service.disruption_df is not None,
    }


@app.get("/api/meta")
def get_meta():
    return {
        "options": ml_service.options,
        "model_metrics": ml_service.metrics,
        "disclaimers": {
            "fare_model": "Trained on 2022 EaseMyTrip flight price dataset (~300k rows) using GroupKFold validation.",
            "disruption_risk": "Illustrative/Assumed route-airline risk values; replace data/disruption_risk.csv with official DGCA stats when available.",
            "dgca_guidance": "General informational summary of passenger rights; verify latest DGCA circulars before taking action.",
        },
    }


@app.post("/api/auth/register", status_code=status.HTTP_201_CREATED)
def register_user(payload: RegisterRequest, db: Session = Depends(get_db)):
    email_norm = payload.email.strip().lower()
    existing = db.query(User).filter(User.email == email_norm).first()
    if existing:
        raise HTTPException(status_code=400, detail="Email is already registered.")

    user = User(
        name=payload.name.strip(),
        email=email_norm,
        password_hash=hash_password(payload.password),
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    token = create_access_token({"sub": str(user.id), "email": user.email})
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {"id": user.id, "name": user.name, "email": user.email},
    }


@app.post("/api/auth/login")
def login_user(payload: LoginRequest, db: Session = Depends(get_db)):
    email_norm = payload.email.strip().lower()
    user = db.query(User).filter(User.email == email_norm).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password.")

    token = create_access_token({"sub": str(user.id), "email": user.email})
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {"id": user.id, "name": user.name, "email": user.email},
    }


@app.post("/api/flights/search")
def search_flights(payload: SearchRequest):
    if payload.source_city == payload.destination_city:
        raise HTTPException(status_code=400, detail="Source city and destination city must be different.")

    airlines = ml_service.options.get("airlines", ["Indigo", "Air_India", "Vistara"])
    if payload.airline_filter and payload.airline_filter != "ALL":
        airlines = [a for a in airlines if a == payload.airline_filter]

    stop_options = [0, 1] if payload.max_stops is None else [s for s in [0, 1, 2] if s <= payload.max_stops]
    if not stop_options:
        stop_options = [0]

    results = []
    idx = 101
    for airline in airlines:
        for stops in stop_options:
            duration = round(1.6 + stops * 1.4 + ((idx % 5) * 0.25), 1)
            pred_fare = ml_service.predict_fare_single(
                airline=airline,
                source_city=payload.source_city,
                destination_city=payload.destination_city,
                departure_time=payload.departure_time,
                arrival_time=payload.arrival_time,
                travel_class=payload.travel_class,
                stops_num=stops,
                duration_hrs=duration,
                days_left=payload.days_left,
            )
            disruption = ml_service.get_disruption_info(airline, payload.source_city, payload.destination_city)
            prefix = "".join(ch for ch in airline if ch.isalpha())[:2].upper()
            results.append(
                {
                    "flight_id": f"{prefix}-{idx}",
                    "airline": airline,
                    "source_city": payload.source_city,
                    "destination_city": payload.destination_city,
                    "departure_time": payload.departure_time,
                    "arrival_time": payload.arrival_time,
                    "travel_class": payload.travel_class,
                    "stops_num": stops,
                    "duration_hrs": duration,
                    "days_left": payload.days_left,
                    "predicted_fare_inr": pred_fare,
                    "disruption": disruption,
                }
            )
            idx += 17

    results.sort(key=lambda item: item["predicted_fare_inr"])
    trajectory = ml_service.fare_trajectory(
        airline=results[0]["airline"] if results else "Indigo",
        source_city=payload.source_city,
        destination_city=payload.destination_city,
        departure_time=payload.departure_time,
        arrival_time=payload.arrival_time,
        travel_class=payload.travel_class,
        stops_num=results[0]["stops_num"] if results else 0,
        duration_hrs=results[0]["duration_hrs"] if results else 2.0,
        current_days_left=payload.days_left,
    )

    return {
        "count": len(results),
        "flights": results,
        "fare_trajectory": trajectory,
    }


@app.post("/api/flights/predict")
def predict_single_flight(payload: PredictRequest):
    if payload.source_city == payload.destination_city:
        raise HTTPException(status_code=400, detail="Source city and destination city must be different.")

    fare = ml_service.predict_fare_single(
        airline=payload.airline,
        source_city=payload.source_city,
        destination_city=payload.destination_city,
        departure_time=payload.departure_time,
        arrival_time=payload.arrival_time,
        travel_class=payload.travel_class,
        stops_num=payload.stops_num,
        duration_hrs=payload.duration_hrs,
        days_left=payload.days_left,
    )
    disruption = ml_service.get_disruption_info(payload.airline, payload.source_city, payload.destination_city)
    trajectory = ml_service.fare_trajectory(
        airline=payload.airline,
        source_city=payload.source_city,
        destination_city=payload.destination_city,
        departure_time=payload.departure_time,
        arrival_time=payload.arrival_time,
        travel_class=payload.travel_class,
        stops_num=payload.stops_num,
        duration_hrs=payload.duration_hrs,
        current_days_left=payload.days_left,
    )
    return {
        "predicted_fare_inr": fare,
        "disruption": disruption,
        "fare_trajectory": trajectory,
    }


@app.get("/api/dgca/guidance")
def dgca_guidance(
    scenario: str = Query("delay", description="delay | cancellation | denied_boarding"),
    delay_hours: float = Query(4.0, ge=0.0, le=48.0),
):
    return ml_service.get_dgca_guidance(scenario=scenario, delay_hours=delay_hours)


@app.post("/api/bookings", status_code=status.HTTP_201_CREATED)
def create_booking(
    payload: BookingCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.source_city == payload.destination_city:
        raise HTTPException(status_code=400, detail="Source city and destination city must be different.")

    if payload.passenger_names is not None:
        passenger_names = [name.strip() for name in payload.passenger_names]
        if not 1 <= len(passenger_names) <= 9:
            raise HTTPException(status_code=422, detail="Provide between 1 and 9 traveller names.")
        if any(len(name) < 2 or len(name) > 120 for name in passenger_names):
            raise HTTPException(status_code=422, detail="Each traveller name must contain 2 to 120 characters.")
        passenger_name = ", ".join(passenger_names)
    elif payload.passenger_name:
        passenger_name = payload.passenger_name.strip()
    else:
        raise HTTPException(status_code=422, detail="Provide at least one traveller name.")

    pred_fare = ml_service.predict_fare_single(
        airline=payload.airline,
        source_city=payload.source_city,
        destination_city=payload.destination_city,
        departure_time=payload.departure_time,
        arrival_time=payload.arrival_time,
        travel_class=payload.travel_class,
        stops_num=payload.stops_num,
        duration_hrs=payload.duration_hrs,
        days_left=payload.days_left,
    )
    disruption = ml_service.get_disruption_info(payload.airline, payload.source_city, payload.destination_city)
    pnr = generate_pnr(db)

    booking = Booking(
        pnr=pnr,
        user_id=current_user.id,
        airline=payload.airline,
        flight_code=payload.flight_code or "SF-101",
        source_city=payload.source_city,
        destination_city=payload.destination_city,
        departure_time=payload.departure_time,
        arrival_time=payload.arrival_time,
        travel_class=payload.travel_class,
        stops_num=payload.stops_num,
        duration_hrs=payload.duration_hrs,
        days_left=payload.days_left,
        passenger_name=passenger_name,
        passenger_email=payload.passenger_email.strip().lower(),
        predicted_fare_inr=pred_fare,
        disruption_risk_score=disruption["disruption_risk_score"],
        status="CONFIRMED",
    )
    db.add(booking)
    db.commit()
    db.refresh(booking)

    return {
        "id": booking.id,
        "pnr": booking.pnr,
        "status": booking.status,
        "airline": booking.airline,
        "flight_code": booking.flight_code,
        "source_city": booking.source_city,
        "destination_city": booking.destination_city,
        "departure_time": booking.departure_time,
        "arrival_time": booking.arrival_time,
        "travel_class": booking.travel_class,
        "stops_num": booking.stops_num,
        "duration_hrs": booking.duration_hrs,
        "days_left": booking.days_left,
        "passenger_name": booking.passenger_name,
        "passenger_email": booking.passenger_email,
        "predicted_fare_inr": booking.predicted_fare_inr,
        "disruption_risk_score": booking.disruption_risk_score,
        "created_at": booking.created_at.isoformat(),
    }


@app.get("/api/bookings")
def list_bookings(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    bookings: List[Booking] = (
        db.query(Booking)
        .filter(Booking.user_id == current_user.id)
        .order_by(Booking.created_at.desc())
        .all()
    )
    return {
        "bookings": [
            {
                "id": b.id,
                "pnr": b.pnr,
                "status": b.status,
                "airline": b.airline,
                "flight_code": b.flight_code,
                "source_city": b.source_city,
                "destination_city": b.destination_city,
                "departure_time": b.departure_time,
                "arrival_time": b.arrival_time,
                "travel_class": b.travel_class,
                "stops_num": b.stops_num,
                "duration_hrs": b.duration_hrs,
                "days_left": b.days_left,
                "passenger_name": b.passenger_name,
                "passenger_email": b.passenger_email,
                "predicted_fare_inr": b.predicted_fare_inr,
                "disruption_risk_score": b.disruption_risk_score,
                "created_at": b.created_at.isoformat(),
            }
            for b in bookings
        ]
    }


@app.patch("/api/bookings/{pnr}/cancel")
def cancel_booking(
    pnr: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    booking = (
        db.query(Booking)
        .filter(Booking.pnr == pnr.upper().strip(), Booking.user_id == current_user.id)
        .first()
    )
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found for this user.")

    booking.status = "CANCELLED"
    db.commit()
    db.refresh(booking)
    return {"pnr": booking.pnr, "status": booking.status, "message": "Booking cancelled."}


@app.get("/api/bookings/{pnr}/pdf")
def download_booking_pdf(
    pnr: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    booking = (
        db.query(Booking)
        .filter(Booking.pnr == pnr.upper().strip(), Booking.user_id == current_user.id)
        .first()
    )
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found for this user.")

    pdf_bytes = generate_booking_pdf(booking)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="SmartFare_{booking.pnr}.pdf"'},
    )



@app.get("/api/bookings/{pnr}/procedures-pdf")
def airport_procedures_pdf(pnr: str):
    clean_pnr = "".join(character for character in (pnr or "") if character.isalnum() or character in "-_")
    buffer = BytesIO()
    document = SimpleDocTemplate(buffer, pagesize=A4)
    styles = getSampleStyleSheet()
    elements = [
        Paragraph("SmartFare - Airport Procedures Guide", styles["Title"]),
        Spacer(1, 12),
        Paragraph(f"PNR: {clean_pnr}", styles["Normal"]),
        Spacer(1, 12),
        Paragraph("1. Arrive 2-3 hours early; complete web check-in and bag-tag drop in advance.", styles["Normal"]),
        Spacer(1, 8),
        Paragraph("2. Carry valid photo ID and boarding pass; keep power banks in cabin baggage.", styles["Normal"]),
        Spacer(1, 8),
        Paragraph("3. Report to the boarding gate 45 minutes before departure and check current DGCA guidance for delays.", styles["Normal"]),
    ]
    document.build(elements)
    pdf = buffer.getvalue()
    buffer.close()
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="SmartFare_Airport_Procedures_{clean_pnr}.pdf"'},
    )
