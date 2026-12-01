from django.urls import path

from . import catalog_views as views

app_name = "public_catalog"

urlpatterns = [
    path("items/", views.CatalogItemListView.as_view(), name="item-list"),
    path(
        "items/<int:item_id>/photos/<int:photo_id>/",
        views.CatalogItemPhotoView.as_view(),
        name="item-photo",
    ),
]
