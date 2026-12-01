from django.test import override_settings
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from core.factories import make_donation, make_technician, make_user

from .models import DonationPhoto, DonationStatus


class DonationTrackingTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.owner = make_user()
        cls.other_user = make_user(email="outra@example.com")
        cls.technician = make_technician()
        cls.donation = make_donation(cls.owner)
        make_donation(cls.other_user)

    def setUp(self):
        self.collection_url = reverse("donations:create")
        self.detail_url = reverse("donations:detail", args=[self.donation.pk])

    def test_requires_authentication_and_restricts_by_owner(self):
        self.assertEqual(self.client.get(self.collection_url).status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.get(self.detail_url).status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_login(self.other_user)
        response = self.client.get(self.collection_url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.json()["count"], 1)
        self.assertNotEqual(response.json()["results"][0]["id"], self.donation.pk)
        self.assertIn("no-store", response.headers["Cache-Control"])
        self.assertEqual(self.client.get(self.detail_url).status_code, status.HTTP_404_NOT_FOUND)

    def test_list_is_paginated_ordered_and_filtered(self):
        donations = [make_donation(self.owner) for _ in range(10)]
        latest = donations[-1]
        latest.change_status(DonationStatus.RECEIVED, by=self.technician)
        self.client.force_login(self.owner)

        first = self.client.get(self.collection_url).json()
        self.assertEqual(first["count"], 11)
        self.assertEqual(len(first["results"]), 10)
        self.assertEqual(first["results"][0]["id"], latest.pk)
        self.assertEqual(first["results"][0]["category_name"], latest.category.name)
        self.assertEqual(first["next"], f"{self.collection_url}?page=2")
        second = self.client.get(first["next"]).json()
        self.assertEqual([item["id"] for item in second["results"]], [self.donation.pk])

        filtered = self.client.get(self.collection_url, {"status": DonationStatus.RECEIVED}).json()
        self.assertEqual(filtered["count"], 1)
        self.assertEqual([item["id"] for item in filtered["results"]], [latest.pk])
        invalid = self.client.get(self.collection_url, {"status": "UNKNOWN"})
        self.assertEqual(invalid.status_code, status.HTTP_400_BAD_REQUEST)

    @override_settings(DONATION_DELIVERY_INSTRUCTIONS="Orientação de teste para João Pessoa")
    def test_detail_shows_real_history_and_private_photos(self):
        photo = DonationPhoto.objects.create(donation=self.donation, image="donations/test.jpg")
        self.client.force_login(self.owner)

        response = self.client.get(self.detail_url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn("no-store", response.headers["Cache-Control"])
        data = response.json()
        self.assertEqual(data["category_name"], self.donation.category.name)
        self.assertEqual(data["reported_defect"], self.donation.reported_defect)
        self.assertEqual(data["terms_version"], self.donation.terms_version)
        self.assertEqual(data["estimated_points"], self.donation.estimated_points)
        self.assertEqual(data["delivery_instructions"], "Orientação de teste para João Pessoa")
        self.assertEqual(data["photos"], [{
            "id": photo.pk,
            "url": reverse("donations:photo", args=[self.donation.pk, photo.pk]),
        }])
        self.assertEqual([entry["status"] for entry in data["status_history"]], [DonationStatus.REGISTERED])

        self.donation.change_status(DonationStatus.RECEIVED, by=self.technician)
        updated = self.client.get(self.detail_url).json()
        self.assertIsNone(updated["delivery_instructions"])
        self.assertIsNotNone(updated["received_at"])
        self.assertEqual([entry["status"] for entry in updated["status_history"]], [
            DonationStatus.REGISTERED,
            DonationStatus.RECEIVED,
        ])
