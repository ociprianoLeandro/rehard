from django.urls import path

from . import views

app_name = "orders"

urlpatterns = [
    path("", views.OrderCollectionView.as_view(), name="list"),
    path("webhooks/asaas/", views.AsaasWebhookView.as_view(), name="asaas-webhook"),
    path("checkout/<int:item_id>/", views.CheckoutView.as_view(), name="checkout"),
    path("<int:pk>/", views.OrderDetailView.as_view(), name="detail"),
    path("<int:pk>/pix/", views.GeneratePixView.as_view(), name="pix"),
    path("<int:pk>/cancel/", views.OrderCancelView.as_view(), name="cancel"),
]
