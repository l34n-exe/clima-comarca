import math

import pytest


def test_list_all(client):
    data = client.get("/api/v1/locations").get_json()
    assert len(data) >= 2
    slugs = [location["slug"] for location in data]
    assert len(slugs) == len(set(slugs))
    for location in data:
        assert isinstance(location["lat"], (int, float)) and math.isfinite(location["lat"])
        assert isinstance(location["lon"], (int, float)) and math.isfinite(location["lon"])
        assert -90 <= location["lat"] <= 90
        assert -180 <= location["lon"] <= 180


def test_nearest_location_uses_backend_coordinates(client):
    response = client.post(
        "/api/v1/locations/nearest",
        json={"lat": -40.8135, "lon": -62.9967},
    )
    assert response.status_code == 200
    assert response.get_json()["slug"] == "viedma"


@pytest.mark.parametrize(
    "query",
    [
        None,
        {"lat": "abc", "lon": 0},
        {"lat": 91, "lon": 0},
        {"lat": 0, "lon": -181},
        {"lat": float("nan"), "lon": 0},
        {"lat": True, "lon": 0},
    ],
)
def test_nearest_location_rejects_invalid_coordinates(client, query):
    response = client.post("/api/v1/locations/nearest", json=query)
    assert response.status_code == 400
    assert response.get_json()["error"]


def test_search_ignores_accents(client):
    data = client.get("/api/v1/locations?q=condor").get_json()
    assert [loc["slug"] for loc in data] == ["el-condor"]


def test_new_coastal_locations_are_available_and_searchable_without_accents(client):
    locations = client.get("/api/v1/locations").get_json()
    by_slug = {location["slug"]: location for location in locations}
    expected = {
        "bahia-rosas": "Bahía Rosas",
        "bajada-de-echandi": "Bajada de Echandi",
        "playa-winter": "Playa Winter",
        "pozo-salado": "Pozo Salado",
        "bahia-san-blas": "Bahía San Blas",
    }

    for slug, name in expected.items():
        assert by_slug[slug]["nombre"] == name
        assert by_slug[slug]["tipo"] == "playa"

    matches = client.get("/api/v1/locations?q=bahia").get_json()
    assert {location["slug"] for location in matches} == {
        "bahia-creek",
        "bahia-rosas",
        "bahia-san-blas",
    }


def test_health(client):
    res = client.get("/api/v1/health")
    assert res.status_code == 200
    assert res.get_json()["redis"] is True
