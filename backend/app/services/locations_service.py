import json
import math
import unicodedata
from pathlib import Path

_FILE = Path(__file__).resolve().parent.parent / "data" / "locations.json"
_locations = None


def _normalize(text):
    text = unicodedata.normalize("NFKD", text)
    return "".join(char for char in text if not unicodedata.combining(char)).lower().strip()


def all_locations():
    global _locations
    if _locations is None:
        _locations = json.loads(_FILE.read_text(encoding="utf-8"))
    return _locations


def get_location(slug):
    return next((location for location in all_locations() if location["slug"] == slug), None)


def nearest(latitude, longitude):
    latitude_radians = math.radians(latitude)
    return min(
        all_locations(),
        key=lambda location: (
            math.sin(math.radians(location["lat"] - latitude) / 2) ** 2
            + math.cos(latitude_radians)
            * math.cos(math.radians(location["lat"]))
            * math.sin(math.radians(location["lon"] - longitude) / 2) ** 2
        ),
    )


def search(query):
    query = _normalize(query)
    if not query:
        return all_locations()
    return [
        location
        for location in all_locations()
        if query in _normalize(location["nombre"])
    ]
