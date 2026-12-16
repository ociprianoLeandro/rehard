from unittest.mock import MagicMock, patch

import dns.exception
import dns.name
import dns.resolver
from django.core.exceptions import ValidationError
from django.test import SimpleTestCase, override_settings

from .email_domains import check_email_domain, lookup_mail_domain

LOOKUP = "accounts.email_domains.lookup_mail_domain"


@override_settings(EMAIL_DOMAIN_CHECK=True, EMAIL_ALLOW_TEST_DOMAINS=False)
class CheckEmailDomainTests(SimpleTestCase):
    def assert_refused(self, email, code, text):
        with self.assertRaises(ValidationError) as raised:
            check_email_domain(email)
        self.assertEqual(raised.exception.code, code)
        self.assertIn(text, raised.exception.messages[0])

    def test_erro_de_digitacao_sugere_correcao(self):
        with patch(LOOKUP) as lookup:
            self.assert_refused("ana@gmial.com", "typo", "Você quis dizer ana@gmail.com?")
            self.assert_refused("ana@gmail.co", "typo", "Você quis dizer ana@gmail.com?")
            self.assert_refused("ana@hotmial.com", "typo", "Você quis dizer ana@hotmail.com?")
            self.assert_refused("ana@outlok.com", "typo", "Você quis dizer ana@outlook.com?")
        lookup.assert_not_called()

    def test_normaliza_antes_de_checar(self):
        self.assert_refused(" Ana@GMIAL.COM ", "typo", "Você quis dizer ana@gmail.com?")

    def test_dominio_inexistente(self):
        with patch(LOOKUP, return_value="no_domain"):
            self.assert_refused("ana@dominio-inventado.com", "no_domain", "não existe")

    def test_dominio_que_nao_recebe_email(self):
        with patch(LOOKUP, return_value="no_mail"):
            self.assert_refused("ana@sem-correio.com", "no_mail", "não recebe e-mails")

    def test_dominio_valido_e_falha_de_rede_aceitos(self):
        with patch(LOOKUP, return_value="ok"):
            check_email_domain("ana@gmail.com")
        with patch(LOOKUP, return_value="unknown"), self.assertLogs("accounts.email_domains", "WARNING"):
            check_email_domain("ana@provedor.com.br")

    def test_dominio_reservado_recusado_no_site(self):
        with patch(LOOKUP) as lookup:
            self.assert_refused("qa@example.test", "reserved", "reservado para testes")
            self.assert_refused("x@example.com", "reserved", "reservado para testes")
            self.assert_refused("x@sub.example.org", "reserved", "reservado para testes")
        lookup.assert_not_called()

    @override_settings(EMAIL_ALLOW_TEST_DOMAINS=True)
    def test_dominio_reservado_aceito_em_ambiente_de_teste(self):
        with patch(LOOKUP) as lookup:
            check_email_domain("qa@example.test")
            check_email_domain("x@example.invalid")
        lookup.assert_not_called()

    @override_settings(EMAIL_DOMAIN_CHECK=False)
    def test_checagem_dns_desligada(self):
        with patch(LOOKUP) as lookup:
            check_email_domain("ana@qualquer-dominio.com")
            self.assert_refused("ana@gmial.com", "typo", "gmail.com")
        lookup.assert_not_called()

    def test_dominio_internacional(self):
        with patch(LOOKUP, return_value="ok") as lookup:
            check_email_domain("ana@açaí.com.br")
        lookup.assert_called_once_with("xn--aa-4iaz.com.br")

    def test_formato_sem_dominio(self):
        with patch(LOOKUP) as lookup:
            self.assert_refused("ana@", "invalid", "e-mail válido")
            self.assert_refused("ana@localhost", "invalid", "e-mail válido")
        lookup.assert_not_called()


def mx(*exchanges):
    return [MagicMock(exchange=dns.name.from_text(name)) for name in exchanges]


class LookupMailDomainTests(SimpleTestCase):
    def lookup(self, answers):
        """`answers` mapeia tipo de registro para resposta ou exceção."""
        def resolve(domain, rtype):
            result = answers.get(rtype, dns.resolver.NoAnswer())
            if isinstance(result, Exception):
                raise result
            return result

        with patch("dns.resolver.Resolver.resolve", side_effect=resolve):
            return lookup_mail_domain("exemplo.com.br")

    def test_mx_valido(self):
        self.assertEqual(self.lookup({"MX": mx("mx1.exemplo.com.br.")}), "ok")

    def test_null_mx_nao_recebe(self):  # RFC 7505, caso do gmail.co
        self.assertEqual(self.lookup({"MX": mx(".")}), "no_mail")

    def test_dominio_inexistente(self):
        self.assertEqual(self.lookup({"MX": dns.resolver.NXDOMAIN()}), "no_domain")

    def test_sem_mx_mas_com_endereco(self):  # RFC 5321: MX implícito
        self.assertEqual(self.lookup({"A": ["192.0.2.10"]}), "ok")
        self.assertEqual(self.lookup({"AAAA": ["2001:db8::1"]}), "ok")

    def test_sem_mx_e_sem_endereco(self):
        self.assertEqual(self.lookup({}), "no_mail")

    def test_falha_de_rede_e_desconhecido(self):
        self.assertEqual(self.lookup({"MX": dns.exception.Timeout()}), "unknown")
        self.assertEqual(self.lookup({"MX": dns.resolver.NoNameservers()}), "unknown")
