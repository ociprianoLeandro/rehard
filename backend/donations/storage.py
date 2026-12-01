import os

from django.conf import settings
from django.core.files.storage import FileSystemStorage
from django.utils.deconstruct import deconstructible


@deconstructible
class DonationPhotoStorage(FileSystemStorage):
    def __init__(self):
        super().__init__(file_permissions_mode=0o600, directory_permissions_mode=0o700)

    @property
    def location(self):
        return os.path.abspath(settings.DONATION_PHOTO_ROOT)

    def url(self, name):
        raise ValueError("Fotos de doações são acessíveis pela API autenticada.")

    def _open(self, name, mode="rb"):
        try:
            return super()._open(name, mode)
        except FileNotFoundError:
            if mode != "rb" or not name.startswith("donations/"):
                raise
            # Suporte aos arquivos gravados antes da separação das fotos de doações.
            return FileSystemStorage(location=settings.MEDIA_ROOT).open(name, mode)
