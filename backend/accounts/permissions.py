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
