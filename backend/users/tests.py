from django.core.management import call_command
from django.test import TestCase

from .models import User


class UserManagerTests(TestCase):
    def test_create_superuser_uses_email_without_username(self):
        user = User.objects.create_superuser(
            email='admin@example.com',
            password='A-secure-test-password-42',
            first_name='Admin',
            last_name='User',
        )

        self.assertEqual(user.email, 'admin@example.com')
        self.assertTrue(user.is_staff)
        self.assertTrue(user.is_superuser)
        self.assertTrue(user.check_password('A-secure-test-password-42'))

    def test_createsuperuser_command_uses_email_without_username(self):
        call_command(
            'createsuperuser',
            email='admin@example.com',
            first_name='Admin',
            last_name='User',
            interactive=False,
            verbosity=0,
        )

        user = User.objects.get(email='admin@example.com')
        self.assertTrue(user.is_staff)
        self.assertTrue(user.is_superuser)
