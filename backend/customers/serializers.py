from rest_framework import serializers

from backend.numbering import next_number

from .models import Customer


class CustomerSerializer(serializers.ModelSerializer):
    id = serializers.IntegerField(source="pk", read_only=True)
    # Optional: if the user leaves it empty, the backend creates CUST-1001, CUST-1002 ...
    customer_code = serializers.CharField(max_length=50, required=False, allow_blank=True)
    orders_count = serializers.IntegerField(read_only=True, default=0)
    total_spent = serializers.DecimalField(
        max_digits=14, decimal_places=2, read_only=True, default=0
    )

    class Meta:
        model = Customer
        fields = [
            "id",
            "customer_code",
            "name",
            "phone",
            "email",
            "address_line1",
            "address_line2",
            "city",
            "state",
            "postal_code",
            "country",
            "notes",
            "is_active",
            "orders_count",
            "total_spent",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["created_at", "updated_at"]

    def validate_name(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("Name is required.")
        return value

    def validate_email(self, value):
        # Store "no email" as NULL, not as an empty string.
        return value or None

    def validate(self, attrs):
        organization = self.context["organization"]
        code = (attrs.get("customer_code") or "").strip().upper()

        if not code:
            if self.instance is None:
                code = next_number(
                    Customer, "customer_code", organization, "CUST-", width=4, start=1000
                )
            else:
                code = self.instance.customer_code

        clash = Customer.objects.filter(organization=organization, customer_code=code)
        if self.instance:
            clash = clash.exclude(pk=self.instance.pk)
        if clash.exists():
            raise serializers.ValidationError(
                {"customer_code": "This customer code already exists."}
            )

        attrs["customer_code"] = code
        return attrs
