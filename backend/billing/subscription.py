"""Organization subscription (plan + payment method).

The data is kept in the existing OrganizationSetting table under the key
"subscription", so no new database table is needed.
Only the card brand, the last 4 digits and the expiry are stored.
A full card number is never saved.
"""
import re
from datetime import date

from django.db.models import Count
from rest_framework import serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from catalog.tenant import OrganizationScopedMixin
from core.models import OrganizationSetting
from users.models import Employee

SETTING_KEY = "subscription"

PLANS = {
    "STARTER": {
        "name": "Wavespace Starter",
        "price": "19.00",
        "seats": 3,
        "features": ["Orders & POS", "Customers CRM", "Basic reports"],
    },
    "PRO": {
        "name": "Wavespace Pro Business",
        "price": "79.00",
        "seats": 15,
        "features": ["Everything in Starter", "Inventory ledger", "Audit logs", "AI Analyst"],
    },
    "ENTERPRISE": {
        "name": "Wavespace Enterprise",
        "price": "199.00",
        "seats": 100,
        "features": ["Everything in Pro", "Unlimited branches", "Priority support"],
    },
}
DEFAULT_STATE = {"plan": "PRO", "billing_cycle": "MONTHLY", "payment_methods": []}


class PlanSerializer(serializers.Serializer):
    plan = serializers.ChoiceField(choices=list(PLANS))
    billing_cycle = serializers.ChoiceField(choices=["MONTHLY", "YEARLY"], default="MONTHLY")


class PaymentMethodSerializer(serializers.Serializer):
    brand = serializers.ChoiceField(choices=["VISA", "MASTERCARD", "AMEX", "OTHER"])
    holder_name = serializers.CharField(max_length=100)
    last4 = serializers.CharField(min_length=4, max_length=4)
    exp_month = serializers.IntegerField(min_value=1, max_value=12)
    exp_year = serializers.IntegerField(min_value=2000, max_value=2100)
    is_primary = serializers.BooleanField(default=True)

    def validate_last4(self, value):
        if not re.fullmatch(r"\d{4}", value):
            raise serializers.ValidationError("Enter only the last 4 digits of the card.")
        return value

    def validate(self, attrs):
        today = date.today()
        if (attrs["exp_year"], attrs["exp_month"]) < (today.year, today.month):
            raise serializers.ValidationError({"exp_year": "This card has expired."})
        return attrs


class SubscriptionViewSet(OrganizationScopedMixin, viewsets.ViewSet):
    def _load(self):
        row = OrganizationSetting.objects.filter(
            organization=self.organization, key=SETTING_KEY
        ).first()
        return {**DEFAULT_STATE, **(row.value if row else {})}

    def _save(self, state):
        OrganizationSetting.objects.update_or_create(
            organization=self.organization,
            key=SETTING_KEY,
            defaults={"value": state, "description": "Subscription plan and payment methods"},
        )

    def _payload(self, state):
        plan = PLANS[state["plan"]]
        seats_used = Employee.objects.filter(organization=self.organization).count()
        return {
            "plan": state["plan"],
            "plan_name": plan["name"],
            "price": plan["price"],
            "billing_cycle": state["billing_cycle"],
            "features": plan["features"],
            "seats_total": plan["seats"],
            "seats_used": seats_used,
            "payment_methods": state["payment_methods"],
            "available_plans": [{"code": code, **info} for code, info in PLANS.items()],
        }

    def list(self, request):
        return Response(self._payload(self._load()))

    @action(detail=False, methods=["put"])
    def plan(self, request):
        body = PlanSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        state = self._load()
        seats_used = Employee.objects.filter(organization=self.organization).count()
        chosen = PLANS[body.validated_data["plan"]]
        if seats_used > chosen["seats"]:
            return Response(
                {"detail": f"{chosen['name']} allows {chosen['seats']} users, but you have {seats_used}."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        state.update(body.validated_data)
        self._save(state)
        return Response(self._payload(state))

    @action(detail=False, methods=["put"], url_path="payment-method")
    def payment_method(self, request):
        """Save the primary or the backup card. Only 1 primary and 1 backup are kept."""
        body = PaymentMethodSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        card = dict(body.validated_data)
        state = self._load()
        others = [m for m in state["payment_methods"] if m["is_primary"] != card["is_primary"]]
        state["payment_methods"] = sorted(others + [card], key=lambda m: not m["is_primary"])
        self._save(state)
        return Response(self._payload(state))

    @action(detail=False, methods=["delete"], url_path="payment-method/backup")
    def remove_backup(self, request):
        state = self._load()
        state["payment_methods"] = [m for m in state["payment_methods"] if m["is_primary"]]
        self._save(state)
        return Response(self._payload(state))
