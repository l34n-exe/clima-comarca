import math

from flask import jsonify, request # type: ignore

from ...api.schemas.location_schema import serialize_location, serialize_locations
from ...services import locations_service
from .. import api_bp


@api_bp.get("/locations")
def list_locations():
    query = request.args.get("q", "")
    return jsonify(serialize_locations(locations_service.search(query)))


@api_bp.post("/locations/nearest")
def nearest_location():
    coordinates = request.get_json(silent=True)
    if not isinstance(coordinates, dict):
        return jsonify({"error": "Se requieren coordenadas válidas"}), 400

    latitude = coordinates.get("lat")
    longitude = coordinates.get("lon")
    if (
        isinstance(latitude, bool)
        or isinstance(longitude, bool)
        or not isinstance(latitude, (int, float))
        or not isinstance(longitude, (int, float))
    ):
        return jsonify({"error": "Se requieren coordenadas válidas"}), 400

    if (
        not math.isfinite(latitude)
        or not math.isfinite(longitude)
        or not -90 <= latitude <= 90
        or not -180 <= longitude <= 180
    ):
        return jsonify({"error": "Las coordenadas están fuera de rango"}), 400

    location = locations_service.nearest(latitude, longitude)
    return jsonify(serialize_location(location))
