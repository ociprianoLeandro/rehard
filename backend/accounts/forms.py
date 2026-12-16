from django.contrib.auth.forms import AdminUserCreationForm, UserChangeForm
from django.core.exceptions import ValidationError

from .email_domains import check_email_domain
from .models import User, UserManager


class NormalizedEmailMixin:
    """Normaliza o e-mail, confere se o endereço é possível e valida a unicidade.

    Com o erro no próprio campo, o Django deixa de validar a constraint
    `accounts_user_email_ci_unique` no formulário, e o usuário vê uma única
    mensagem clara em vez da mensagem genérica da constraint do banco.
    """

    def clean_email(self):
        email = UserManager.normalize(self.cleaned_data.get("email"))
        # Só valida o domínio de e-mail novo ou alterado: um cadastro antigo
        # não pode travar a edição de nome ou função do usuário.
        if not self.instance.pk or email != UserManager.normalize(self.instance.email):
            check_email_domain(email)
        duplicates = User.objects.filter(email__iexact=email)
        if self.instance.pk:
            duplicates = duplicates.exclude(pk=self.instance.pk)
        if duplicates.exists():
            raise ValidationError(
                "Já existe um usuário com este e-mail.", code="unique"
            )
        return email


class UserCreationAdminForm(NormalizedEmailMixin, AdminUserCreationForm):
    """Formulário de criação do painel /admin, sem o campo username."""

    class Meta(AdminUserCreationForm.Meta):
        model = User
        fields = ("email", "name", "role")


class UserChangeAdminForm(NormalizedEmailMixin, UserChangeForm):
    """Formulário de edição do painel /admin, sem o campo username."""

    class Meta(UserChangeForm.Meta):
        model = User
        fields = "__all__"
