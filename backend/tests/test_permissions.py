from types import SimpleNamespace
from unittest.mock import patch

from django.test import SimpleTestCase, TestCase, override_settings
from rest_framework.test import APIRequestFactory, force_authenticate

from analytics.ai.ai_service import execute_sqlite_query
from analytics.views import AnalyticsChatView
from backend.permissions import (
    IsAuthenticatedAndActive,
    IsOwner,
    IsReadOnly,
    get_user_primary_organization_id,
)
from catalog.models import Category, Product
from catalog.views import ProductViewSet
from core.models import Branch, Organization
from inventory.models import Inventory
from inventory.views import InventoryViewSet
from users.models import User
from users.views import CurrentOwnerView, OwnerRegisterView


class PermissionClassesTests(SimpleTestCase):
    def test_authenticated_and_active_allows_active_user(self):
        request = SimpleNamespace(
            user=SimpleNamespace(is_authenticated=True, is_active=True)
        )
        self.assertTrue(IsAuthenticatedAndActive().has_permission(request, None))

    def test_authenticated_and_active_rejects_inactive_and_anonymous(self):
        inactive_req = SimpleNamespace(
            user=SimpleNamespace(is_authenticated=True, is_active=False)
        )
        anon_req = SimpleNamespace(
            user=SimpleNamespace(is_authenticated=False, is_active=True)
        )
        self.assertFalse(IsAuthenticatedAndActive().has_permission(inactive_req, None))
        self.assertFalse(IsAuthenticatedAndActive().has_permission(anon_req, None))

    @override_settings(APP_OWNER_EMAIL='')
    def test_is_owner_defaults_to_superuser(self):
        superuser_req = SimpleNamespace(
            user=SimpleNamespace(is_authenticated=True, is_active=True, is_superuser=True)
        )
        regular_req = SimpleNamespace(
            user=SimpleNamespace(is_authenticated=True, is_active=True, is_superuser=False)
        )
        self.assertTrue(IsOwner().has_permission(superuser_req, None))
        self.assertFalse(IsOwner().has_permission(regular_req, None))

    @override_settings(APP_OWNER_EMAIL='rahat@gmail.com')
    def test_is_owner_matches_configured_email(self):
        owner_req = SimpleNamespace(
            user=SimpleNamespace(
                is_authenticated=True,
                is_active=True,
                is_superuser=False,
                email='RAHAT@gmail.com',
            )
        )
        other_req = SimpleNamespace(
            user=SimpleNamespace(
                is_authenticated=True,
                is_active=True,
                is_superuser=True,
                email='someoneelse@gmail.com',
            )
        )
        self.assertTrue(IsOwner().has_permission(owner_req, None))
        self.assertFalse(IsOwner().has_permission(other_req, None))

    def test_is_read_only_permits_only_safe_methods(self):
        for method in ('GET', 'HEAD', 'OPTIONS'):
            self.assertTrue(IsReadOnly().has_permission(SimpleNamespace(method=method), None))
        for method in ('POST', 'PUT', 'PATCH', 'DELETE'):
            self.assertFalse(IsReadOnly().has_permission(SimpleNamespace(method=method), None))


