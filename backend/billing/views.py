from django.db.models import Count, DecimalField, Q, Sum, Value
from django.db.models.functions import Coalesce
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.filters import OrderingFilter, SearchFilter
from rest_framework.response import Response

from catalog.pagination import StandardPagination
from catalog.tenant import OrganizationScopedMixin

from .models import Invoice, Payment, Receipt
from .pdf import pdf_response
from .serializers import InvoiceSerializer, PaymentSerializer, ReceiptSerializer


class PaymentViewSet(OrganizationScopedMixin, viewsets.ReadOnlyModelViewSet):
    serializer_class = PaymentSerializer

    def get_queryset(self):
        return Payment.objects.filter(organization=self.organization)


class InvoiceViewSet(OrganizationScopedMixin, viewsets.ReadOnlyModelViewSet):
    """Invoices are created and paid through the Orders flow, so this list is read-only."""

    serializer_class = InvoiceSerializer
    pagination_class = StandardPagination
    filter_backends = [SearchFilter, OrderingFilter]
    search_fields = ["invoice_number", "order__order_number", "order__customer__name"]
    ordering_fields = ["issued_at", "total_amount", "invoice_number", "status"]
    ordering = ["-issued_at", "-pk"]

    def get_queryset(self):
        qs = (
            Invoice.objects.filter(organization=self.organization)
            .select_related("order", "order__customer", "organization")
            .prefetch_related("order__payments", "order__items__product")
        )
        status = self.request.query_params.get("status")
        if status:
            qs = qs.filter(status=status.upper())
        return qs

    @action(detail=True, methods=["get"])
    def pdf(self, request, pk=None):
        """Download this invoice as a PDF file (made on the server)."""
        return pdf_response(self.get_object(), "invoice")

    @action(detail=False, methods=["get"])
    def summary(self, request):
        qs = Invoice.objects.filter(organization=self.organization)
        money = DecimalField(max_digits=16, decimal_places=2)

        def total(**flt):
            return Coalesce(Sum("total_amount", filter=Q(**flt)), Value(0), output_field=money)

        return Response(
            qs.aggregate(
                count=Count("pk"),
                paid_count=Count("pk", filter=Q(status=Invoice.INVOICE_PAID)),
                pending_count=Count("pk", filter=Q(status=Invoice.INVOICE_PENDING)),
                paid_amount=total(status=Invoice.INVOICE_PAID),
                pending_amount=total(status=Invoice.INVOICE_PENDING),
            )
        )


class ReceiptViewSet(OrganizationScopedMixin, viewsets.ReadOnlyModelViewSet):
    serializer_class = ReceiptSerializer

    def get_queryset(self):
        return Receipt.objects.filter(organization=self.organization)
