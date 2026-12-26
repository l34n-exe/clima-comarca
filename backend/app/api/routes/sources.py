import hmac

from flask import current_app, jsonify, request # type: ignore

from ...core.exceptions import ProviderRateLimitError, WeatherError
from ...services import accuracy_service, locations_service, weather_service
from ..schemas.accuracy_schema import serialize_accuracy
from ..schemas.models_schema import serialize_models
from ..schemas.observation_schema import serialize_observation
from .. import api_bp


def _rate_limited_response(error):
    response = jsonify({
        "code": "provider_rate_limited",
        "error": "El proveedor está limitando temporalmente las consultas",
    })
    if error.retry_after:
        response.headers["Retry-After"] = error.retry_after
    return response, 429


def _respond(slug, getter, serializer, error_message, needs_station=False):
    location = locations_service.get_location(slug)
    if location is None:
        return jsonify({"error": "Localidad no encontrada"}), 404
    if needs_station and not location.get("estacion"):
        return jsonify({"error": "Esta localidad no tiene estación de observación"}), 404
    try:
        return jsonify(serializer(getter(location)))
    except ProviderRateLimitError as error:
        return _rate_limited_response(error)
    except WeatherError:
        # 500 y no 502: ver comentario en routes/weather.py
        return jsonify({"error": error_message}), 500


@api_bp.get("/models/<slug>")
def models(slug):
    return _respond(
        slug,
        weather_service.get_models,
        serialize_models,
        "No se pudo obtener la comparación de modelos por ahora",
    )


@api_bp.get("/observation/<slug>")
def observation(slug):
    return _respond(
        slug,
        weather_service.get_observation,
        serialize_observation,
        "No se pudo obtener la observación por ahora",
        needs_station=True,
    )


@api_bp.get("/accuracy/<slug>")
def accuracy(slug):
    location = locations_service.get_location(slug)
    if location is None:
        return jsonify({"error": "Localidad no encontrada"}), 404
    if not location.get("estacion"):
        return jsonify({"error": "Esta localidad no tiene estación de observación"}), 404
    days = request.args.get("dias", 7, type=int)
    days = min(max(days or 7, 1), 30)
    try:
        return jsonify(serialize_accuracy(accuracy_service.stats(location, days)))
    except ProviderRateLimitError as error:
        return _rate_limited_response(error)
    except WeatherError:
        return jsonify({"error": "No se pudo calcular la precisión por ahora"}), 500


@api_bp.post("/accuracy/<slug>/sample")
def sample_accuracy(slug):
    token = current_app.config["ACCURACY_SAMPLER_TOKEN"]
    authorization = request.headers.get("Authorization", "")
    expected = f"Bearer {token}".encode("utf-8")
    if not token or not hmac.compare_digest(authorization.encode("utf-8"), expected):
        return jsonify({"error": "No autorizado"}), 401

    location = locations_service.get_location(slug)
    if location is None:
        return jsonify({"error": "Localidad no encontrada"}), 404
    if not location.get("estacion"):
        return jsonify({"error": "Esta localidad no tiene estación de observación"}), 404

    try:
        registered = accuracy_service.record(location)
        return jsonify({"localidad": location["nombre"], "registrada": registered})
    except ProviderRateLimitError as error:
        return _rate_limited_response(error)
    except WeatherError:
        return jsonify({"error": "No se pudo registrar la precisión por ahora"}), 500
