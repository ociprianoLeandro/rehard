from django.urls import path

from .views import WalletStatementView

app_name = "wallet"

urlpatterns = [path("", WalletStatementView.as_view(), name="statement")]
