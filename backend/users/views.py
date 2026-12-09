from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.db import IntegrityError, transaction
from django.utils.text import slugify
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from core.models import Branch, Organization

from .models import Employee, User


def _create_personal_workspace(user):
    display_name = user.get_full_name().strip() or user.email.split("@")[0]
    organization = Organization.objects.create(
        name=f"{display_name}'s Workspace",
        slug=slugify(f"{display_name}-{user.user_id}")[:150]
        or f"workspace-{user.user_id}",
        email=user.email,
    )
    Branch.objects.create(
        organization=organization,
        code="BR-001",
        name="Main Branch",
        email=user.email,
        is_main_branch=True,
    )
    Employee.objects.create(organization=organization, user=user)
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
        return _create_personal_workspace(user)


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
                organization = _create_personal_workspace(user)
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
