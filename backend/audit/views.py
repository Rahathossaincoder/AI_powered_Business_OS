from rest_framework import viewsets

from backend.permissions import IsAuthenticatedAndActive, IsReadOnly, OrganizationScopedQuerysetMixin

from .models import AuditLog
from .serializers import AuditLogSerializer


class AuditLogViewSet(OrganizationScopedQuerysetMixin, viewsets.ModelViewSet):
    queryset = AuditLog.objects.all()
    serializer_class = AuditLogSerializer
    permission_classes = [IsAuthenticatedAndActive, IsReadOnly]
