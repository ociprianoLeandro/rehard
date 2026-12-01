import os

from django.conf import settings
from django.core.files.storage import FileSystemStorage
from django.utils.deconstruct import deconstructible


@deconstructible
class ItemPhotoStorage(FileSystemStorage):
    """Fotos de itens na mesma área privada das fotos de doações.

    Não há URL pública de arquivo. A equipe acessa as fotos pela API autenticada
    e os visitantes só veem as de itens publicados, pela API do catálogo
    (`laboratory.catalog_views.CatalogItemPhotoView`, RH-10).
    """

    def __init__(self):
        super().__init__(file_permissions_mode=0o600, directory_permissions_mode=0o700)

    @property
    def location(self):
        return os.path.abspath(settings.DONATION_PHOTO_ROOT)

    def url(self, name):
        raise ValueError("Fotos de itens são acessíveis pela API autenticada.")
