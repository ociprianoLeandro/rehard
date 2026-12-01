from django.urls import path

from . import triage_views as views

app_name = "triage"

urlpatterns = [
    path("categories/", views.TriageCategoriesView.as_view(), name="categories"),
    path("donations/", views.TriageQueueView.as_view(), name="queue"),
    path("donations/<int:pk>/", views.TriageDonationView.as_view(), name="detail"),
    path(
        "donations/<int:pk>/photos/<int:photo_id>/",
        views.DonorPhotoView.as_view(),
        name="donation-photo",
    ),
    path("donations/<int:pk>/receive/", views.ReceiveDonationView.as_view(), name="receive"),
    path("donations/<int:pk>/start-triage/", views.StartTriageView.as_view(), name="start"),
    path("donations/<int:pk>/report/", views.TechnicalReportView.as_view(), name="report"),
    path("donations/<int:pk>/items/", views.ItemCreateView.as_view(), name="items"),
    path(
        "donations/<int:pk>/items/<int:item_id>/",
        views.ItemUpdateView.as_view(),
        name="item",
    ),
    path("donations/<int:pk>/complete/", views.CompleteTriageView.as_view(), name="complete"),
    path(
        "items/<int:item_id>/photos/<int:photo_id>/",
        views.ItemPhotoView.as_view(),
        name="item-photo",
    ),
]
