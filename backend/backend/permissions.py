
from __future__ import annotations
# def add(a: int, b: int) -> int:
#     return a + b
# a: int means a is expected to be an integer.
# b: int means b is expected to be an integer.
# -> int means the function is expected to return an integer.

from typing import Any
# This means:
# - user: Any → the user parameter can be of any type, according to the annotation.
# - -> list[int] → the function is expected to return a list of integers.
# Note that Any is mainly for type checking and editor assistance. It does not automatically validate the value at runtime.
from django.conf import settings
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import BasePermission, SAFE_METHODS


# Checks whether a user is logged in.
# getattr() safely reads an attribute; False is used if it doesn't exist.
# bool() converts the result into True or False.
# CARE: Authentication only tells us who the user is, not what they can access.
def _is_authenticated(user: Any) -> bool:
    return bool(user and getattr(user, 'is_authenticated', False))


# Returns all organization IDs associated with a user.
# Example: {101, 205} means the user belongs to organizations 101 and 205.
# CARE: This is important for multi-tenant data isolation.
def get_user_organization_ids(user: Any) -> set[int]:

    # Unauthenticated users cannot belong to an accessible organization.
    if not _is_authenticated(user):
        return set()

    # Gets all employee records connected to this user.
    # 'employees' comes from the related_name in the Employee model.
    # Example: user.employees
    employees = getattr(user, 'employees', None)

    # If the relationship doesn't exist, return an empty set.
    if employees is None:
        return set()

    return set(
        employees.filter(organization__isnull=False)  # Ignore employees without an organization.
        .values_list('organization_id', flat=True)    # Retrieve only organization IDs, not full objects.
        .distinct()                                   # Remove duplicate organization IDs.
    )
    # CARE:
    # Understand ForeignKey relationships, related_name, filter(),
    # values_list(), flat=True and distinct().


# Returns one organization ID considered the user's primary organization.
# Returns None if the user has no organization.
def get_user_primary_organization_id(user: Any) -> int | None:

    if not _is_authenticated(user):
        return None

    employees = getattr(user, 'employees', None)
    if employees is None:
        return None

    return (
        employees.filter(organization__isnull=False)
        .order_by('employee_id')                       # Sort employees by employee_id.
        .values_list('organization_id', flat=True)    # Get organization IDs only.
        .first()                                       # Return the first ID, or None.
    )

    # CARE:
    # This does not identify a formally designated primary organization.
    # It simply chooses the organization linked to the first employee record.


# A reusable class (mixin) that restricts database records to the
# organizations associated with the logged-in user.
# It can be added to Django REST Framework ViewSets.
class OrganizationScopedQuerysetMixin:

    # The database field used to identify an object's organization.
    # Default: organization_id.
    organization_lookup: str = 'organization_id'

    # Controls which database records the user can retrieve.
    def get_queryset(self):

        # Get the original queryset from the parent ViewSet.
        queryset = super().get_queryset()

        # Find all organization IDs belonging to the current user.
        org_ids = get_user_organization_ids(
            getattr(self.request, 'user', None)
        )

        # If the user has no organization, return zero records.
        if not org_ids:
            return queryset.none()

        # Return only records belonging to the user's organizations.
        # Example SQL logic: WHERE organization_id IN (101, 205).
        return queryset.filter(
            **{f'{self.organization_lookup}__in': org_ids}
        )

        # CARE:
        # Queryset filtering is a major security boundary.
        # Every relevant ViewSet must actually use this mixin.
        # Also ensure every model has the correct organization relationship.

    # Checks whether the user is allowed to create or update a record
    # using the organization provided in the serializer.
    def _validate_organization_write(self, serializer):

        # Get the organizations the current user belongs to.
        org_ids = get_user_organization_ids(
            getattr(self.request, 'user', None)
        )

        # Reject users who are not linked to any organization.
        if not org_ids:
            raise PermissionDenied(
                'Your account is not linked to an organization.'
            )

        # Get the organization submitted through the API.
        # validated_data contains data that passed serializer validation.
        organization = serializer.validated_data.get('organization')

        # If an organization was supplied, check whether the user belongs to it.
        if organization is not None and organization.pk not in org_ids:
            raise PermissionDenied(
                'You cannot access or modify another organization\'s data.'
            )

        # CARE:
        # Never blindly trust organization IDs sent by the frontend.
        # Consider assigning the organization server-side.
        # Also handle missing organization values when the field is required.

    # Runs when a new database record is created through the ViewSet.
    def perform_create(self, serializer):

        # Check organization access before saving.
        self._validate_organization_write(serializer)

        # Let the parent ViewSet save the record.
        super().perform_create(serializer)

    # Runs when an existing database record is updated.
    def perform_update(self, serializer):

        # Validate the organization before updating.
        self._validate_organization_write(serializer)

        # Let the parent ViewSet perform the update.
        super().perform_update(serializer)

        # CARE:
        # The existing object's access must also be protected.
        # get_queryset() helps ensure that users cannot retrieve
        # objects belonging to another organization.


# Custom DRF permission class.
# Allows only users who are both authenticated and active.
class IsAuthenticatedAndActive(BasePermission):

    # Message returned when permission is denied.
    message = 'Authentication required and account must be active.'

    # DRF calls this method to decide whether the request is allowed.
    def has_permission(self, request: Any, view: Any) -> bool:

        # Get the user making the API request.
        user = getattr(request, 'user', None)

        # Both conditions must be True:
        # 1. User must be authenticated.
        # 2. User's account must be active.
        return (
            _is_authenticated(user)
            and bool(getattr(user, 'is_active', False))
        )

        # CARE:
        # Authentication and authorization are different concepts.
        # This checks identity and account status, not organization access.


# Allows access only to the application's designated owner.
class IsOwner(BasePermission):

    message = 'Only the application owner is allowed to access this resource.'

    def has_permission(self, request: Any, view: Any) -> bool:

        # Get the current user.
        user = getattr(request, 'user', None)

        # Owner must also be logged in and have an active account.
        if not _is_authenticated(user) or not getattr(user, 'is_active', False):
            return False

        # Read the configured owner email from Django settings.
        # strip() removes surrounding spaces.
        # lower() makes comparison case-insensitive.
        owner_email = (
            getattr(settings, 'APP_OWNER_EMAIL', '') or ''
        ).strip().lower()

        # If an owner email is configured, compare it with the user's email.
        if owner_email:
            user_email = (
                getattr(user, 'email', '') or ''
            ).strip().lower()

            return user_email == owner_email

        # If no owner email is configured, only a Django superuser
        # is allowed to access this resource.
        return bool(getattr(user, 'is_superuser', False))

        # CARE:
        # Owner email comparison is only safe if email ownership is verified
        # and users cannot arbitrarily change their email.
        # This permission controls platform ownership, not business ownership.


# Allows users to read data but prevents modifications.
class IsReadOnly(BasePermission):

    message = 'This endpoint is read-only.'

    def has_permission(self, request: Any, view: Any) -> bool:

        # SAFE_METHODS contains GET, HEAD and OPTIONS.
        # These methods are considered safe because they should not
        # modify server-side data.
        return request.method in SAFE_METHODS

        # CARE:
        # This is useful for your Business OS AI Analyst API.
        # However, it does not automatically restrict which data
        # the user can read. Organization filtering is still necessary.


# Defines which names are exposed when using:
# from permissions import *
__all__ = [
    'get_user_organization_ids',
    'get_user_primary_organization_id',
    'OrganizationScopedQuerysetMixin',
    'IsAuthenticatedAndActive',
    'IsOwner',
    'IsReadOnly',
]
