from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase


class StockTests(APITestCase):
    def setUp(self):
        User = get_user_model()
        self.user = User.objects.create_user(username="u1", email="u1@example.com", password="pass12345")
        self.other = User.objects.create_user(username="u2", email="u2@example.com", password="pass12345")
        self.client.force_authenticate(self.user)
        r = self.client.post("/api/products/", {"name": "Ciment", "unit": "sac", "purchase_price": "4000",
                                                "sale_price": "5000", "alert_threshold": "5"}, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        self.pid = r.data["id"]

    def qty(self):
        return float(self.client.get(f"/api/products/{self.pid}/").data["quantity"])

    def move(self, kind, quantity, **extra):
        return self.client.post("/api/stock-movements/", {"product": self.pid, "kind": kind,
                                                          "quantity": quantity, **extra}, format="json")

    def test_in_out_update_delete(self):
        r = self.move("in", "20")
        self.assertEqual(r.status_code, 201, r.data)
        self.assertEqual(r.data["unit_price"], "4000.00")  # prix d'achat par défaut
        entry = r.data["id"]
        r = self.move("out", "8")
        self.assertEqual(r.data["unit_price"], "5000.00")  # prix de vente par défaut
        exit_id = r.data["id"]
        self.assertEqual(self.qty(), 12)

        # Sortie supérieure au stock : refusée, stock inchangé
        r = self.move("out", "50")
        self.assertEqual(r.status_code, 400)
        self.assertEqual(self.qty(), 12)

        # Modification d'une sortie
        r = self.client.patch(f"/api/stock-movements/{exit_id}/", {"quantity": "10"}, format="json")
        self.assertEqual(r.status_code, 200, r.data)
        self.assertEqual(self.qty(), 10)

        # Modifier l'entrée à 5 rendrait le stock négatif : refusé
        r = self.client.patch(f"/api/stock-movements/{entry}/", {"quantity": "5"}, format="json")
        self.assertEqual(r.status_code, 400)
        self.assertEqual(self.qty(), 10)

        # Supprimer l'entrée rendrait le stock négatif : refusé
        r = self.client.delete(f"/api/stock-movements/{entry}/")
        self.assertEqual(r.status_code, 400)
        self.assertEqual(self.qty(), 10)

        # Supprimer la sortie : le stock revient à 20
        self.assertEqual(self.client.delete(f"/api/stock-movements/{exit_id}/").status_code, 204)
        self.assertEqual(self.qty(), 20)

        stats = self.client.get("/api/products/stats/").data
        self.assertEqual(stats["products"], 1)
        self.assertEqual(float(stats["stock_value"]), 80000)

    def test_low_stock_and_isolation(self):
        self.move("in", "3")
        self.assertEqual(len(self.client.get("/api/products/?low=1").data["results"]
                             if isinstance(self.client.get("/api/products/?low=1").data, dict)
                             else self.client.get("/api/products/?low=1").data), 1)
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.get(f"/api/products/{self.pid}/").status_code, 404)
        r = self.client.post("/api/stock-movements/", {"product": self.pid, "kind": "in", "quantity": "1"}, format="json")
        self.assertEqual(r.status_code, 400)

    def test_product_update_and_delete(self):
        self.move("in", "4")
        r = self.client.patch(f"/api/products/{self.pid}/", {"name": "Ciment CPJ 45", "quantity": "999"}, format="json")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data["name"], "Ciment CPJ 45")
        self.assertEqual(float(r.data["quantity"]), 4)  # la quantité ne se modifie que par mouvements
        self.assertEqual(self.client.delete(f"/api/products/{self.pid}/").status_code, 204)
        self.assertEqual(self.client.get("/api/stock-movements/").status_code, 200)
