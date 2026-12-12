from decimal import Decimal
from io import BytesIO

from django.test import TestCase
from pypdf import PdfReader
from rest_framework.test import APIClient

from tests.test_orders_flow import OrdersFlowTests
from users.models import Employee, Role, User


class PdfDownloadTests(TestCase):
    """Server-side PDF for invoices and receipts."""

    def setUp(self):
        # Same organization, branch, user and product as the order tests.
        OrdersFlowTests.setUp(self)

    def _order(self, status="COMPLETED"):
        r = self.client.post("/api/orders/orders/", {
            "status": status, "payment_method": "CASH",
            "items": [{"product": self.product.pk, "quantity": 2}],
        }, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        return r.data

    def _text(self, response):
        return "".join(p.extract_text() for p in PdfReader(BytesIO(response.content)).pages)

    def test_invoice_pdf_downloads(self):
        order = self._order()
        invoice_id = self.client.get("/api/billing/invoices/").data["results"][0]["id"]
        r = self.client.get(f"/api/billing/invoices/{invoice_id}/pdf/")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r["Content-Type"], "application/pdf")
        self.assertTrue(r.content.startswith(b"%PDF"))
        self.assertIn("attachment", r["Content-Disposition"])
        text = self._text(r)
        self.assertIn(order["order_number"], text)
        self.assertIn("Pen", text)
        self.assertIn("20.00", text)

    def test_receipt_pdf_for_paid_order(self):
        order = self._order()
        r = self.client.get(f"/api/orders/orders/{order['id']}/receipt-pdf/")
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.content.startswith(b"%PDF"))
        self.assertIn("Receipt", self._text(r))
        self.assertIn(order["receipt_number"], r["Content-Disposition"])

    def test_no_receipt_pdf_for_pending_order(self):
        order = self._order(status="PENDING")
        r = self.client.get(f"/api/orders/orders/{order['id']}/receipt-pdf/")
        self.assertEqual(r.status_code, 404)

    def test_other_organization_cannot_download(self):
        order = self._order()
        invoice_id = self.client.get("/api/billing/invoices/").data["results"][0]["id"]
        role = Role.objects.create(organization=self.other, name="Owner")
        stranger = User.objects.create_user(email="b@x.com", password="pw12345678", first_name="B", last_name="C")
        from core.models import Branch
        branch = Branch.objects.create(organization=self.other, code="BR-2", name="Other", is_main_branch=True)
        Employee.objects.create(organization=self.other, branch=branch, user=stranger, role=role,
                                employee_code="E2", first_name="B", last_name="C")
        other = APIClient()
        other.force_authenticate(stranger)
        self.assertEqual(other.get(f"/api/billing/invoices/{invoice_id}/pdf/").status_code, 404)
        self.assertEqual(other.get(f"/api/orders/orders/{order['id']}/receipt-pdf/").status_code, 404)

    def test_login_required(self):
        order = self._order()
        anon = APIClient()
        self.assertEqual(anon.get(f"/api/orders/orders/{order['id']}/receipt-pdf/").status_code, 401)
