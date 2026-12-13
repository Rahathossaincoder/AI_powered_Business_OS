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
from users.models import Employee, Role, User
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
        self.shared_org = Organization.objects.create(
            name='Wavespace HQ',
            slug='wavespace-hq',
        )
        self.shared_branch = Branch.objects.create(
            organization=self.shared_org,
            code='BR-001',
            name='Main Branch',
            is_main_branch=True,
        )
        self.shared_role = Role.objects.create(
            organization=self.shared_org,
            name='Owner',
            description='Shared workspace member',
            is_system_role=True,
        )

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

    def test_new_accounts_join_shared_workspace_and_duplicate_email_is_blocked(self):
        res_a = self._register_user('Person', 'A', 'person.a@gmail.com')
        res_b = self._register_user('Person', 'B', 'person.b@gmail.com')
        dup_res = self._register_user('Copy', 'A', 'PERSON.A@gmail.com')

        self.assertEqual(res_a.status_code, 201)
        self.assertEqual(res_b.status_code, 201)
        self.assertEqual(dup_res.status_code, 400)
        self.assertIn('already exists', dup_res.data['detail'].lower())

        org_a = res_a.data['user']['organization_id']
        org_b = res_b.data['user']['organization_id']
        self.assertEqual(org_a, self.shared_org.organization_id)
        self.assertEqual(org_b, self.shared_org.organization_id)

        user_a = User.objects.get(email='person.a@gmail.com')
        employee_a = Employee.objects.get(user=user_a)
        self.assertEqual(employee_a.organization, self.shared_org)
        self.assertEqual(employee_a.branch, self.shared_branch)
        self.assertEqual(employee_a.role, self.shared_role)

        category = Category.objects.create(
            organization=self.shared_org,
            name='Shared Category',
            slug='shared-category',
        )
        Product.objects.create(
            organization=self.shared_org,
            category=category,
            sku='SHARED-001',
            name='Shared Product',
            cost_price=10,
            selling_price=20,
        )
        product_list_view = ProductViewSet.as_view({'get': 'list'})
        request = self.factory.get('/api/catalog/products/')
        force_authenticate(request, user=user_a)
        response = product_list_view(request)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['count'], 1)
        self.assertEqual(response.data['results'][0]['name'], 'Shared Product')

    def _create_member_in_organization(self, first_name: str, email: str, slug: str):
        user = User.objects.create_user(
            email=email,
            password='secret123',
            first_name=first_name,
        )
        organization = Organization.objects.create(name=slug, slug=slug)
        branch = Branch.objects.create(
            organization=organization,
            code='BR-001',
            name='Main Branch',
            is_main_branch=True,
        )
        role = Role.objects.create(
            organization=organization,
            name='Owner',
            is_system_role=True,
        )
        Employee.objects.create(
            organization=organization,
            branch=branch,
            user=user,
            role=role,
            employee_code=f'EMP-{user.user_id}',
            first_name=first_name,
            email=email,
        )
        return user, organization, branch

    def test_person_a_cannot_see_person_b_inventory_in_ai_or_api(self):
        user_a, org_a, branch_a = self._create_member_in_organization(
            'Person A', 'a@example.com', 'person-a-workspace'
        )
        user_b, org_b, branch_b = self._create_member_in_organization(
            'Person B', 'b@example.com', 'person-b-workspace'
        )

        # Person A has 15 units of Widget Y
        cat_a = Category.objects.create(organization=org_a, name='Cat A', slug='cat-a')
        prod_a = Product.objects.create(
            organization=org_a,
            category=cat_a,
            sku='SKU-Y',
            name='Widget Y',
            cost_price=10,
            selling_price=20,
        )
        Inventory.objects.create(
            organization=org_a, branch=branch_a, product=prod_a, quantity=15
        )

        # Person B has 99 units of Gadget C
        cat_b = Category.objects.create(organization=org_b, name='Cat B', slug='cat-b')
        prod_b = Product.objects.create(
            organization=org_b,
            category=cat_b,
            sku='SKU-C',
            name='Gadget C',
            cost_price=10,
            selling_price=20,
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
        self.assertEqual(inv_res_a.data['count'], 1)
        self.assertEqual(inv_res_a.data['results'][0]['quantity'], 15)

        prod_list_view = ProductViewSet.as_view({'get': 'list'})
        req_prod_b = self.factory.get('/api/catalog/products/')
        force_authenticate(req_prod_b, user=user_b)
        prod_res_b = prod_list_view(req_prod_b)
        self.assertEqual(prod_res_b.status_code, 200)
        self.assertEqual(prod_res_b.data['count'], 1)
        self.assertEqual(prod_res_b.data['results'][0]['name'], 'Gadget C')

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
