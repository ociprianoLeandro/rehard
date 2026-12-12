"""Private photos: local filesystem by default, optional private S3 bucket.

The public and authenticated API views remain the only way to serve photos.
No signed or public object URL is returned to the client.
"""
import os

from botocore.exceptions import BotoCoreError, ClientError
from django.conf import settings
from django.core.files.storage import FileSystemStorage
from django.utils.functional import cached_property
from storages.backends.s3 import S3Storage


class PrivatePhotoStorage(FileSystemStorage):
    def __init__(self):
        super().__init__(file_permissions_mode=0o600, directory_permissions_mode=0o700)

    @property
    def location(self):
        return os.path.abspath(settings.DONATION_PHOTO_ROOT)

    @property
    def remote_enabled(self):
        return settings.PRIVATE_PHOTO_STORAGE == "s3"

    @cached_property
    def remote(self):
        return S3Storage(
            **settings.PRIVATE_PHOTO_S3_OPTIONS,
            default_acl=None,
            file_overwrite=False,
            querystring_auth=True,
            signature_version="s3v4",
            max_memory_size=1024 * 1024,
        )

    def _remote_call(self, method, *args, **kwargs):
        try:
            return getattr(self.remote, method)(*args, **kwargs)
        except (BotoCoreError, ClientError) as exc:
            # Existing upload rollback and error handling expect OSError.
            raise OSError("Armazenamento privado temporariamente indisponível.") from exc

    def _open(self, name, mode="rb"):
        if self.remote_enabled:
            return self._remote_call("open", name, mode)
        return super()._open(name, mode)

    def _save(self, name, content):
        if self.remote_enabled:
            return self._remote_call("save", name, content)
        return super()._save(name, content)

    def exists(self, name):
        if self.remote_enabled:
            return self._remote_call("exists", name)
        return super().exists(name)

    def delete(self, name):
        if self.remote_enabled:
            return self._remote_call("delete", name)
        return super().delete(name)

    def size(self, name):
        if self.remote_enabled:
            return self._remote_call("size", name)
        return super().size(name)

    def listdir(self, path):
        if self.remote_enabled:
            return self._remote_call("listdir", path)
        return super().listdir(path)

    def path(self, name):
        if self.remote_enabled:
            raise NotImplementedError("Fotos em S3 não têm caminho no sistema local.")
        return super().path(name)

    def url(self, name):
        raise ValueError("Fotos privadas são acessíveis somente pelas rotas da API.")
