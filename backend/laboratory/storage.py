from django.utils.deconstruct import deconstructible

from core.storage import PrivatePhotoStorage


@deconstructible
class ItemPhotoStorage(PrivatePhotoStorage):
    """Fotos privadas, inclusive quando armazenadas em bucket S3."""

    def url(self, name):
        raise ValueError("Fotos de itens são acessíveis pela API autenticada.")
