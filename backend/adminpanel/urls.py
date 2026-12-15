from django.urls import path

from . import views

app_name = "adminpanel"

urlpatterns = [
    path("overview/", views.OverviewView.as_view(), name="overview"),
    path("donations/", views.DonationListView.as_view(), name="donation-list"),
    path("donations/<int:donation_id>/", views.DonationDetailView.as_view(), name="donation-detail"),
    path(
        "donations/<int:donation_id>/photos/<int:photo_id>/",
        views.DonationPhotoView.as_view(),
        name="donation-photo",
    ),
    path("orders/", views.OrderListView.as_view(), name="order-list"),
    path("orders/<int:order_id>/", views.OrderDetailView.as_view(), name="order-detail"),
    path("points/", views.PointTransactionListView.as_view(), name="point-list"),
]
