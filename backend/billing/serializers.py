from rest_framework import serializers

from orders.serializers import OrderItemSerializer

from .models import Invoice, Payment, Receipt


class PaymentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Payment
        fields = '__all__'


class InvoiceSerializer(serializers.ModelSerializer):
    """Read-only view of an invoice for the Billing page."""

    id = serializers.IntegerField(source="pk", read_only=True)
    order_id = serializers.IntegerField(read_only=True)
    order_number = serializers.CharField(source="order.order_number", read_only=True)
    order_status = serializers.CharField(source="order.status", read_only=True)
    customer_name = serializers.SerializerMethodField()
    payment_method = serializers.SerializerMethodField()
    organization_name = serializers.CharField(source="organization.name", read_only=True)
    items = OrderItemSerializer(source="order.items", many=True, read_only=True)

    class Meta:
        model = Invoice
        fields = [
            "id",
            "invoice_number",
            "order_id",
            "order_number",
            "order_status",
            "customer_name",
            "status",
            "subtotal",
            "discount",
            "tax",
            "total_amount",
            "payment_method",
            "organization_name",
            "items",
            "issued_at",
        ]

    def get_customer_name(self, obj):
        customer = obj.order.customer
        return customer.name if customer else "Walk-in customer"

    def get_payment_method(self, obj):
        payment = obj.order.payments.first()
        return payment.payment_method if payment else None


class ReceiptSerializer(serializers.ModelSerializer):
    class Meta:
        model = Receipt
        fields = '__all__'
