from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.db import IntegrityError, transaction
from django.utils.text import slugify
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


def _create_personal_workspace(user: User) -> Organization:
    """Provision an isolated Organization, Branch, Role, and Employee link for a new user."""
    display_name = user.get_full_name().strip() or user.email.split('@')[0]
    org_name = f"{display_name}'s Workspace"
    base_slug = slugify(f'{display_name}-{user.user_id}')[:140] or f'workspace-{user.user_id}'

    organization = Organization.objects.create(
        name=org_name,
        slug=base_slug,
        email=user.email,
    )
    branch = Branch.objects.create(
        organization=organization,
        code='BR-001',
        name='Main Branch',
        email=user.email,
        is_main_branch=True,
    )
    role = Role.objects.create(
        organization=organization,
        name='Owner',
        description='Workspace owner role',
        is_system_role=True,
    )
    Employee.objects.create(
        organization=organization,
        branch=branch,
        user=user,
        role=role,
        employee_code='EMP-001',
        first_name=user.first_name or display_name,
        last_name=user.last_name or '',
        email=user.email,
        job_title='Owner',
        status='active',
    )
    return organization


def ensure_user_workspace(user: User) -> int:
    """Return the user's organization ID, creating a personal workspace if none exists yet."""
    org_id = get_user_primary_organization_id(user)
    if org_id is not None:
        return org_id

    with transaction.atomic():
        org_id = get_user_primary_organization_id(user)
        if org_id is not None:
            return org_id
        organization = _create_personal_workspace(user)
        return organization.organization_id


class OwnerRegisterView(APIView):
    """Account registration endpoint — allows unique emails, rejects duplicates, creates isolated workspace."""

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
                organization = _create_personal_workspace(user)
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
