from rest_framework import viewsets

from backend.permissions import OrganizationScopedQuerysetMixin

from .models import Customer
from .serializers import CustomerSerializer


class CustomerViewSet(OrganizationScopedQuerysetMixin, viewsets.ModelViewSet):
    queryset = Customer.objects.all()
    serializer_class = CustomerSerializer
