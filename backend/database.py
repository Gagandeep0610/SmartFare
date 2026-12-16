from pathlib import Path
from sqlalchemy import create_engine, inspect
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import declarative_base, sessionmaker

BASE_DIR = Path(__file__).resolve().parent.parent
DB_PATH = BASE_DIR / "smartfare.db"
DATABASE_URL = f"sqlite:///{DB_PATH.as_posix()}"

engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False},
)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def ensure_booking_columns(db_engine=engine):
    inspector = inspect(db_engine)
    if not inspector.has_table("bookings"):
        return

    additions = {
        "trip_type": "VARCHAR(20)",
        "departure_date": "DATE",
        "return_date": "DATE",
        "passenger_count": "INTEGER",
        "total_fare_inr": "FLOAT",
        "itinerary_json": "TEXT",
    }
    existing = {column["name"] for column in inspector.get_columns("bookings")}
    for name, declaration in additions.items():
        if name in existing:
            continue
        try:
            with db_engine.begin() as connection:
                connection.exec_driver_sql(
                    f"ALTER TABLE bookings ADD COLUMN {name} {declaration}",
                )
        except OperationalError:
            refreshed = {column["name"] for column in inspect(db_engine).get_columns("bookings")}
            if name not in refreshed:
                raise
        existing.add(name)
