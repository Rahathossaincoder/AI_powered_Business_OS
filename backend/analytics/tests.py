from unittest.mock import patch

from django.test import SimpleTestCase
from rest_framework.test import APITestCase

from analytics.ai.ai_service import _validate_read_only_query, execute_sqlite_query
from core.models import Organization
from users.models import Employee, User


class ReadOnlyQueryTests(SimpleTestCase):
    def test_only_select_queries_are_allowed(self):
        self.assertIsNone(_validate_read_only_query("SELECT name FROM products"))
        self.assertIsNotNone(_validate_read_only_query("DELETE FROM products"))
        self.assertIsNotNone(_validate_read_only_query("SELECT 1; SELECT 2"))


class AnalyticsChatApiTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            email="analyst@example.com",
            password="test-password",
        )

    def test_chat_requires_authentication(self):
        response = self.client.post(
            "/api/analytics/chat/",
            {"message": "How many products do I have?"},
            format="json",
        )

        self.assertEqual(response.status_code, 403)

    def test_chat_requires_a_non_empty_message(self):
        self.client.force_authenticate(self.user)

        response = self.client.post(
            "/api/analytics/chat/",
            {"message": "  "},
            format="json",
        )

        self.assertEqual(response.status_code, 400)

    @patch("analytics.views.query_database_assistant", return_value="There are no products yet.")
    def test_chat_returns_the_assistant_answer_for_the_signed_in_workspace(self, _assistant):
        self.client.force_authenticate(self.user)

        response = self.client.post(
            "/api/analytics/chat/",
            {"message": "How many products do I have?"},
            format="json",
        )

        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["message"]["content"], "There are no products yet.")
        self.assertTrue(Employee.objects.filter(user=self.user).exists())

    def test_database_queries_only_receive_the_selected_organization(self):
        organization = Organization.objects.create(
            name="Private Workspace",
            slug="private-workspace",
        )
        Organization.objects.create(name="Other Workspace", slug="other-workspace")

        result = execute_sqlite_query(
            "SELECT name FROM organizations",
            organization_id=organization.organization_id,
        )

        self.assertIn("Private Workspace", result)
        self.assertNotIn("Other Workspace", result)