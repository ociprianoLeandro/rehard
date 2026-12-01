from pathlib import Path

from django.core.files.uploadedfile import UploadedFile
from PIL import Image
from rest_framework.exceptions import ValidationError

DONATION_TERMS_TEXT = (
    "Declaro que sou proprietário do equipamento ou que tenho autorização para doá-lo. "
    "Concordo que o reHard avalie o equipamento após a entrega e o destine ao "
    "reaproveitamento ou à reciclagem. A propriedade é transferida ao reHard somente "
    "no recebimento físico do equipamento pela equipe. Até esse recebimento, posso "
    "desistir da doação. As fotografias são usadas para registrar e avaliar a doação."
)

PHOTO_TYPES = {
    ".jpg": ("JPEG", "image/jpeg"),
    ".jpeg": ("JPEG", "image/jpeg"),
    ".png": ("PNG", "image/png"),
    ".webp": ("WEBP", "image/webp"),
}
MAX_PHOTO_SIZE = 5 * 1024 * 1024
MAX_PHOTO_COUNT = 5
MAX_PHOTO_PIXELS = 24_000_000


def estimate_points(category, policy, at):
    if policy is None:
        return None
    reference = category.current_reference_value(at)
    if reference is None:
        return None
    return policy.estimate_donation_points(reference.value)


def validate_photo(upload, index):
    if not isinstance(upload, UploadedFile) or not upload.size:
        raise ValidationError(f"Envie um arquivo de imagem para a foto {index}.")
    suffix = Path(upload.name).suffix.lower()
    if suffix not in PHOTO_TYPES:
        raise ValidationError(f"A foto {index} deve estar em JPG, PNG ou WebP.")
    if upload.size > MAX_PHOTO_SIZE:
        raise ValidationError(f"A foto {index} deve ter no máximo 5 MiB.")

    image_format, _ = PHOTO_TYPES[suffix]
    try:
        with Image.open(upload, formats=[image_format]) as image:
            if image.width * image.height > MAX_PHOTO_PIXELS:
                raise ValidationError(f"A foto {index} deve ter até 24 megapixels.")
            image.verify()
        upload.seek(0)
        # verify() sozinho não verifica todos os dados comprimidos, por exemplo em JPEG.
        with Image.open(upload, formats=[image_format]) as image:
            image.load()
    except Image.DecompressionBombError as exc:
        raise ValidationError(f"A foto {index} deve ter até 24 megapixels.") from exc
    except (OSError, SyntaxError, ValueError) as exc:
        raise ValidationError(
            f"A foto {index} está corrompida ou o conteúdo não corresponde à extensão."
        ) from exc
    finally:
        upload.seek(0)
