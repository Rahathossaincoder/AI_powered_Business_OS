from django.urls import path

from .views import CurrentOwnerView, OwnerRegisterView

urlpatterns = [
    path("register/", OwnerRegisterView.as_view(), name="owner-register"),
    path("me/", CurrentOwnerView.as_view(), name="current-owner"),
]
