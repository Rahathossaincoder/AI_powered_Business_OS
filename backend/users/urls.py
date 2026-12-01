from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import (
    CurrentOwnerView,
    EmployeeViewSet,
    OwnerRegisterView,
    PermissionViewSet,
    RolePermissionViewSet,
    RoleViewSet,
    UserViewSet,
)

router = DefaultRouter()
router.register(r'users', UserViewSet)
router.register(r'roles', RoleViewSet)
router.register(r'permissions', PermissionViewSet)
router.register(r'role-permissions', RolePermissionViewSet)
router.register(r'employees', EmployeeViewSet)

urlpatterns = [
    path('register/', OwnerRegisterView.as_view(), name='owner-register'),
    path('me/', CurrentOwnerView.as_view(), name='current-owner'),
] + router.urls
