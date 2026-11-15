from django.contrib.auth.forms import AdminUserCreationForm, UserChangeForm

from .models import User


class UserCreationAdminForm(AdminUserCreationForm):
    """Formulário de criação do painel /admin, sem o campo username."""

    class Meta(AdminUserCreationForm.Meta):
        model = User
        fields = ("email", "name", "role")


class UserChangeAdminForm(UserChangeForm):
    """Formulário de edição do painel /admin, sem o campo username."""

    class Meta(UserChangeForm.Meta):
        model = User
        fields = "__all__"
