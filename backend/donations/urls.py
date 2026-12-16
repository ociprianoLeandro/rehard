from django.urls import path

from .views import (
    DonationCancelView,
    DonationCollectionView,
    DonationDetailView,
    DonationPhotoView,
    DonationRegistrationView,
)

app_name = "donations"

urlpatterns = [
    path("", DonationCollectionView.as_view(), name="create"),
    path("registration/", DonationRegistrationView.as_view(), name="registration"),
    path("<int:donation_id>/", DonationDetailView.as_view(), name="detail"),
    path("<int:donation_id>/cancel/", DonationCancelView.as_view(), name="cancel"),
    path("<int:donation_id>/photos/<int:photo_id>/", DonationPhotoView.as_view(), name="photo"),
]
