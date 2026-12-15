import os
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from storefront.main import MIGRATIONS, app


@unittest.skipUnless(os.getenv("ERD_STOREFRONT_TESTS") == "1", "requires a migrated, demo-seeded storefront database")
class StorefrontTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = cls.enterClassContext(TestClient(app))

    def test_python_health_and_catalog(self):
        health = self.client.get("/api/v1/health")
        self.assertEqual(health.json(), {"data": {"status": "ok"}})
        self.assertEqual(health.headers["x-erd-handler"], "python")
        categories = self.client.get("/api/v1/categories")
        self.assertEqual(categories.headers["x-erd-handler"], "python")
        self.assertTrue(all(category["active"] for category in categories.json()["data"]))
        listing = self.client.get("/api/v1/products?limit=1&sort=price_asc")
        self.assertEqual(listing.status_code, 200, listing.text)
        self.assertEqual(listing.headers["x-erd-handler"], "python")
        product, = listing.json()["data"]
        self.assertEqual(listing.json()["meta"]["limit"], 1)
        self.assertNotIn("cost", product)
        detail = self.client.get(f"/api/v1/products/{product['id']}")
        self.assertEqual(detail.json()["data"], product)
        filtered = self.client.get("/api/v1/products", params={"categoryId": product["categoryId"], "search": product["sku"]})
        self.assertIn(product, filtered.json()["data"])
        bad_query = self.client.get("/api/v1/products?limit=0")
        self.assertEqual(bad_query.status_code, 422)
        self.assertEqual(bad_query.json()["error"]["fields"][0]["field"], "limit")

    def test_health_rejects_database_missing_an_expected_migration(self):
        with patch("storefront.main.MIGRATIONS", MIGRATIONS | {"not_applied_test_migration"}):
            health = self.client.get("/api/v1/health")
        self.assertEqual(health.status_code, 503)
        self.assertEqual(health.json()["error"]["code"], "SCHEMA_NOT_READY")

    def test_public_seller_storefront(self):
        listing = self.client.get("/api/v1/products", params={"search": "Seller Canvas Bag"})
        self.assertEqual(listing.status_code, 200, listing.text)
        product, = listing.json()["data"]
        self.assertEqual(set(product["seller"]), {"id", "name"})
        self.assertIn("videoUrl", product)
        storefront = self.client.get("/api/v1/products", params={"sellerId": product["seller"]["id"]})
        self.assertEqual(storefront.status_code, 200, storefront.text)
        self.assertIn(product, storefront.json()["data"])
        self.assertTrue(all(row["seller"] == product["seller"] for row in storefront.json()["data"]))

    def test_proxied_voucher_routes(self):
        listing = self.client.get("/api/v1/vouchers", params={"page": 1, "limit": 12})
        self.assertEqual(listing.status_code, 200, listing.text)
        self.assertIsInstance(listing.json()["data"], list)
        self.assertEqual(listing.json()["meta"]["limit"], 12)
        seller = self.client.get("/api/v1/seller/vouchers")
        self.assertEqual(seller.status_code, 401, seller.text)

    def test_proxied_checkout_still_requires_origin_and_authentication(self):
        checkout = self.client.post("/api/v1/checkout", json={})
        self.assertEqual(checkout.status_code, 403, checkout.text)
        self.assertEqual(checkout.json()["error"]["code"], "ORIGIN")
        checkout = self.client.post("/api/v1/checkout", json={}, headers={"Origin": app.state.origin})
        self.assertEqual(checkout.status_code, 401, checkout.text)
        self.assertEqual(checkout.json()["error"]["code"], "UNAUTHENTICATED")

    def test_proxied_admin_login_preserves_session_cookie_and_logout(self):
        if not (email := os.getenv("E2E_ADMIN_EMAIL")) or not (password := os.getenv("E2E_ADMIN_PASSWORD")):
            self.skipTest("requires a seeded administrator")
        headers = {"Origin": app.state.origin}
        login = self.client.post("/api/v1/auth/login", json={"email": email, "password": password}, headers=headers)
        self.assertEqual(login.status_code, 200, login.text)
        self.assertIn("HttpOnly", login.headers["set-cookie"])
        self.assertEqual(self.client.get("/api/v1/auth/me").json()["data"]["user"]["email"], email)
        headers["X-CSRF-Token"] = login.json()["data"]["csrfToken"]
        self.assertEqual(self.client.post("/api/v1/auth/logout", headers=headers).status_code, 200)
