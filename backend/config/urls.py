from django.contrib import admin
from django.urls import path
from accounts.views import CustomerListCreateView, CustomerDetailView

urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/customers/', CustomerListCreateView.as_view(), name='customer-list'),
    path('api/customers/<int:pk>/', CustomerDetailView.as_view(), name='customer-detail'),
]