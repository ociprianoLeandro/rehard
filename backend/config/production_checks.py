"""Validação preventiva dos segredos mínimos no ambiente de homologação.

Não substitui revisão de infraestrutura nem mede entropia real dos segredos.
O Compose de desenvolvimento e a CI não habilitam esta verificação.
"""

def validate_environment(env):
    if env.get("DJANGO_DEBUG") != "0":
        raise ValueError("Homologação exige DJANGO_DEBUG=0.")

    key = env.get("DJANGO_SECRET_KEY", "")
    if len(key) < 50 or "SUBSTITUIR" in key.upper() or "CHANGE_ME" in key.upper():
        raise ValueError("Defina DJANGO_SECRET_KEY aleatória, com pelo menos 50 caracteres.")

    password = env.get("POSTGRES_PASSWORD", "")
    if len(password) < 16 or "SUBSTITUIR" in password.upper() or "CHANGE_ME" in password.upper():
        raise ValueError("Defina POSTGRES_PASSWORD forte, com pelo menos 16 caracteres.")

    hosts = [h.strip() for h in env.get("DJANGO_ALLOWED_HOSTS", "").split(",") if h.strip()]
    if "*" in hosts or not any(h not in ("api", "localhost", "127.0.0.1") and
                                "SEU_DOMINIO" not in h.upper() for h in hosts):
        raise ValueError("Configure o domínio público real em DJANGO_ALLOWED_HOSTS.")

    origins = [x.strip() for x in env.get("DJANGO_CSRF_TRUSTED_ORIGINS", "").split(",") if x.strip()]
    if not origins or any(not x.startswith("https://") or "SEU_DOMINIO" in x.upper() for x in origins):
        raise ValueError("Configure origens HTTPS reais em DJANGO_CSRF_TRUSTED_ORIGINS.")
