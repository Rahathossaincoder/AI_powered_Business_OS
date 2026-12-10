from decimal import Decimal

from django.test import TestCase
from rest_framework.test import APIClient

from catalog.models import Category, Product
from core.models import Branch, Organization
from inventory.models import Inventory
from users.models import Employee, Role, User


class OrdersFlowTests(TestCase):
    def setUp(self):
        self.org = Organization.objects.create(name="Org A", slug="org-a")
        self.other = Organization.objects.create(name="Org B", slug="org-b")
        self.branch = Branch.objects.create(organization=self.org, code="BR-1", name="Main", is_main_branch=True)
        role = Role.objects.create(organization=self.org, name="Owner")
        self.user = User.objects.create_user(email="a@x.com", password="pw12345678", first_name="A", last_name="B")
        Employee.objects.create(organization=self.org, branch=self.branch, user=self.user, role=role,
                                employee_code="E1", first_name="A", last_name="B")
        cat = Category.objects.create(organization=self.org, name="Cat", slug="cat")
        self.product = Product.objects.create(organization=self.org, category=cat, sku="P1", name="Pen",
                                              cost_price=1, selling_price=Decimal("10.00"))
        self.stock = Inventory.objects.create(organization=self.org, branch=self.branch, product=self.product,
                                              quantity=5, reorder_level=1)
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def test_customer_crud_and_org_auto(self):
        r = self.client.post("/api/customers/customers/", {"name": "Sara", "email": ""}, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        self.assertEqual(r.data["customer_code"], "CUST-1001")
        r2 = self.client.post("/api/customers/customers/", {"name": "Tom"}, format="json")
        self.assertEqual(r2.data["customer_code"], "CUST-1002")
        r = self.client.get("/api/customers/customers/?search=sar")
        self.assertEqual(r.data["count"], 1)
        r = self.client.delete(f"/api/customers/customers/{r.data['results'][0]['id']}/")
        self.assertEqual(r.status_code, 204)
        self.assertEqual(self.client.get("/api/customers/customers/?status=active").data["count"], 1)

    def test_completed_order_reduces_stock_and_makes_invoice(self):
        r = self.client.post("/api/orders/orders/", {
            "status": "COMPLETED", "payment_method": "CARD", "tax_rate": "10", "discount": "5",
            "items": [{"product": self.product.pk, "quantity": 2}],
        }, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        self.assertEqual(r.data["subtotal"], "20.00")
        self.assertEqual(r.data["tax"], "1.50")
        self.assertEqual(r.data["total_amount"], "16.50")
        self.assertEqual(r.data["invoice_status"], "PAID")
        self.stock.refresh_from_db()
        self.assertEqual(self.stock.quantity, 3)
        inv = self.client.get("/api/billing/invoices/").data["results"][0]
        self.assertEqual(inv["payment_method"], "CARD")

    def test_not_enough_stock_rolls_back(self):
        r = self.client.post("/api/orders/orders/", {
            "status": "COMPLETED", "items": [{"product": self.product.pk, "quantity": 9}],
        }, format="json")
        self.assertEqual(r.status_code, 400, r.data)
        self.assertEqual(self.client.get("/api/orders/orders/").data["count"], 0)

    def test_pending_then_complete_then_cancel_restores_stock(self):
        r = self.client.post("/api/orders/orders/", {"items": [{"product": self.product.pk, "quantity": 1}]}, format="json")
        self.assertEqual(r.data["status"], "PENDING")
        oid = r.data["id"]
        self.stock.refresh_from_db(); self.assertEqual(self.stock.quantity, 5)
        r = self.client.post(f"/api/orders/orders/{oid}/complete/", {"payment_method": "CASH"}, format="json")
        self.assertEqual(r.data["status"], "COMPLETED")
        self.stock.refresh_from_db(); self.assertEqual(self.stock.quantity, 4)
        r = self.client.post(f"/api/orders/orders/{oid}/cancel/")
        self.assertEqual(r.data["status"], "CANCELLED")
        self.stock.refresh_from_db(); self.assertEqual(self.stock.quantity, 5)
        self.assertEqual(self.client.post(f"/api/orders/orders/{oid}/complete/").status_code, 400)

    def test_other_org_data_is_hidden(self):
        from customers.models import Customer
        foreign = Customer.objects.create(organization=self.other, customer_code="X", name="Foreign")
        self.assertEqual(self.client.get("/api/customers/customers/").data["count"], 0)
        self.assertEqual(self.client.get(f"/api/customers/customers/{foreign.pk}/").status_code, 404)
        r = self.client.post("/api/orders/orders/", {
            "customer": foreign.pk, "items": [{"product": self.product.pk, "quantity": 1}]}, format="json")
        self.assertEqual(r.status_code, 400)

    def test_summaries(self):
        self.client.post("/api/orders/orders/", {"status": "COMPLETED", "items": [{"product": self.product.pk, "quantity": 1}]}, format="json")
        self.assertEqual(self.client.get("/api/orders/orders/summary/").data["completed"], 1)
        self.assertEqual(self.client.get("/api/billing/invoices/summary/").data["paid_count"], 1)
        self.assertEqual(self.client.get("/api/customers/customers/summary/").status_code, 200)

    def test_receipt_fields_and_invoice_items(self):
        r = self.client.post("/api/orders/orders/", {
            "status": "COMPLETED", "payment_method": "MOBILE_PAYMENT",
            "items": [{"product": self.product.pk, "quantity": 2}]}, format="json")
        self.assertEqual(r.data["payment_method"], "MOBILE_PAYMENT")
        self.assertTrue(r.data["receipt_number"].startswith("RCT-"))
        self.assertEqual(r.data["organization_name"], "Org A")
        inv = self.client.get("/api/billing/invoices/").data["results"][0]
        self.assertEqual(inv["items"][0]["product_name"], "Pen")
        self.assertEqual(inv["organization_name"], "Org A")

    def test_pending_order_has_no_receipt_yet(self):
        r = self.client.post("/api/orders/orders/", {"items": [{"product": self.product.pk, "quantity": 1}]}, format="json")
        self.assertIsNone(r.data["payment_method"])
        self.assertIsNone(r.data["receipt_number"])

    def test_subscription_plan_and_cards(self):
        s = self.client.get("/api/billing/subscription/").data
        self.assertEqual(s["plan"], "PRO")
        self.assertEqual(s["seats_used"], 1)
        r = self.client.put("/api/billing/subscription/plan/", {"plan": "ENTERPRISE", "billing_cycle": "YEARLY"}, format="json")
        self.assertEqual(r.data["plan_name"], "Wavespace Enterprise")
        card = {"brand": "VISA", "holder_name": "A B", "last4": "4242", "exp_month": 12, "exp_year": 2035, "is_primary": True}
        r = self.client.put("/api/billing/subscription/payment-method/", card, format="json")
        self.assertEqual(r.data["payment_methods"][0]["last4"], "4242")
        backup = {**card, "last4": "1111", "brand": "MASTERCARD", "is_primary": False}
        r = self.client.put("/api/billing/subscription/payment-method/", backup, format="json")
        self.assertEqual([m["last4"] for m in r.data["payment_methods"]], ["4242", "1111"])
        r = self.client.delete("/api/billing/subscription/payment-method/backup/")
        self.assertEqual(len(r.data["payment_methods"]), 1)
        # a persisted value survives a fresh request
        self.assertEqual(self.client.get("/api/billing/subscription/").data["plan"], "ENTERPRISE")

    def test_subscription_rejects_bad_card_and_other_org_isolated(self):
        bad = {"brand": "VISA", "holder_name": "A", "last4": "42x2", "exp_month": 1, "exp_year": 2035}
        self.assertEqual(self.client.put("/api/billing/subscription/payment-method/", bad, format="json").status_code, 400)
        expired = {"brand": "VISA", "holder_name": "A", "last4": "4242", "exp_month": 1, "exp_year": 2020}
        self.assertEqual(self.client.put("/api/billing/subscription/payment-method/", expired, format="json").status_code, 400)
        self.client.put("/api/billing/subscription/plan/", {"plan": "STARTER"}, format="json")
        from core.models import OrganizationSetting
        self.assertEqual(OrganizationSetting.objects.filter(organization=self.other).count(), 0)
