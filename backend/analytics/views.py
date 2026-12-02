
from decimal import Decimal
from datetime import timedelta

from django.db.models import Count, Sum, F
from django.db.models.functions import TruncMonth
from django.utils import timezone

from rest_framework import status, viewsets
from rest_framework.response import Response
from rest_framework.views import APIView

from backend.permissions import (
    IsAuthenticatedAndActive,
    OrganizationScopedQuerysetMixin,
)
from users.views import ensure_user_workspace

from orders.models import Order
from customers.models import Customer
from catalog.models import Product
from inventory.models import Inventory

from .ai.ai_service import query_database_assistant
from .models import AIConversation, AIMessage, AIToolCall
from .serializers import (
    AIConversationSerializer,
    AIMessageSerializer,
    AIToolCallSerializer,
)


class DashboardAPIView(APIView):
    permission_classes = [IsAuthenticatedAndActive]

    def get(self, request):
        organization_id = ensure_user_workspace(request.user)

        orders = Order.objects.filter(
            organization_id=organization_id
        )

        completed_orders = orders.filter(status='COMPLETED')

        revenue = (
            completed_orders.aggregate(
                total=Sum('total_amount')
            )['total'] or Decimal('0.00')
        )

        low_stock = Inventory.objects.filter(
            organization_id=organization_id,
            product__is_active=True,
            quantity__lte=F('reorder_level')
        ).select_related('product')

        recent_orders = orders.select_related(
            'customer'
        ).order_by('-created_at')[:5]

        sales_overview = (
            completed_orders.filter(
                created_at__gte=timezone.now() - timedelta(days=180)
            )
            .annotate(month=TruncMonth('created_at'))
            .values('month')
            .annotate(
                revenue=Sum('total_amount'),
                orders=Count('order_id')
            )
            .order_by('month')
        )

        return Response({
            'total_revenue': revenue,
            'total_orders': orders.count(),
            'completed_orders': completed_orders.count(),
            'pending_orders': orders.filter(status='PENDING').count(),
            'total_customers': Customer.objects.filter(
                organization_id=organization_id,
                is_active=True
            ).count(),
            'total_products': Product.objects.filter(
                organization_id=organization_id,
                is_active=True
            ).count(),
            'low_stock_count': low_stock.count(),

            'low_stock_products': [
                {
                    'name': item.product.name,
                    'sku': item.product.sku,
                    'quantity': item.quantity,
                    'reorder_level': item.reorder_level,
                }
                for item in low_stock
            ],

            'recent_orders': [
                {
                    'order_number': order.order_number,
                    'customer': order.customer.name if order.customer else None,
                    'status': order.status,
                    'total_amount': order.total_amount,
                    'created_at': order.created_at,
                }
                for order in recent_orders
            ],

            'sales_overview': list(sales_overview),
        })


class AIConversationViewSet(OrganizationScopedQuerysetMixin, viewsets.ModelViewSet):
    queryset = AIConversation.objects.all()
    serializer_class = AIConversationSerializer


class AIMessageViewSet(OrganizationScopedQuerysetMixin, viewsets.ModelViewSet):
    queryset = AIMessage.objects.all()
    serializer_class = AIMessageSerializer
    organization_lookup = 'conversation__organization_id'


class AIToolCallViewSet(OrganizationScopedQuerysetMixin, viewsets.ModelViewSet):
    queryset = AIToolCall.objects.all()
    serializer_class = AIToolCallSerializer
    organization_lookup = 'conversation__organization_id'


class AnalyticsChatView(APIView):
    """Tenant-isolated AI chat endpoint; always scoped strictly to request.user's organization."""

    permission_classes = [IsAuthenticatedAndActive]

    def post(self, request):
        message = request.data.get("message")
        if not isinstance(message, str) or not message.strip():
            return Response(
                {"detail": "The message field is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        organization_id = ensure_user_workspace(request.user)

        try:
            answer = query_database_assistant(
                message, organization_id=organization_id
            )
        except ValueError as error:
            return Response(
                {"detail": str(error)},
                status=status.HTTP_400_BAD_REQUEST,
            )
        except RuntimeError as error:
            return Response(
                {"detail": str(error)},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        return Response(
            {
                "message": {
                    "message_id": None,
                    "role": "assistant",
                    "content": answer,
                },
                "tool_call": None,
            },
            status=status.HTTP_200_OK,
        )
