CITY_ALIASES = {
    "blr": "bengaluru",
    "bangalore": "bengaluru",
    "bengaluru": "bengaluru",
    "del": "delhi",
    "delhi": "delhi",
    "new delhi": "delhi",
    "bom": "mumbai",
    "mumbai": "mumbai",
    "hyd": "hyderabad",
    "hyderabad": "hyderabad",
    "maa": "chennai",
    "chennai": "chennai",
    "ccu": "kolkata",
    "kolkata": "kolkata",
}


def normalize_city(value: str) -> str:
    normalized = " ".join(value.strip().casefold().split())
    return CITY_ALIASES.get(normalized, normalized)
