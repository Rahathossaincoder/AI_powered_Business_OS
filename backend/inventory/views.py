from rest_framework import viewsets

from backend.permissions import OrganizationScopedQuerysetMixin

from .models import Inventory, InventoryTransaction
from .serializers import InventorySerializer, InventoryTransactionSerializer


class InventoryViewSet(OrganizationScopedQuerysetMixin, viewsets.ModelViewSet):
    queryset = Inventory.objects.all()
    serializer_class = InventorySerializer


class InventoryTransactionViewSet(OrganizationScopedQuerysetMixin, viewsets.ModelViewSet):
    queryset = InventoryTransaction.objects.all()
    serializer_class = InventoryTransactionSerializer
