from django.conf import settings
from django.core.exceptions import ImproperlyConfigured, ValidationError
from django.core.validators import validate_email
from django.db import IntegrityError, transaction
from rest_framework import status, viewsets
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from backend.permissions import (
    IsAuthenticatedAndActive,
    IsReadOnly,
    OrganizationScopedQuerysetMixin,
    get_user_primary_organization_id,
)
from core.models import Branch, Organization

from .models import Employee, Permission, Role, RolePermission, User
from .serializers import (
    EmployeeSerializer,
    PermissionSerializer,
    RolePermissionSerializer,
    RoleSerializer,
    UserSerializer,
)


def _join_shared_workspace(user: User) -> Organization:
    """Link a user to the configured shared workspace."""
    display_name = user.get_full_name().strip() or user.email.split('@')[0]
    organization = Organization.objects.filter(
        slug=settings.SHARED_WORKSPACE_SLUG,
        is_active=True,
    ).first()
    if organization is None:
        raise ImproperlyConfigured(
            f'Active shared workspace "{settings.SHARED_WORKSPACE_SLUG}" was not found.'
        )

    branch = Branch.objects.filter(
        organization=organization,
        is_active=True,
        is_main_branch=True,
    ).order_by('branch_id').first()
    if branch is None:
        raise ImproperlyConfigured(
            f'Active main branch for shared workspace "{organization.slug}" was not found.'
        )

    role, _ = Role.objects.get_or_create(
        organization=organization,
        name='Owner',
        defaults={
            'description': 'Shared workspace member',
            'is_system_role': True,
        },
    )
    employee_code_prefix = f'USR-{user.user_id}'
    employee_code = employee_code_prefix
    suffix = 1
    while Employee.objects.filter(
        organization=organization,
        employee_code=employee_code,
    ).exists():
        employee_code = f'{employee_code_prefix}-{suffix}'
        suffix += 1

    Employee.objects.create(
        organization=organization,
        branch=branch,
        user=user,
        role=role,
        employee_code=employee_code,
        first_name=user.first_name or display_name,
        last_name=user.last_name or '',
        email=user.email,
        job_title='Owner',
        status='active',
    )
    return organization


def ensure_user_workspace(user: User) -> int:
    """Return the user's organization ID, joining the shared workspace if needed."""
    org_id = get_user_primary_organization_id(user)
    if org_id is not None:
        return org_id

    with transaction.atomic():
        org_id = get_user_primary_organization_id(user)
        if org_id is not None:
            return org_id
        organization = _join_shared_workspace(user)
        return organization.organization_id


class OwnerRegisterView(APIView):
    """Register a unique account and link it to the shared workspace."""

    permission_classes = [AllowAny]

    def get(self, request):
        return Response({'can_register': True})

    def post(self, request):
        email = (request.data.get('email') or '').strip().lower()
        password = request.data.get('password') or ''
        first_name = (request.data.get('first_name') or '').strip()
        last_name = (request.data.get('last_name') or '').strip()

        if not email or not password:
            return Response(
                {'detail': 'Email and password are required.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            validate_email(email)
        except ValidationError:
            return Response(
                {'detail': 'Please enter a valid email address.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if len(password) < 6:
            return Response(
                {'detail': 'Password must be at least 6 characters long.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if User.objects.filter(email__iexact=email).exists():
            return Response(
                {'detail': 'An account with this email already exists.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            with transaction.atomic():
                user = User(
                    email=email,
                    username=email,
                    first_name=first_name,
                    last_name=last_name,
                    is_active=True,
                    is_staff=False,
                    is_superuser=False,
                )
                user.set_password(password)
                user.save()
                organization = _join_shared_workspace(user)
        except IntegrityError:
            return Response(
                {'detail': 'An account with this email already exists.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(
            {
                'user': {
                    'user_id': user.user_id,
                    'email': user.email,
                    'first_name': user.first_name,
                    'last_name': user.last_name,
                    'is_superuser': user.is_superuser,
                    'organization_id': organization.organization_id,
                    'organization_name': organization.name,
                },
            },
            status=status.HTTP_201_CREATED,
        )


class CurrentOwnerView(APIView):
    """Return the authenticated active user's profile and workspace info."""

    def get(self, request):
        user = request.user
        org_id = ensure_user_workspace(user)
        org_name = (
            Organization.objects.filter(organization_id=org_id)
            .values_list('name', flat=True)
            .first()
        )
        return Response(
            {
                'user_id': user.user_id,
                'email': user.email,
                'first_name': user.first_name,
                'last_name': user.last_name,
                'is_superuser': user.is_superuser,
                'organization_id': org_id,
                'organization_name': org_name,
            }
        )


class UserViewSet(viewsets.ModelViewSet):
    queryset = User.objects.all()
    serializer_class = UserSerializer

    def get_queryset(self):
        return User.objects.filter(pk=self.request.user.pk)


class RoleViewSet(OrganizationScopedQuerysetMixin, viewsets.ModelViewSet):
    queryset = Role.objects.all()
    serializer_class = RoleSerializer


class PermissionViewSet(viewsets.ModelViewSet):
    queryset = Permission.objects.all()
    serializer_class = PermissionSerializer
    permission_classes = [IsAuthenticatedAndActive, IsReadOnly]


class RolePermissionViewSet(OrganizationScopedQuerysetMixin, viewsets.ModelViewSet):
    queryset = RolePermission.objects.all()
    serializer_class = RolePermissionSerializer
    organization_lookup = 'role__organization_id'


class EmployeeViewSet(OrganizationScopedQuerysetMixin, viewsets.ModelViewSet):
    queryset = Employee.objects.all()
    serializer_class = EmployeeSerializer
