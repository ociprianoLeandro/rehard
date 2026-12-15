from django.contrib.auth import login, logout, update_session_auth_hash
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from .serializers import (
    LoginSerializer,
    PasswordChangeSerializer,
    ProfileNameSerializer,
    RegisterSerializer,
    UserSerializer,
)


@method_decorator(ensure_csrf_cookie, name="dispatch")
class CsrfView(APIView):
    """Entrega o cookie csrftoken. O frontend chama antes do primeiro POST."""

    permission_classes = [AllowAny]

    def get(self, request):
        return Response(status=status.HTTP_204_NO_CONTENT)


@method_decorator(csrf_protect, name="dispatch")
class RegisterView(APIView):
    """Cadastro de usuário comum. Já deixa o usuário logado ao final."""

    permission_classes = [AllowAny]

    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)  # inválido: responde 400 sozinho
        user = serializer.save()  # chama o create() do serializer
        login(request, user)
        return Response(UserSerializer(user).data, status=status.HTTP_201_CREATED)


@method_decorator(csrf_protect, name="dispatch")
class LoginView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = LoginSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        user = serializer.validated_data["user"]
        login(request, user)
        return Response(UserSerializer(user).data)


class LogoutView(APIView):
    # Sem permission_classes: vale o padrão do settings (IsAuthenticated)

    def post(self, request):
        logout(request)
        return Response(status=status.HTTP_204_NO_CONTENT)


class MeView(APIView):
    """Dados do usuário logado. Sem login, responde 403."""

    def get(self, request):
        return Response(UserSerializer(request.user).data)

    def patch(self, request):
        """Muda só o nome; e-mail e função seguem pelo /admin (RH-18)."""
        form = ProfileNameSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        request.user.name = form.validated_data["name"]
        request.user.save(update_fields=["name"])
        return Response(UserSerializer(request.user).data)


class PasswordChangeView(APIView):
    """Troca de senha com a senha atual; a sessão continua válida (RNF05)."""

    def post(self, request):
        form = PasswordChangeSerializer(data=request.data, context={"user": request.user})
        form.is_valid(raise_exception=True)
        request.user.set_password(form.validated_data["new_password"])
        request.user.save(update_fields=["password"])
        update_session_auth_hash(request, request.user)
        return Response(status=status.HTTP_204_NO_CONTENT)
