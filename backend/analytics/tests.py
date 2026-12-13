from io import BytesIO
from types import SimpleNamespace
from unittest.mock import Mock, patch
import wave

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import SimpleTestCase
from rest_framework.test import APITestCase

from analytics.ai.ai_service import _validate_read_only_query, execute_sqlite_query
from analytics.ai.whisper_service import transcribe_audio
from core.models import Branch, Organization
from users.models import Employee, User


class ReadOnlyQueryTests(SimpleTestCase):
    def test_only_select_queries_are_allowed(self):
        self.assertIsNone(_validate_read_only_query("SELECT name FROM products"))
        self.assertIsNotNone(_validate_read_only_query("DELETE FROM products"))
        self.assertIsNotNone(_validate_read_only_query("SELECT 1; SELECT 2"))


class AnalyticsChatApiTests(APITestCase):
    def setUp(self):
        self.organization = Organization.objects.create(
            name="Shared Workspace",
            slug="wavespace",
        )
        Branch.objects.create(
            organization=self.organization,
            code="MAIN",
            name="Main branch",
            is_main_branch=True,
        )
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


class AudioTranscriptionApiTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            email="voice@example.com",
            password="voice-test-password",
        )
        self.client.force_authenticate(self.user)

    def test_transcribe_requires_an_audio_upload(self):
        response = self.client.post(
            "/api/analytics/transcribe/",
            {},
            format="multipart",
        )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.data["detail"], "An 'audio' file is required.")

    @patch("analytics.views.transcribe_audio", return_value="spoken words")
    def test_transcribe_returns_the_transcribed_text(self, transcribe):
        response = self.client.post(
            "/api/analytics/transcribe/",
            {"audio": SimpleUploadedFile("voice.webm", b"recorded audio")},
            format="multipart",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data, {"text": "spoken words"})
        transcribe.assert_called_once()


class WhisperServiceTests(SimpleTestCase):
    def test_audio_upload_is_decoded_and_transcribed(self):
        audio_buffer = BytesIO()
        with wave.open(audio_buffer, "wb") as audio_file:
            audio_file.setnchannels(1)
            audio_file.setsampwidth(2)
            audio_file.setframerate(16000)
            audio_file.writeframes(b"\x00\x00" * 1600)

        model = Mock()
        model.transcribe.return_value = (
            [
                SimpleNamespace(text=" Hello"),
                SimpleNamespace(text=" world "),
            ],
            None,
        )

        with patch("analytics.ai.whisper_service._get_model", return_value=model):
            transcript = transcribe_audio(
                SimpleUploadedFile("voice.wav", audio_buffer.getvalue())
            )

        self.assertEqual(transcript, "Hello world")
        model.transcribe.assert_called_once()

    def test_malformed_audio_upload_is_rejected(self):
        with self.assertRaisesMessage(
            ValueError,
            "The uploaded file is not a supported audio recording.",
        ):
            transcribe_audio(SimpleUploadedFile("broken.webm", b"not audio"))