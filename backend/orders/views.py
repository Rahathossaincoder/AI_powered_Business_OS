from django.db.models import Count, DecimalField, Q, Sum, Value
from django.db.models.functions import Coalesce
from rest_framework import status, viewsets
from django.http import Http404
from rest_framework.decorators import action
from rest_framework.filters import OrderingFilter, SearchFilter
from rest_framework.response import Response

from billing.pdf import pdf_response
from catalog.pagination import StandardPagination
from catalog.tenant import OrganizationScopedMixin

from .models import Order
from .serializers import CompleteOrderSerializer, OrderCreateSerializer, OrderSerializer
from .services import cancel_order, complete_order, create_order


class OrderViewSet(OrganizationScopedMixin, viewsets.ModelViewSet):
    """Orders of the logged-in user's organization.

    There is no edit and no delete. An order is created once, then it is either
    completed (paid) or cancelled, so the stock and money records always stay correct.
    """

    serializer_class = OrderSerializer
    pagination_class = StandardPagination
    http_method_names = ["get", "post", "head", "options"]
    filter_backends = [SearchFilter, OrderingFilter]
    search_fields = ["order_number", "customer__name", "customer__customer_code"]
    ordering_fields = ["created_at", "total_amount", "order_number", "status"]
    ordering = ["-created_at", "-pk"]

    def get_queryset(self):
        qs = (
            Order.objects.filter(organization=self.organization)
            .select_related("customer", "branch", "invoice", "invoice__receipt", "organization")
            .prefetch_related("items__product", "payments")
        )
        p = self.request.query_params
        if p.get("status"):
            qs = qs.filter(status=p["status"].upper())
        if p.get("customer"):
            qs = qs.filter(customer_id=p["customer"])
        if p.get("date_from"):
            qs = qs.filter(created_at__date__gte=p["date_from"])
        if p.get("date_to"):
            qs = qs.filter(created_at__date__lte=p["date_to"])
        return qs

    def get_serializer_context(self):
        context = super().get_serializer_context()
        context["organization"] = self.organization
        return context

    def create(self, request, *args, **kwargs):
        serializer = OrderCreateSerializer(data=request.data, context=self.get_serializer_context())
        serializer.is_valid(raise_exception=True)
        order = create_order(
            organization=self.organization, user=request.user, data=serializer.validated_data
        )
        order = self.get_queryset().get(pk=order.pk)
        return Response(OrderSerializer(order).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"])
    def complete(self, request, pk=None):
        body = CompleteOrderSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        order = complete_order(
            order=self.get_object(), user=request.user, payment_method=body.validated_data["payment_method"]
        )
        return Response(OrderSerializer(self.get_queryset().get(pk=order.pk)).data)

    @action(detail=True, methods=["post"])
    def cancel(self, request, pk=None):
        order = cancel_order(order=self.get_object(), user=request.user)
        return Response(OrderSerializer(self.get_queryset().get(pk=order.pk)).data)

    @action(detail=True, methods=["get"], url_path="receipt-pdf")
    def receipt_pdf(self, request, pk=None):
        """Download the receipt of a paid order as a PDF file (made on the server)."""
        order = self.get_object()
        invoice = getattr(order, "invoice", None)
        if invoice is None or not hasattr(invoice, "receipt"):
            raise Http404("This order has no receipt yet. Receipts exist only for paid orders.")
        return pdf_response(invoice, "receipt")

    @action(detail=False, methods=["get"])
    def summary(self, request):
        qs = Order.objects.filter(organization=self.organization)
        return Response(
            qs.aggregate(
                total=Count("pk"),
                pending=Count("pk", filter=Q(status=Order.STATUS_PENDING)),
                completed=Count("pk", filter=Q(status=Order.STATUS_COMPLETED)),
                cancelled=Count("pk", filter=Q(status=Order.STATUS_CANCELLED)),
                revenue=Coalesce(
                    Sum("total_amount", filter=Q(status=Order.STATUS_COMPLETED)),
                    Value(0),
                    output_field=DecimalField(max_digits=16, decimal_places=2),
                ),
            )
        )
