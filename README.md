# Entrelinks Academy — Plataforma Corporativa 100% GitHub (JS Criptografado AES-256-GCM)

Plataforma interna de treinamentos corporativos da **Entrelinks**, hospedada e operada **100% no GitHub Pages** sem nenhum banco de dados externo.

## Arquitetura 100% GitHub + Cofre Criptografado

- **Cofre Criptografado (`public/data/entrelinks.vault`):** Todos os cursos, módulos, aulas, questões, gabaritos, setores, convites e hashes de senha (`SHA-256` com salt) ficam cifrados com **AES-256-GCM (`PBKDF2` 100.000 iterações via Web Crypto API)** no envelope `ELK1.<base64>`.
- **Zero Serviços Externos:** Funciona direto em `https://leandrosossaireis.github.io/Plataforma-Entrelinks/`.
- **Publicação Direta pelo Painel Admin (1 Clique):**
  - No botão **Sincronizar GitHub**, o Admin pode colar um *Fine-Grained Personal Access Token* do GitHub (permissão *Contents: Read and Write* no repositório `Plataforma-Entrelinks`, salvo criptografado apenas no navegador do Admin) e clicar em **Publicar Alterações no GitHub Agora** para atualizar `public/data/entrelinks.vault` direto no branch `main`.
  - Também permite baixar `entrelinks.vault` manualmente e importar pacotes `.elk` assinados dos funcionários (por arquivo ou código `ELK1...` copiado).

## Acessos Iniciais do Cofre

- **Admin Geral:** `admin@entrelinks.com.br` / senha: `admin123`
- **Funcionário (Comercial):** `lucas@entrelinks.com.br` / senha: `123456`
- **Funcionária (Suporte):** `mariana@entrelinks.com.br` / senha: `123456`
- **Código de Convite Ativo:** `ENTRELINKS-2026`

## Desenvolvimento Local

```bash
npm install
npm run build
```
