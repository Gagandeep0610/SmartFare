from io import BytesIO
from datetime import date
import json
import secrets
from typing import Any, Dict, List, Literal, Optional
from fastapi import Depends, FastAPI, HTTPException, Query, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel, Field
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer
from sqlalchemy.orm import Session

from backend.airport_normalization import normalize_city
from backend.auth import create_access_token, get_current_user, hash_password, verify_password
from backend.database import Base, engine, ensure_booking_columns, get_db
from backend.ml_service import ml_service
from backend.models import Booking, User
from backend.pdf_service import generate_booking_pdf

Base.metadata.create_all(bind=engine)
ensure_booking_columns(engine)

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


class BookingFlightSummary(BaseModel):
    flight_id: Optional[str] = None
    flight_number: Optional[str] = None
    airline: str = Field(..., min_length=1, max_length=60)
    source_city: str = Field(..., min_length=1, max_length=60)
    destination_city: str = Field(..., min_length=1, max_length=60)
    departure_time: str = Field(..., min_length=1, max_length=40)
    arrival_time: str = Field(..., min_length=1, max_length=40)
    travel_class: str = Field(..., min_length=1, max_length=40)
    stops_num: int = Field(0, ge=0, le=2)
    duration_hrs: float = Field(..., gt=0.2, le=30.0)


class BookingLegRequest(BaseModel):
    date: date
    flight: BookingFlightSummary
    per_adult_fare_inr: float = Field(..., gt=0)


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
    trip_type: Optional[Literal["one_way", "round_trip"]] = None
    departure_date: Optional[date] = None
    return_date: Optional[date] = None
    passenger_count: Optional[int] = Field(None, ge=1, le=9)
    total_fare_inr: Optional[float] = Field(None, gt=0)
    itinerary: Optional[List[BookingLegRequest]] = None


PNR_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def generate_pnr(db: Session) -> str:
    while True:
        pnr = "".join(secrets.choice(PNR_ALPHABET) for _ in range(6))
        if not db.query(Booking.id).filter(Booking.pnr == pnr).first():
            return pnr


def serialize_booking(booking: Booking) -> Dict[str, Any]:
    itinerary = []
    if booking.itinerary_json:
        try:
            itinerary = json.loads(booking.itinerary_json)
        except json.JSONDecodeError as error:
            raise HTTPException(
                status_code=500,
                detail="Saved booking itinerary could not be read.",
            ) from error
        if not isinstance(itinerary, list):
            raise HTTPException(
                status_code=500,
                detail="Saved booking itinerary has an invalid format.",
            )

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
        "cabin": booking.travel_class,
        "stops_num": booking.stops_num,
        "duration_hrs": booking.duration_hrs,
        "days_left": booking.days_left,
        "passenger_name": booking.passenger_name,
        "passenger_email": booking.passenger_email,
        "predicted_fare_inr": booking.predicted_fare_inr,
        "disruption_risk_score": booking.disruption_risk_score,
        "trip_type": booking.trip_type,
        "departure_date": booking.departure_date.isoformat() if booking.departure_date else None,
        "return_date": booking.return_date.isoformat() if booking.return_date else None,
        "passenger_count": booking.passenger_count,
        "total_fare_inr": booking.total_fare_inr,
        "itinerary": itinerary,
        "created_at": booking.created_at.isoformat(),
    }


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

    names_count = len(passenger_names) if payload.passenger_names is not None else 1
    passenger_count = payload.passenger_count or names_count
    trip_type = payload.trip_type
    itinerary_json = None

    if passenger_count < names_count:
        raise HTTPException(status_code=422, detail="Traveller count cannot be less than the number of names.")

    if payload.itinerary is not None:
        if payload.departure_date is None:
            raise HTTPException(status_code=422, detail="Departure date is required with an itinerary.")
        trip_type = trip_type or ("round_trip" if len(payload.itinerary) == 2 else "one_way")
        expected_legs = 2 if trip_type == "round_trip" else 1
        if len(payload.itinerary) != expected_legs:
            raise HTTPException(status_code=422, detail="Itinerary legs do not match the trip type.")
        if trip_type == "round_trip" and payload.return_date is None:
            raise HTTPException(status_code=422, detail="Return date is required for a round trip.")
        if trip_type == "one_way" and payload.return_date is not None:
            raise HTTPException(status_code=422, detail="One-way bookings cannot include a return date.")
        if payload.itinerary[0].date != payload.departure_date:
            raise HTTPException(status_code=422, detail="Outbound itinerary date does not match departure date.")
        if trip_type == "round_trip" and payload.itinerary[1].date != payload.return_date:
            raise HTTPException(status_code=422, detail="Return itinerary date does not match return date.")
        if payload.total_fare_inr is None:
            raise HTTPException(status_code=422, detail="Total fare is required with an itinerary.")

        expected_routes = [(payload.source_city, payload.destination_city)]
        if trip_type == "round_trip":
            expected_routes.append((payload.destination_city, payload.source_city))
        for leg, (source_city, destination_city) in zip(payload.itinerary, expected_routes):
            if (
                normalize_city(leg.flight.source_city) != normalize_city(source_city)
                or normalize_city(leg.flight.destination_city) != normalize_city(destination_city)
            ):
                raise HTTPException(status_code=422, detail="Itinerary routes do not match the booking route.")

        itinerary_json = json.dumps(
            [leg.model_dump(mode="json") for leg in payload.itinerary],
            separators=(",", ":"),
        )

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
        trip_type=trip_type,
        departure_date=payload.departure_date,
        return_date=payload.return_date,
        passenger_count=passenger_count,
        total_fare_inr=payload.total_fare_inr,
        itinerary_json=itinerary_json,
        status="CONFIRMED",
    )
    db.add(booking)
    db.commit()
    db.refresh(booking)

    return serialize_booking(booking)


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
    return {"bookings": [serialize_booking(booking) for booking in bookings]}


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
