from __future__ import annotations

from typing import Any

from django.conf import settings
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import BasePermission, SAFE_METHODS


def _is_authenticated(user: Any) -> bool:
    """Return True if the request has a logged-in user."""
    return bool(user and getattr(user, 'is_authenticated', False))


def get_user_organization_ids(user: Any) -> set[int]:
    """Return the set of organization IDs belonging to an authenticated user."""
    if not _is_authenticated(user):
        return set()

    employees = getattr(user, 'employees', None)
    if employees is None:
        return set()

    return set(
        employees.filter(organization__isnull=False)
        .values_list('organization_id', flat=True)
        .distinct()
    )


def get_user_primary_organization_id(user: Any) -> int | None:
    """Return the user's primary organization ID, or None if not linked."""
    if not _is_authenticated(user):
        return None

    employees = getattr(user, 'employees', None)
    if employees is None:
        return None

    return (
        employees.filter(organization__isnull=False)
        .order_by('employee_id')
        .values_list('organization_id', flat=True)
        .first()
    )


class OrganizationScopedQuerysetMixin:
    """Restrict a ViewSet's queryset and writes strictly to the logged-in user's organization(s)."""

    organization_lookup: str = 'organization_id'

    def get_queryset(self):
        queryset = super().get_queryset()
        org_ids = get_user_organization_ids(getattr(self.request, 'user', None))
        if not org_ids:
            return queryset.none()
        return queryset.filter(**{f'{self.organization_lookup}__in': org_ids})

    def _validate_organization_write(self, serializer):
        org_ids = get_user_organization_ids(getattr(self.request, 'user', None))
        if not org_ids:
            raise PermissionDenied('Your account is not linked to an organization.')

        organization = serializer.validated_data.get('organization')
        if organization is not None and organization.pk not in org_ids:
            raise PermissionDenied('You cannot access or modify another organization\'s data.')

    def perform_create(self, serializer):
        self._validate_organization_write(serializer)
        super().perform_create(serializer)

    def perform_update(self, serializer):
        self._validate_organization_write(serializer)
        super().perform_update(serializer)


class IsAuthenticatedAndActive(BasePermission):
    """Allow access only to authenticated users whose account is active."""

    message = 'Authentication required and account must be active.'

    def has_permission(self, request: Any, view: Any) -> bool:
        user = getattr(request, 'user', None)
        return _is_authenticated(user) and bool(getattr(user, 'is_active', False))


class IsOwner(BasePermission):
    """Allow access only to the single application owner.

    - If settings.APP_OWNER_EMAIL is set, only that exact email is allowed.
    - Otherwise, only a Django superuser account is allowed.
    """

    message = 'Only the application owner is allowed to access this resource.'

    def has_permission(self, request: Any, view: Any) -> bool:
        user = getattr(request, 'user', None)
        if not _is_authenticated(user) or not getattr(user, 'is_active', False):
            return False

        owner_email = (getattr(settings, 'APP_OWNER_EMAIL', '') or '').strip().lower()
        if owner_email:
            user_email = (getattr(user, 'email', '') or '').strip().lower()
            return user_email == owner_email

        return bool(getattr(user, 'is_superuser', False))


class IsReadOnly(BasePermission):
    """Allow only safe HTTP methods (GET, HEAD, OPTIONS)."""

    message = 'This endpoint is read-only.'

    def has_permission(self, request: Any, view: Any) -> bool:
        return request.method in SAFE_METHODS


__all__ = [
    'get_user_organization_ids',
    'get_user_primary_organization_id',
    'OrganizationScopedQuerysetMixin',
    'IsAuthenticatedAndActive',
    'IsOwner',
    'IsReadOnly',
]
