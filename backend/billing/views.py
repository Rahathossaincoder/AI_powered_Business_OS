from rest_framework import viewsets

from backend.permissions import OrganizationScopedQuerysetMixin

from .models import Invoice, Payment, Receipt
from .serializers import InvoiceSerializer, PaymentSerializer, ReceiptSerializer


class PaymentViewSet(OrganizationScopedQuerysetMixin, viewsets.ModelViewSet):
    queryset = Payment.objects.all()
    serializer_class = PaymentSerializer


class InvoiceViewSet(OrganizationScopedQuerysetMixin, viewsets.ModelViewSet):
    queryset = Invoice.objects.all()
    serializer_class = InvoiceSerializer


class ReceiptViewSet(OrganizationScopedQuerysetMixin, viewsets.ModelViewSet):
    queryset = Receipt.objects.all()
    serializer_class = ReceiptSerializer
