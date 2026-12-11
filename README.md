# rehard
Sistema web para doação e reaproveitamento de hardware recondicionado

- [Cadastro de doações em João Pessoa (RH-04)](docs/rh-04-doacoes.md)
- [Interface adaptada do protótipo reHard](docs/prototipo-nextjs.md)
- [Catálogo público (RH-10)](docs/catalogo.md)

- [Pix de homologação Sandbox (RH-12)](docs/pix-sandbox.md)

## Organização do repositório

O código executável fica nas pastas `backend/` (Django) e `frontend/` (Next.js) da **raiz**. Evite criar uma segunda pasta `rehard/` com cópias desses componentes; a CI e o Docker Compose não executam esses arquivos duplicados.

- [Implantação de homologação com Docker](docs/deploy-homologacao.md)
