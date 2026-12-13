from rest_framework.routers import DefaultRouter

from .views import InvoiceViewSet, PaymentViewSet, ReceiptViewSet

router = DefaultRouter()
router.register(r'payments', PaymentViewSet, basename='payment')
router.register(r'invoices', InvoiceViewSet, basename='invoice')
router.register(r'receipts', ReceiptViewSet, basename='receipt')

urlpatterns = router.urls
