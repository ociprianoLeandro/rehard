from django.conf import settings
from django.core.files.storage import FileSystemStorage
from django.utils.deconstruct import deconstructible

from core.storage import PrivatePhotoStorage


@deconstructible
class DonationPhotoStorage(PrivatePhotoStorage):
    def url(self, name):
        raise ValueError("Fotos de doações são acessíveis pela API autenticada.")

    def _open(self, name, mode="rb"):
        try:
            return super()._open(name, mode)
        except FileNotFoundError:
            if self.remote_enabled or mode != "rb" or not name.startswith("donations/"):
                raise
            # Suporte aos arquivos gravados antes da separação das fotos de doações.
            return FileSystemStorage(location=settings.MEDIA_ROOT).open(name, mode)
