from django.db.models import Count, DecimalField, Q, Sum, Value
from django.db.models.functions import Coalesce
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.filters import OrderingFilter, SearchFilter
from rest_framework.response import Response

from catalog.pagination import StandardPagination
from catalog.tenant import OrganizationScopedMixin

from .models import Customer
from .serializers import CustomerSerializer


class CustomerViewSet(OrganizationScopedMixin, viewsets.ModelViewSet):
    """Customers of the logged-in user's organization.

    The organization is decided by the backend, the frontend never sends it.
    DELETE does not remove the row, it only marks the customer inactive.
    """

    serializer_class = CustomerSerializer
    pagination_class = StandardPagination
    filter_backends = [SearchFilter, OrderingFilter]
    search_fields = ["customer_code", "name", "email", "phone", "city"]
    ordering_fields = ["name", "customer_code", "created_at", "orders_count", "total_spent"]
    ordering = ["name"]

    def base_queryset(self):
        return Customer.objects.filter(organization=self.organization).annotate(
            orders_count=Count("orders"),
            total_spent=Coalesce(
                Sum("orders__total_amount", filter=Q(orders__status="COMPLETED")),
                Value(0),
                output_field=DecimalField(max_digits=14, decimal_places=2),
            ),
        )

    def get_queryset(self):
        qs = self.base_queryset()
        status = self.request.query_params.get("status")
        if status == "active":
            qs = qs.filter(is_active=True)
        elif status == "inactive":
            qs = qs.filter(is_active=False)
        return qs

    def _reload(self, serializer):
        serializer.instance = self.base_queryset().get(pk=serializer.instance.pk)

    def perform_create(self, serializer):
        serializer.save(organization=self.organization)
        self._reload(serializer)

    def perform_update(self, serializer):
        serializer.save()
        self._reload(serializer)

    def perform_destroy(self, instance):
        instance.is_active = False
        instance.save(update_fields=["is_active", "updated_at"])

    @action(detail=False, methods=["get"])
    def summary(self, request):
        qs = Customer.objects.filter(organization=self.organization)
        return Response(
            qs.aggregate(
                total=Count("pk"),
                active=Count("pk", filter=Q(is_active=True)),
                inactive=Count("pk", filter=Q(is_active=False)),
            )
        )
