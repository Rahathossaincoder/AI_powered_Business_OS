from rest_framework.routers import DefaultRouter

from .subscription import SubscriptionViewSet
from .views import InvoiceViewSet, PaymentViewSet, ReceiptViewSet

router = DefaultRouter()
router.register(r'payments', PaymentViewSet)
router.register(r'invoices', InvoiceViewSet, basename='invoice')
router.register(r'receipts', ReceiptViewSet)
router.register(r'subscription', SubscriptionViewSet, basename='subscription')

urlpatterns = router.urls
