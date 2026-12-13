from django.conf import settings
from django.core.exceptions import ImproperlyConfigured, ValidationError
from django.core.validators import validate_email
from django.db import IntegrityError, transaction
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from core.models import Branch, Organization

from .models import Employee, User


def _join_shared_workspace(user):
    organization = Organization.objects.filter(
        slug=settings.SHARED_WORKSPACE_SLUG
    ).first()
    if organization is None:
        raise ImproperlyConfigured(
            f'Configured shared workspace "{settings.SHARED_WORKSPACE_SLUG}" was not found.'
        )
    if not Branch.objects.filter(
        organization=organization,
        is_active=True,
        is_main_branch=True,
    ).exists():
        raise ImproperlyConfigured(
            f'Configured shared workspace "{organization.slug}" has no active main branch.'
        )
    Employee.objects.get_or_create(organization=organization, user=user)
    return organization


def ensure_user_workspace(user):
    employee = (
        Employee.objects.filter(user=user)
        .select_related("organization")
        .first()
    )
    if employee:
        return employee.organization

    with transaction.atomic():
        employee = (
            Employee.objects.filter(user=user)
            .select_related("organization")
            .first()
        )
        if employee:
            return employee.organization
        return _join_shared_workspace(user)


class OwnerRegisterView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        email = request.data.get("email")
        password = request.data.get("password")
        first_name = request.data.get("first_name", "")
        last_name = request.data.get("last_name", "")

        if not isinstance(email, str) or not isinstance(password, str):
            return Response(
                {"detail": "Email and password are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        email = email.strip().lower()
        if not email or not password:
            return Response(
                {"detail": "Email and password are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not isinstance(first_name, str) or not isinstance(last_name, str):
            return Response(
                {"detail": "First and last names must be text."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            validate_email(email)
        except ValidationError:
            return Response(
                {"detail": "Please enter a valid email address."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if len(password) < 6:
            return Response(
                {"detail": "Password must be at least 6 characters long."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if User.objects.filter(email__iexact=email).exists():
            return Response(
                {"detail": "An account with this email already exists."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            with transaction.atomic():
                user = User(
                    email=email,
                    username=email,
                    first_name=first_name.strip(),
                    last_name=last_name.strip(),
                )
                user.set_password(password)
                user.save()
                organization = _join_shared_workspace(user)
        except IntegrityError:
            return Response(
                {"detail": "An account with this email already exists."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(
            {
                "user": {
                    "user_id": user.user_id,
                    "email": user.email,
                    "first_name": user.first_name,
                    "last_name": user.last_name,
                    "is_superuser": user.is_superuser,
                    "organization_id": organization.organization_id,
                    "organization_name": organization.name,
                }
            },
            status=status.HTTP_201_CREATED,
        )


class CurrentOwnerView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        organization = ensure_user_workspace(request.user)
        return Response(
            {
                "user_id": request.user.user_id,
                "email": request.user.email,
                "first_name": request.user.first_name,
                "last_name": request.user.last_name,
                "is_superuser": request.user.is_superuser,
                "organization_id": organization.organization_id,
                "organization_name": organization.name,
            }
        )
