"""Create a live rider offer for demoing the app end to end.

Places an order as the demo customer, walks it through the vendor workflow,
and leaves it ready so the dispatch engine offers it to the demo rider.
Run the backend first, then this script, then open the rider app.
"""

from __future__ import annotations

import os
from datetime import datetime, timezone

import httpx

BASE_URL = os.environ.get("ROADMAN_API", "http://127.0.0.1:8000/api/v1").rstrip("/")

CUSTOMER_EMAIL = "customer@roadman.com"
RIDER_EMAIL = "rider@roadman.com"
VENDOR_EMAIL = "kitchen@roadman.com"

DESTINATION = {
    "delivery_address": "12 Palm Street, East Legon, Accra",
    "delivery_latitude": 5.642,
    "delivery_longitude": -0.16,
    "delivery_notes": "White gate, call on arrival.",
    "building_name": "Palm Court Apartments",
    "building_reference": "B-24",
    "compound_name": "Palm Court",
    "unit_number": "4B",
    "floor": "2",
    "entrance": "Second gate",
    "destination_landmark": "Behind East Legon clinic",
    "location_confirmed": True,
}


def _fail(response: httpx.Response, action: str) -> None:
    if response.is_success:
        return
    raise SystemExit(f"{action} failed ({response.status_code}): {response.text}")


def main() -> None:
    password = os.environ.get("ROADMAN_SEED_PASSWORD")
    if not password:
        raise SystemExit("Set ROADMAN_SEED_PASSWORD to the password used with scripts/seed.py")

    with httpx.Client(base_url=BASE_URL, timeout=30) as client:
        def login(email: str) -> dict[str, str]:
            response = client.post("/auth/login", json={"email": email, "password": password})
            _fail(response, f"Login as {email}")
            return {"Authorization": f"Bearer {response.json()['access_token']}"}

        rider_headers = login(RIDER_EMAIL)
        profile_response = client.get("/rider/profile", headers=rider_headers)
        _fail(profile_response, "Load rider profile")
        profile = profile_response.json()

        location_response = client.patch(
            "/rider/profile/location",
            headers=rider_headers,
            json={
                "latitude": profile.get("latitude") if profile.get("latitude") is not None else 5.6365,
                "longitude": profile.get("longitude") if profile.get("longitude") is not None else -0.1628,
            },
        )
        _fail(location_response, "Refresh rider GPS")
        availability_response = client.patch(
            "/rider/profile/availability",
            headers=rider_headers,
            json={"is_available": True},
        )
        _fail(availability_response, "Set rider online")

        stale_response = client.get("/rider/offers", headers=rider_headers)
        _fail(stale_response, "Load rider offers")
        for stale in stale_response.json():
            if stale["status"] == "pending":
                decline_response = client.post(
                    f"/rider/offers/{stale['id']}/decline", headers=rider_headers
                )
                _fail(decline_response, "Clear previous rider offer")
                print(f"Cleared previous offer {stale['id']}")

        customer_headers = login(CUSTOMER_EMAIL)
        products_response = client.get("/products", params={"q": "Crispy Chicken Burger"})
        _fail(products_response, "Load products")
        products = products_response.json()
        if not products:
            raise SystemExit("No products found — run scripts/seed.py first")
        product = next((item for item in products if item["vendor_name"] == "RoadMan Kitchen"), products[0])
        items = [{"product_id": product["id"], "quantity": 1}]

        quote_payload = {
            "vendor_id": product["vendor_id"],
            "items": items,
            "priority": "standard",
            **DESTINATION,
        }
        quote_response = client.post("/delivery/quotes", headers=customer_headers, json=quote_payload)
        _fail(quote_response, "Create delivery quote")
        options = quote_response.json()["options"]
        available = [option for option in options if option["available"]]
        if not available:
            raise SystemExit(f"No delivery option available: {quote_response.text}")
        walk = [option for option in available if option["mode"] == "walk"]
        option = (walk or available)[0]

        order_payload = {
            "vendor_id": product["vendor_id"],
            "quote_id": option["quote_id"],
            "items": items,
            **DESTINATION,
        }
        order_response = client.post("/orders", headers=customer_headers, json=order_payload)
        _fail(order_response, "Place order")
        order = order_response.json()
        order_id = order["id"]

        vendor_headers = login(VENDOR_EMAIL)
        for status in ("accepted", "preparing", "ready"):
            update_response = client.patch(
                f"/vendor/orders/{order_id}/status",
                headers=vendor_headers,
                json={"status": status, "note": f"Demo flow: {status}"},
            )
            _fail(update_response, f"Move order to {status}")

        offers_response = client.get("/rider/offers", headers=rider_headers)
        _fail(offers_response, "Load rider offers")
        offer = next((item for item in offers_response.json() if item["order_id"] == order_id), None)
        if not offer:
            raise SystemExit(
                "Order reached the vendor but no rider offer was created. "
                "Check that the demo rider is online and the destination is within walk range."
            )

        expires_at = datetime.fromisoformat(offer["expires_at"].replace("Z", "+00:00"))
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=timezone.utc)
        seconds_left = max(0, int((expires_at - datetime.now(timezone.utc)).total_seconds()))
        total_cedis = order["total_pesewas"] / 100

        print("Demo order is ready and dispatching.\n")
        print(f"  Order      {order_id}")
        print(f"  Vendor     {product['vendor_name']}")
        print(f"  Mode       {option['mode']} ({option['label']})")
        print(f"  Total      GHS {total_cedis:,.2f}")
        print(f"  Rider offer {offer['id']} — expires in {seconds_left}s")
        print("\nSign in as rider@roadman.com and open Offers within that window,")
        print("or re-run this script to generate a fresh order and offer.")


if __name__ == "__main__":
    main()
