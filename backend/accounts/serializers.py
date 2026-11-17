from django.conf import settings
from django.contrib.auth import authenticate
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework import serializers

from .models import User, UserManager

DUPLICATE_EMAIL = "Já existe um usuário com este e-mail."


class UserSerializer(serializers.ModelSerializer):
    """Dados públicos do próprio usuário. Nunca inclui senha."""

    class Meta:
        model = User
        fields = ("id", "email", "name", "role")
        read_only_fields = fields

class RegisterSerializer(serializers.ModelSerializer):
    """Cadastro de usuário comum com consentimento LGPD (RF01, RNF09)."""

    # trim_whitespace=False: espaços fazem parte da senha e não podem ser cortados
    password = serializers.CharField(write_only=True, trim_whitespace=False)
    accept_privacy_terms = serializers.BooleanField(write_only=True)

    class Meta:
        model = User
        # Sem "role": ninguém escolhe a própria função no cadastro
        fields = ("email", "name", "password", "accept_privacy_terms")

    def validate_email(self, value):
        email = UserManager.normalize(value)
        if User.objects.filter(email__iexact=email).exists():
            raise serializers.ValidationError(DUPLICATE_EMAIL)
        return email

    def validate_accept_privacy_terms(self, value):
        if value is not True:
            raise serializers.ValidationError(
                "É preciso aceitar o termo de privacidade."
            )
        return value

    def validate(self, attrs):
        # Validadores de senha do settings: tamanho mínimo, senha comum,
        # só números e parecida com o e-mail ou o nome
        user = User(email=attrs["email"], name=attrs["name"])
        try:
            validate_password(attrs["password"], user=user)
        except DjangoValidationError as exc:
            raise serializers.ValidationError({"password": list(exc.messages)})
        return attrs

    def create(self, validated_data):
        try:
            # atomic cria um "ponto de salvamento": se o banco recusar,
            # só esta operação é desfeita
            with transaction.atomic():
                return User.objects.create_user(
                    email=validated_data["email"],
                    password=validated_data["password"],
                    name=validated_data["name"],
                    privacy_consent_at=timezone.now(),
                    privacy_consent_version=settings.PRIVACY_TERMS_VERSION,
                )
        except IntegrityError:
            # Duas pessoas se cadastrando com o mesmo e-mail ao mesmo tempo:
            # as duas passam no validate_email, mas o índice único do banco barra a segunda
            raise serializers.ValidationError({"email": [DUPLICATE_EMAIL]})

class LoginSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate(self, attrs):
        user = authenticate(
            request=self.context.get("request"),
            email=attrs["email"],
            password=attrs["password"],
        )
        if user is None:
            # Mensagem genérica: não revela se o e-mail existe ou se a senha está errada
            raise serializers.ValidationError("E-mail ou senha inválidos.")
        attrs["user"] = user
        return attrs
