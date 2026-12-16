from datetime import datetime
from sqlalchemy import Column, Date, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship
from backend.database import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    email = Column(String(180), unique=True, index=True, nullable=False)
    password_hash = Column(String(255), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    bookings = relationship("Booking", back_populates="user", cascade="all, delete-orphan")


class Booking(Base):
    __tablename__ = "bookings"

    id = Column(Integer, primary_key=True, index=True)
    pnr = Column(String(16), unique=True, index=True, nullable=False)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)

    airline = Column(String(60), nullable=False)
    flight_code = Column(String(30), nullable=True)
    source_city = Column(String(60), nullable=False)
    destination_city = Column(String(60), nullable=False)
    departure_time = Column(String(40), nullable=False)
    arrival_time = Column(String(40), nullable=False)
    travel_class = Column(String(40), nullable=False)
    stops_num = Column(Integer, nullable=False, default=0)
    duration_hrs = Column(Float, nullable=False, default=2.0)
    days_left = Column(Integer, nullable=False, default=15)

    passenger_name = Column(String(1096), nullable=False)
    passenger_email = Column(String(180), nullable=False)
    predicted_fare_inr = Column(Float, nullable=False)
    disruption_risk_score = Column(Float, nullable=False)
    trip_type = Column(String(20), nullable=True)
    departure_date = Column(Date, nullable=True)
    return_date = Column(Date, nullable=True)
    passenger_count = Column(Integer, nullable=True)
    total_fare_inr = Column(Float, nullable=True)
    itinerary_json = Column(Text, nullable=True)
    status = Column(String(30), nullable=False, default="CONFIRMED")
    created_at = Column(DateTime, default=datetime.utcnow)

    user = relationship("User", back_populates="bookings")
