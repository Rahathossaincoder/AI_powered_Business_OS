from django.test import TestCase
from rest_framework.test import APIClient

from catalog.models import Category, Product
from core.models import Branch, Organization
from inventory.models import Inventory
from users.models import Employee, User


class OrderPdfDownloadTests(TestCase):
    def setUp(self):
        self.organization = Organization.objects.create(
            name="Wavespace",
            slug="wavespace",
        )
        self.branch = Branch.objects.create(
            organization=self.organization,
            code="MAIN",
            name="Main branch",
            is_main_branch=True,
        )
        self.user = User.objects.create_user(
            email="orders@example.com",
            password="test-password",
        )
        Employee.objects.create(organization=self.organization, user=self.user)
        category = Category.objects.create(
            organization=self.organization,
            name="Stationery",
            slug="stationery",
        )
        self.product = Product.objects.create(
            organization=self.organization,
            category=category,
            sku="PEN-1",
            name="Pen",
            cost_price="2.00",
            selling_price="10.00",
        )
        Inventory.objects.create(
            organization=self.organization,
            branch=self.branch,
            product=self.product,
            quantity=5,
        )
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def create_order(self, status="COMPLETED"):
        response = self.client.post(
            "/api/orders/orders/",
            {
                "status": status,
                "payment_method": "CASH",
                "items": [{"product": self.product.pk, "quantity": 2}],
            },
            format="json",
        )
        self.assertEqual(response.status_code, 201, response.data)
        return response.data

    def test_paid_order_invoice_and_receipt_download_as_pdf(self):
        order = self.create_order()

        invoice_response = self.client.get(
            f"/api/billing/invoices/{order['invoice_id']}/pdf/"
        )
        receipt_response = self.client.get(
            f"/api/orders/orders/{order['id']}/receipt-pdf/"
        )

        for response in (invoice_response, receipt_response):
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response["Content-Type"], "application/pdf")
            self.assertTrue(response.content.startswith(b"%PDF"))
            self.assertIn("attachment", response["Content-Disposition"])

    def test_pending_order_does_not_have_a_receipt_pdf(self):
        order = self.create_order(status="PENDING")

        response = self.client.get(
            f"/api/orders/orders/{order['id']}/receipt-pdf/"
        )

        self.assertEqual(response.status_code, 404)

    def test_user_cannot_download_another_workspaces_invoice(self):
        order = self.create_order()
        other_organization = Organization.objects.create(
            name="Other workspace",
            slug="other-workspace",
        )
        other_user = User.objects.create_user(
            email="other@example.com",
            password="test-password",
        )
        Employee.objects.create(
            organization=other_organization,
            user=other_user,
        )
        self.client.force_authenticate(other_user)

        response = self.client.get(
            f"/api/billing/invoices/{order['invoice_id']}/pdf/"
        )
        receipt_response = self.client.get(
            f"/api/orders/orders/{order['id']}/receipt-pdf/"
        )

        self.assertEqual(response.status_code, 404)
        self.assertEqual(receipt_response.status_code, 404)
