# Entrelinks Academy — Plataforma Corporativa de Ensino

Plataforma interna de treinamentos corporativos da **Entrelinks**, construída em **React + TypeScript + Vite + Tailwind CSS (Dark Mode)** com deploy estático automatizado no **GitHub Pages** e sincronização em tempo real via **Supabase (PostgreSQL + Auth + Storage)**.

## Funcionalidades Principais

- **Dois Perfis Integrados:**
  - **Funcionário (Aluno):** Catálogo direcionado ao seu setor + cursos gerais, player de aulas com vídeo embarcado (YouTube, Vimeo, Loom, Google Drive), textos formatados, download de PDFs/anexos, formulário de envio único por aula com rascunho automático e barras de progresso por questão/atividade, conteúdo e curso.
  - **Painel Admin Completo:** Criação e edição de Cursos → Módulos → Conteúdos/Aulas → Questões (Múltipla Escolha, Verdadeiro/Falso e Dissertativas/Práticas com upload), gestão de Setores, geração de links/códigos de convite, fila de correção de dissertativas com feedback e exportação de relatórios em **CSV (compatível com Excel)**.
- **Segurança de Gabarito no Supabase:** As respostas corretas das questões objetivas ficam protegidas por RLS no PostgreSQL e a correção do lote ocorre no banco via RPC (`submit_lesson_batch`), sem expor o gabarito no navegador do aluno.
- **Modo Local Instantâneo:** Enquanto as chaves do Supabase não forem configuradas, a plataforma funciona imediatamente em modo local persistente para testes e homologação.

---

## Como Conectar o Supabase Gratuito (2 minutos)

1. Crie um projeto gratuito em [supabase.com](https://supabase.com).
2. No painel do Supabase, abra **SQL Editor → New Query**, cole todo o conteúdo de [`supabase/schema.sql`](./supabase/schema.sql) e clique em **Run**.
3. *(Recomendado para uso interno)* Em **Authentication → Providers → Email**, desative **Confirm email** para que os funcionários convidados entrem imediatamente ao ativar o convite.
4. Em **Project Settings → API**, copie a **Project URL** e a chave pública **`anon` / `publishable`**.
5. No seu repositório do GitHub (`Plataforma-Entrelinks`), acesse **Settings → Secrets and variables → Actions → New repository secret** e crie:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
6. Em **Settings → Pages**, em *Build and deployment → Source*, selecione **GitHub Actions**.
7. O primeiro usuário que se cadastrar na aba **Ativar Convite** com o banco limpo torna-se automaticamente o **Administrador Geral**.

---

## Desenvolvimento Local

```bash
npm install
npm run dev
```

Para gerar o pacote estático de produção:

```bash
npm run build
```