class AccountRegisterAndIsolationTests(TestCase):
    def setUp(self):
        self.factory = APIRequestFactory()
        self.register_view = OwnerRegisterView.as_view()

    def _register_user(self, first_name: str, last_name: str, email: str, password: str = 'secret123'):
        return self.register_view(
            self.factory.post(
                '/api/users/register/',
                {
                    'first_name': first_name,
                    'last_name': last_name,
                    'email': email,
                    'password': password,
                },
                format='json',
            )
        )

    def test_different_emails_get_separate_workspaces_and_duplicate_email_is_blocked(self):
        res_a = self._register_user('Person', 'A', 'person.a@gmail.com')
        res_b = self._register_user('Person', 'B', 'person.b@gmail.com')
        dup_res = self._register_user('Copy', 'A', 'PERSON.A@gmail.com')

        self.assertEqual(res_a.status_code, 201)
        self.assertEqual(res_b.status_code, 201)
        self.assertEqual(dup_res.status_code, 400)
        self.assertIn('already exists', dup_res.data['detail'].lower())

        org_a = res_a.data['user']['organization_id']
        org_b = res_b.data['user']['organization_id']
        self.assertIsNotNone(org_a)
        self.assertIsNotNone(org_b)
        self.assertNotEqual(org_a, org_b)

    def test_person_a_cannot_see_person_b_inventory_in_ai_or_api(self):
        res_a = self._register_user('Person', 'A', 'a@example.com')
        res_b = self._register_user('Person', 'B', 'b@example.com')

        user_a = User.objects.get(email='a@example.com')
        user_b = User.objects.get(email='b@example.com')
        org_a = Organization.objects.get(organization_id=res_a.data['user']['organization_id'])
        org_b = Organization.objects.get(organization_id=res_b.data['user']['organization_id'])
        branch_a = Branch.objects.get(organization=org_a)
        branch_b = Branch.objects.get(organization=org_b)

        # Person A has 15 units of Widget Y
        cat_a = Category.objects.create(organization=org_a, name='Cat A', slug='cat-a')
        prod_a = Product.objects.create(
            organization=org_a, category=cat_a, sku='SKU-Y', name='Widget Y'
        )
        Inventory.objects.create(
            organization=org_a, branch=branch_a, product=prod_a, quantity=15
        )

        # Person B has 99 units of Gadget C
        cat_b = Category.objects.create(organization=org_b, name='Cat B', slug='cat-b')
        prod_b = Product.objects.create(
            organization=org_b, category=cat_b, sku='SKU-C', name='Gadget C'
        )
        Inventory.objects.create(
            organization=org_b, branch=branch_b, product=prod_b, quantity=99
        )

        # 1) AI SQL isolation check: Person A only sees Widget Y (15), NEVER Gadget C (99)
        query = (
            "SELECT p.name, i.quantity FROM inventory i "
            "JOIN products p ON p.product_id = i.product_id"
        )
        ai_result_a = execute_sqlite_query(query, organization_id=org_a.organization_id)
        self.assertIn('Widget Y', ai_result_a)
        self.assertIn('15', ai_result_a)
        self.assertNotIn('Gadget C', ai_result_a)
        self.assertNotIn('99', ai_result_a)

        # Even an explicit attempt to query Person B's organization_id returns 0 rows
        cross_tenant_attempt = execute_sqlite_query(
            f"SELECT * FROM inventory WHERE organization_id = {org_b.organization_id}",
            organization_id=org_a.organization_id,
        )
        self.assertIn('0 rows', cross_tenant_attempt)

        # Sensitive users table is not even exposed inside the AI sandbox
        users_table_attempt = execute_sqlite_query(
            "SELECT * FROM users",
            organization_id=org_a.organization_id,
        )
        self.assertIn('no such table', users_table_attempt.lower())

        # Person B only sees Gadget C (99), NEVER Widget Y (15)
        ai_result_b = execute_sqlite_query(query, organization_id=org_b.organization_id)
        self.assertIn('Gadget C', ai_result_b)
        self.assertIn('99', ai_result_b)
        self.assertNotIn('Widget Y', ai_result_b)
        self.assertNotIn('15', ai_result_b)

        # 2) REST API isolation check: InventoryViewSet & ProductViewSet
        inv_list_view = InventoryViewSet.as_view({'get': 'list'})
        req_inv_a = self.factory.get('/api/inventory/inventory/')
        force_authenticate(req_inv_a, user=user_a)
        inv_res_a = inv_list_view(req_inv_a)
        self.assertEqual(inv_res_a.status_code, 200)
        self.assertEqual(len(inv_res_a.data), 1)
        self.assertEqual(inv_res_a.data[0]['quantity'], 15)

        prod_list_view = ProductViewSet.as_view({'get': 'list'})
        req_prod_b = self.factory.get('/api/catalog/products/')
        force_authenticate(req_prod_b, user=user_b)
        prod_res_b = prod_list_view(req_prod_b)
        self.assertEqual(prod_res_b.status_code, 200)
        self.assertEqual(len(prod_res_b.data), 1)
        self.assertEqual(prod_res_b.data[0]['name'], 'Gadget C')

        # 3) AnalyticsChatView requires auth & binds organization_id strictly to request.user
        chat_view = AnalyticsChatView.as_view()
        anon_chat = chat_view(
            self.factory.post('/api/analytics/chat/', {'message': 'hi'}, format='json')
        )
        self.assertEqual(anon_chat.status_code, 401)

        with patch('analytics.views.query_database_assistant', return_value='15 units') as mock_ai:
            auth_req = self.factory.post(
                '/api/analytics/chat/',
                {'message': 'how much inventory do I have?'},
                format='json',
            )
            force_authenticate(auth_req, user=user_a)
            chat_res = chat_view(auth_req)
            self.assertEqual(chat_res.status_code, 200)
            mock_ai.assert_called_once_with(
                'how much inventory do I have?',
                organization_id=get_user_primary_organization_id(user_a),
                branch_id=None,
            )

        # 4) CurrentOwnerView returns the user's own profile & workspace
        me_view = CurrentOwnerView.as_view()
        me_req = self.factory.get('/api/users/me/')
        force_authenticate(me_req, user=user_a)
        me_res = me_view(me_req)
        self.assertEqual(me_res.status_code, 200)
        self.assertEqual(me_res.data['organization_id'], org_a.organization_id)
