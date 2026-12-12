from unittest.mock import Mock

from botocore.exceptions import EndpointConnectionError
from django.core.files.base import ContentFile
from django.test import SimpleTestCase, override_settings

from donations.storage import DonationPhotoStorage
from laboratory.storage import ItemPhotoStorage


@override_settings(PRIVATE_PHOTO_STORAGE="s3")
class PrivateBucketStorageTests(SimpleTestCase):
    def make_storage(self, kind):
        storage = kind()
        storage.remote = Mock()
        storage.remote.exists.return_value = False
        return storage

    def test_both_photo_types_delegate_and_never_expose_url(self):
        for kind, name in (
            (DonationPhotoStorage, "donations/2026/12/photo.png"),
            (ItemPhotoStorage, "items/2026/12/photo.png"),
        ):
            with self.subTest(kind=kind):
                storage = self.make_storage(kind)
                upload = ContentFile(b"photo")
                storage.remote.save.return_value = name
                self.assertEqual(storage.save(name, upload), name)
                storage.remote.save.assert_called_once_with(name, upload)
                storage.remote.open.return_value = ContentFile(b"photo")
                with storage.open(name, "rb") as file:
                    self.assertEqual(file.read(), b"photo")
                storage.remote.open.assert_called_once_with(name, "rb")
                storage.delete(name)
                storage.remote.delete.assert_called_once_with(name)
                with self.assertRaises(ValueError):
                    storage.url(name)
                with self.assertRaises(NotImplementedError):
                    storage.path(name)

    def test_missing_remote_donation_does_not_fall_back_to_local_files(self):
        storage = self.make_storage(DonationPhotoStorage)
        storage.remote.open.side_effect = FileNotFoundError("missing")
        with self.assertRaises(FileNotFoundError):
            storage.open("donations/2026/12/missing.png")

    def test_transport_error_is_an_oserror_for_existing_upload_rollback(self):
        storage = self.make_storage(ItemPhotoStorage)
        storage.remote.save.side_effect = EndpointConnectionError(endpoint_url="https://example.invalid")
        with self.assertRaises(OSError):
            storage.save("items/2026/12/photo.png", ContentFile(b"photo"))
