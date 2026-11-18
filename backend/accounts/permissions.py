"""Permissões do DRF baseadas na função do usuário (RNF06, RN15).

As regras de acesso ficam no backend; o frontend apenas esconde opções.
Uso: `permission_classes = [IsTechnician]` em uma view ou viewset.
"""

from rest_framework.permissions import BasePermission

from .models import Role


class HasRole(BasePermission):
    """Libera o acesso apenas a usuários autenticados com uma das funções listadas."""

    allowed_roles: tuple[str, ...] = ()

    def has_permission(self, request, view):
        user = request.user
        return bool(
            user and user.is_authenticated and user.role in self.allowed_roles
        )


class IsTechnician(HasRole):
    """Laudo, itens aproveitáveis, nível de conservação, reparo e reciclagem."""

    allowed_roles = (Role.TECHNICIAN,)


class IsPlatformAdmin(HasRole):
    """Preço de venda, publicação, tabela de referência, estoque e usuários."""

    allowed_roles = (Role.ADMIN,)


class IsOwner(BasePermission):
    """Libera um objeto apenas para o dono dele (RN01, RNF06).

    A view informa em `owner_field` o nome do campo que aponta para o usuário
    (padrão: "user"). Exemplo para doações: `owner_field = "donor"`.

    Só é checada em views que chamam get_object() ou check_object_permissions().
    Use junto com o filtro do queryset por request.user, que é a defesa principal.
    """

    message = "Você não tem permissão para acessar este recurso."

    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated)

    def has_object_permission(self, request, view, obj):
        owner_field = getattr(view, "owner_field", "user")
        # Compara o "<campo>_id" com o id do usuário,
        # sem precisar buscar o usuário no banco
        return getattr(obj, f"{owner_field}_id", None) == request.user.pk
