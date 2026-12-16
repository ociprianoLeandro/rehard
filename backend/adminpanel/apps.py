from django.apps import AppConfig


class AdminPanelConfig(AppConfig):
    """Área do administrador no site (RH-18): consultas da operação inteira."""

    default_auto_field = "django.db.models.BigAutoField"
    name = "adminpanel"
    verbose_name = "área do administrador"
