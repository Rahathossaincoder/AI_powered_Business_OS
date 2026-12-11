from rest_framework import serializers

from billing.models import Payment
from catalog.models import Product
from core.models import Branch
from customers.models import Customer

from .models import Order, OrderItem


class OrderItemSerializer(serializers.ModelSerializer):
    id = serializers.IntegerField(source="pk", read_only=True)
    product_name = serializers.CharField(source="product.name", read_only=True)
    product_sku = serializers.CharField(source="product.sku", read_only=True)

    class Meta:
        model = OrderItem
        fields = [
            "id",
            "product",
            "product_name",
            "product_sku",
            "quantity",
            "unit_price",
            "discount",
            "tax",
            "line_total",
        ]


class OrderSerializer(serializers.ModelSerializer):
    """Read serializer: what the Orders page shows."""

    id = serializers.IntegerField(source="pk", read_only=True)
    customer_name = serializers.SerializerMethodField()
    branch_name = serializers.CharField(source="branch.name", read_only=True)
    items = OrderItemSerializer(many=True, read_only=True)
    items_count = serializers.SerializerMethodField()
    invoice_id = serializers.SerializerMethodField()
    invoice_number = serializers.SerializerMethodField()
    invoice_status = serializers.SerializerMethodField()
    payment_method = serializers.SerializerMethodField()
    receipt_number = serializers.SerializerMethodField()
    organization_name = serializers.CharField(source="organization.name", read_only=True)

    class Meta:
        model = Order
        fields = [
            "id",
            "order_number",
            "customer",
            "customer_name",
            "branch",
            "branch_name",
            "status",
            "subtotal",
            "discount",
            "tax",
            "total_amount",
            "notes",
            "items",
            "items_count",
            "invoice_id",
            "invoice_number",
            "invoice_status",
            "payment_method",
            "receipt_number",
            "organization_name",
            "created_at",
            "completed_at",
            "cancelled_at",
        ]

    def get_customer_name(self, obj):
        return obj.customer.name if obj.customer_id else "Walk-in customer"

    def get_items_count(self, obj):
        return sum(item.quantity for item in obj.items.all())

    def _invoice(self, obj):
        return getattr(obj, "invoice", None)

    def get_invoice_id(self, obj):
        invoice = self._invoice(obj)
        return invoice.pk if invoice else None

    def get_invoice_number(self, obj):
        invoice = self._invoice(obj)
        return invoice.invoice_number if invoice else None

    def get_invoice_status(self, obj):
        invoice = self._invoice(obj)
        return invoice.status if invoice else None

    def get_payment_method(self, obj):
        # prefetched in the view, so no extra query per row
        payments = list(obj.payments.all())
        return payments[0].payment_method if payments else None

    def get_receipt_number(self, obj):
        invoice = self._invoice(obj)
        receipt = getattr(invoice, "receipt", None) if invoice else None
        return receipt.receipt_number if receipt else None


class OrderLineInputSerializer(serializers.Serializer):
    product = serializers.PrimaryKeyRelatedField(queryset=Product.objects.all())
    quantity = serializers.IntegerField(min_value=1)
    unit_price = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=0, required=False)
    discount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=0, required=False, default=0)


class OrderCreateSerializer(serializers.Serializer):
    """Write serializer: what the 'New order' form sends."""

    customer = serializers.PrimaryKeyRelatedField(queryset=Customer.objects.all(), required=False, allow_null=True)
    branch = serializers.PrimaryKeyRelatedField(queryset=Branch.objects.all(), required=False, allow_null=True)
    status = serializers.ChoiceField(
        choices=[Order.STATUS_DRAFT, Order.STATUS_PENDING, Order.STATUS_COMPLETED],
        default=Order.STATUS_PENDING,
    )
    payment_method = serializers.ChoiceField(choices=Payment.PAYMENT_METHODS, default=Payment.PAYMENT_METHOD_CASH)
    discount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=0, default=0)
    tax_rate = serializers.DecimalField(max_digits=5, decimal_places=2, min_value=0, max_value=100, default=0)
    notes = serializers.CharField(required=False, allow_blank=True, default="")
    items = OrderLineInputSerializer(many=True, allow_empty=False)

    def validate_customer(self, customer):
        if customer is not None and customer.organization_id != self.context["organization"].pk:
            raise serializers.ValidationError("Invalid customer.")
        return customer

    def validate_branch(self, branch):
        if branch is not None and branch.organization_id != self.context["organization"].pk:
            raise serializers.ValidationError("Invalid branch.")
        return branch

    def validate_items(self, items):
        organization = self.context["organization"]
        seen = set()
        for line in items:
            product = line["product"]
            if product.organization_id != organization.pk:
                raise serializers.ValidationError("Invalid product.")
            if not product.is_active:
                raise serializers.ValidationError(f"{product.name} is not active.")
            if product.pk in seen:
                raise serializers.ValidationError(f"{product.name} is added twice. Increase its quantity instead.")
            seen.add(product.pk)
        return items


class CompleteOrderSerializer(serializers.Serializer):
    payment_method = serializers.ChoiceField(choices=Payment.PAYMENT_METHODS, default=Payment.PAYMENT_METHOD_CASH)
