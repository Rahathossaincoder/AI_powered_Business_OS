from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

from core.models import Branch, Organization
from users.models import Employee

User = get_user_model()


class JwtAuthenticationTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="api-user",
            email="api@example.com",
            password="test-password",
        )
        organization = Organization.objects.create(name="Wavespace", slug="wavespace")
        Branch.objects.create(
            organization=organization,
            code="MAIN",
            name="Main branch",
            is_main_branch=True,
        )
        Employee.objects.create(organization=organization, user=self.user)

    def test_access_token_authenticates_api_requests(self):
        token_response = self.client.post(
            "/api/auth/token/",
            {"email": "api@example.com", "password": "test-password"},
            format="json",
        )

        self.assertEqual(token_response.status_code, 200, token_response.data)
        self.assertIn("access", token_response.data)
        self.assertIn("refresh", token_response.data)

        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {token_response.data['access']}"
        )
        response = self.client.get("/api/categories/")

        self.assertEqual(response.status_code, 200, response.data)

        refresh_response = self.client.post(
            "/api/auth/token/refresh/",
            {"refresh": token_response.data["refresh"]},
            format="json",
        )
        self.assertEqual(refresh_response.status_code, 200, refresh_response.data)
        self.assertIn("access", refresh_response.data)

    def test_owner_registration_joins_the_shared_workspace(self):
        response = self.client.post(
            "/api/users/register/",
            {
                "first_name": "New",
                "last_name": "Owner",
                "email": "new-owner@example.com",
                "password": "new-password",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 201, response.data)
        user = User.objects.get(email="new-owner@example.com")
        self.assertTrue(user.check_password("new-password"))
        employee = Employee.objects.get(user=user)
        self.assertEqual(employee.organization.slug, "wavespace")
        self.assertEqual(Organization.objects.count(), 1)
        self.assertTrue(
            employee.organization.branches.filter(is_main_branch=True).exists()
        )

    def test_registration_rejects_duplicate_email_case_insensitively(self):
        response = self.client.post(
            "/api/users/register/",
            {
                "email": "API@example.com",
                "password": "new-password",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("already exists", response.data["detail"])

    def test_current_owner_returns_the_authenticated_users_workspace(self):
        token_response = self.client.post(
            "/api/auth/token/",
            {"email": "api@example.com", "password": "test-password"},
            format="json",
        )
        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {token_response.data['access']}"
        )

        response = self.client.get("/api/users/me/")

        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["email"], self.user.email)
        self.assertEqual(response.data["organization_name"], "Wavespace")
