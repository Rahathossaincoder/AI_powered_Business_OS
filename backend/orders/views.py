from rest_framework import viewsets

from backend.permissions import OrganizationScopedQuerysetMixin

from .models import Order, OrderItem
from .serializers import OrderItemSerializer, OrderSerializer


class OrderViewSet(OrganizationScopedQuerysetMixin, viewsets.ModelViewSet):
    queryset = Order.objects.all()
    serializer_class = OrderSerializer


class OrderItemViewSet(OrganizationScopedQuerysetMixin, viewsets.ModelViewSet):
    queryset = OrderItem.objects.all()
    serializer_class = OrderItemSerializer
    organization_lookup = 'order__organization_id'
