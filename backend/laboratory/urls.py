from django.urls import path

from . import views

app_name = "laboratory"

urlpatterns = [
    path("items/", views.ItemListView.as_view(), name="item-list"),
    path("items/<int:pk>/", views.ItemDetailView.as_view(), name="item-detail"),
    path("items/<int:pk>/repair-updates/", views.RepairUpdateCreateView.as_view(), name="repair-update"),
    path("items/<int:pk>/complete-repair/", views.CompleteRepairView.as_view(), name="complete-repair"),
    path("items/<int:pk>/unviable-repair/", views.UnviableRepairView.as_view(), name="unviable-repair"),
    path("items/<int:pk>/recycle/", views.RecycleItemView.as_view(), name="recycle-item"),
    path("items/<int:pk>/data-wipe/", views.DataWipeView.as_view(), name="data-wipe"),
    path("donations/<int:pk>/recycling-records/", views.DonationRecyclingView.as_view(), name="donation-recycling"),
]
