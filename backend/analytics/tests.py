from django.test import TestCase

from catalog.models import Category, Product
from core.models import Branch, Organization
from inventory.models import Inventory, InventoryTransaction

from .ai.ai_service import _add_product, _confirmed_removal_name, _remove_product


class AssistantProductToolTests(TestCase):
    def setUp(self):
        self.organization = Organization.objects.create(
            name="Workspace", slug="workspace"
        )
        self.other_organization = Organization.objects.create(
            name="Other workspace", slug="other-workspace"
        )
        self.category = Category.objects.create(
            organization=self.organization,
            name="Hardware",
            slug="hardware",
        )
        self.branch = Branch.objects.create(
            organization=self.organization,
            code="MAIN",
            name="Main branch",
            is_main_branch=True,
        )

    def test_add_product_creates_scoped_product_and_opening_stock_ledger(self):
        result = _add_product(
            organization_id=self.organization.pk,
            branch_id="ALL",
            name="Wireless Mouse",
            quantity=10,
            selling_price="25.00",
        )

        product = Product.objects.get(name="Wireless Mouse")
        record = Inventory.objects.get(product=product)
        ledger_entry = InventoryTransaction.objects.get(inventory=record)

        self.assertIn(product.sku, result)
        self.assertEqual(product.organization_id, self.organization.pk)
        self.assertEqual(product.category.name, "Uncategorized")
        self.assertEqual(record.branch_id, self.branch.pk)
        self.assertEqual(record.quantity, 10)
        self.assertEqual(ledger_entry.transaction_type, "INITIAL_STOCK")
        self.assertEqual(ledger_entry.quantity_after, 10)

    def test_add_product_rejects_branch_from_another_workspace(self):
        other_branch = Branch.objects.create(
            organization=self.other_organization,
            code="OTHER",
            name="Other branch",
        )

        with self.assertRaisesMessage(ValueError, "not found in your workspace"):
            _add_product(
                organization_id=self.organization.pk,
                branch_id=other_branch.pk,
                name="Wireless Mouse",
                quantity=10,
                selling_price="25.00",
            )

        self.assertFalse(Product.objects.filter(name="Wireless Mouse").exists())

    def test_remove_product_requires_exact_confirmation_and_soft_deactivates(self):
        product = Product.objects.create(
            organization=self.organization,
            category=self.category,
            sku="MOUSE-1",
            name="Wireless Mouse",
            cost_price=10,
            selling_price=25,
        )
        record = Inventory.objects.create(
            organization=self.organization,
            branch=self.branch,
            product=product,
            quantity=10,
        )

        pending = _remove_product(
            organization_id=self.organization.pk,
            name=product.name,
            confirmed_name=None,
        )
        self.assertIn("Nothing changed", pending)
        mismatch = _remove_product(
            organization_id=self.organization.pk,
            name=product.name,
            confirmed_name="Different product",
        )
        product.refresh_from_db()
        self.assertTrue(product.is_active)
        self.assertIn("Nothing changed", mismatch)

        removed = _remove_product(
            organization_id=self.organization.pk,
            name=product.name,
            confirmed_name="wireless mouse",
        )
        product.refresh_from_db()
        record.refresh_from_db()

        self.assertIn("Deactivated", removed)
        self.assertFalse(product.is_active)
        self.assertEqual(record.quantity, 10)

    def test_remove_product_cannot_target_another_workspace(self):
        other_category = Category.objects.create(
            organization=self.other_organization,
            name="Other",
            slug="other",
        )
        other_product = Product.objects.create(
            organization=self.other_organization,
            category=other_category,
            sku="SECRET-1",
            name="Secret product",
            cost_price=1,
            selling_price=2,
        )

        result = _remove_product(
            organization_id=self.organization.pk,
            name="Secret product",
            confirmed_name="Secret product",
        )

        other_product.refresh_from_db()
        self.assertIn("No active product", result)
        self.assertTrue(other_product.is_active)

    def test_confirmation_parser_requires_an_explicit_confirmation_phrase(self):
        self.assertEqual(
            _confirmed_removal_name("confirm removal of Wireless Mouse"),
            "Wireless Mouse",
        )
        self.assertIsNone(_confirmed_removal_name("remove Wireless Mouse"))