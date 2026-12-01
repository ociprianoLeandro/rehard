from django.urls import path

from . import views

app_name = "wallet"

urlpatterns = [
    path("", views.WalletView.as_view(), name="balance"),
    path("transactions/", views.StatementView.as_view(), name="statement"),
]
