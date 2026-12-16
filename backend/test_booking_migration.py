import unittest

from sqlalchemy import create_engine, inspect

from backend.airport_normalization import normalize_city
from backend.database import ensure_booking_columns


class BookingMigrationTests(unittest.TestCase):
    def test_booking_route_aliases_match_city_names_and_iata_codes(self):
        self.assertEqual(normalize_city("BLR"), normalize_city("Bangalore"))
        self.assertEqual(normalize_city("Bengaluru"), normalize_city("blr"))
        self.assertEqual(normalize_city("DEL"), normalize_city("New Delhi"))
        self.assertEqual(normalize_city("Delhi"), normalize_city("del"))

    def test_existing_booking_rows_survive_idempotent_column_migration(self):
        test_engine = create_engine("sqlite:///:memory:")
        try:
            with test_engine.begin() as connection:
                connection.exec_driver_sql(
                    "CREATE TABLE bookings ("
                    "id INTEGER PRIMARY KEY, "
                    "pnr VARCHAR(16) NOT NULL, "
                    "passenger_name VARCHAR(1096) NOT NULL)"
                )
                connection.exec_driver_sql(
                    "INSERT INTO bookings (id, pnr, passenger_name) "
                    "VALUES (1, 'AB23CD', 'Legacy Passenger')"
                )

            ensure_booking_columns(test_engine)
            ensure_booking_columns(test_engine)

            columns = {column["name"] for column in inspect(test_engine).get_columns("bookings")}
            self.assertTrue({
                "trip_type",
                "departure_date",
                "return_date",
                "passenger_count",
                "total_fare_inr",
                "itinerary_json",
            }.issubset(columns))
            with test_engine.connect() as connection:
                row = connection.exec_driver_sql(
                    "SELECT pnr, passenger_name, departure_date, itinerary_json FROM bookings WHERE id = 1"
                ).mappings().one()
            self.assertEqual(row["pnr"], "AB23CD")
            self.assertEqual(row["passenger_name"], "Legacy Passenger")
            self.assertIsNone(row["departure_date"])
            self.assertIsNone(row["itinerary_json"])
        finally:
            test_engine.dispose()


if __name__ == "__main__":
    unittest.main()
