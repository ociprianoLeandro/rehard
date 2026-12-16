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
    path("items/", views.ItemListView.as_view(), name="item-list"),
    path("items/<int:item_id>/", views.ItemDetailView.as_view(), name="item-detail"),
    path("items/<int:item_id>/publish/", views.PublishItemView.as_view(), name="item-publish"),
    path("items/<int:item_id>/listing/", views.EditListingView.as_view(), name="item-listing"),
    path("items/<int:item_id>/unpublish/", views.UnpublishItemView.as_view(), name="item-unpublish"),
    path("profile/", views.ProfileView.as_view(), name="profile"),
    path("points/", views.PointTransactionListView.as_view(), name="point-list"),
]
