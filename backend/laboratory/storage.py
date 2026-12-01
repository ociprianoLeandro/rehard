import os

from django.conf import settings
from django.core.files.storage import FileSystemStorage
from django.utils.deconstruct import deconstructible


@deconstructible
class ItemPhotoStorage(FileSystemStorage):
    """Fotos de itens na mesma área privada das fotos de doações.

    Os arquivos só são entregues pela API autenticada; não há URL pública.
    A RH-10 decide como expor as fotos de itens publicados no catálogo.
    """

    def __init__(self):
        super().__init__(file_permissions_mode=0o600, directory_permissions_mode=0o700)

    @property
    def location(self):
        return os.path.abspath(settings.DONATION_PHOTO_ROOT)

    def url(self, name):
        raise ValueError("Fotos de itens são acessíveis pela API autenticada.")
