import fs from 'node:fs';
import path from 'node:path';

const VAULT_HEADER = 'ELK1.';
const DEFAULT_VAULT_SECRET = 'Entrelinks-Academy-Corporate-Vault-2026::AES-256-GCM';

async function hashUserPassword(email, password) {
  const normalized = `entrelinks-auth-v2::${email.trim().toLowerCase()}::${password}`;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(normalized));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function encryptPayload(payload) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const enc = new TextEncoder();

  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(DEFAULT_VAULT_SECRET),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 100_000, hash: 'SHA-256' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt']
  );

  const encryptedBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    enc.encode(JSON.stringify(payload))
  );

  const cipherBytes = new Uint8Array(encryptedBuf);
  const combined = new Uint8Array(salt.length + iv.length + cipherBytes.length);
  combined.set(salt, 0);
  combined.set(iv, salt.length);
  combined.set(cipherBytes, salt.length + iv.length);

  return `${VAULT_HEADER}${Buffer.from(combined).toString('base64')}`;
}

async function main() {
  const now = '2026-12-23T17:00:00.000Z';
  const [adminHash, lucasHash, marianaHash] = await Promise.all([
    hashUserPassword('admin@entrelinks.com.br', 'admin123'),
    hashUserPassword('lucas@entrelinks.com.br', '123456'),
    hashUserPassword('mariana@entrelinks.com.br', '123456'),
  ]);

  const seed = {
    vaultRevision: 1,
    updatedAt: now,
    departments: [
      { id: 'dept-comercial', name: 'Comercial', description: 'Prospecção, negociação, CRM e relacionamento com clientes', color: 'cyan', createdAt: now },
      { id: 'dept-operacoes', name: 'Operações', description: 'Implantação técnica, fluxos internos e qualidade de entrega', color: 'indigo', createdAt: now },
      { id: 'dept-suporte', name: 'Suporte Técnico', description: 'Atendimento N1/N2, SLA e diagnóstico de chamados', color: 'emerald', createdAt: now },
      { id: 'dept-adm', name: 'Administrativo & RH', description: 'Processos corporativos, compliance e gestão de pessoas', color: 'amber', createdAt: now },
    ],
    profiles: [
      { id: 'user-admin', email: 'admin@entrelinks.com.br', fullName: 'Gestão Entrelinks', role: 'admin', departmentId: 'dept-adm', jobTitle: 'Administrador da Plataforma', active: true, createdAt: now, passwordHash: adminHash },
      { id: 'user-lucas', email: 'lucas@entrelinks.com.br', fullName: 'Lucas Mendes', role: 'employee', departmentId: 'dept-comercial', jobTitle: 'Consultor Comercial', active: true, createdAt: now, passwordHash: lucasHash },
      { id: 'user-mariana', email: 'mariana@entrelinks.com.br', fullName: 'Mariana Costa', role: 'employee', departmentId: 'dept-suporte', jobTitle: 'Analista de Suporte N2', active: true, createdAt: now, passwordHash: marianaHash },
    ],
    invites: [
      { id: 'inv-geral-01', code: 'ENTRELINKS-2026', email: null, fullName: null, role: 'employee', departmentId: 'dept-operacoes', jobTitle: 'Analista de Operações', maxUses: 25, usesCount: 0, active: true, createdAt: now },
    ],
    courses: [
      {
        id: 'course-onboarding',
        title: 'Onboarding Corporativo Entrelinks',
        description: 'Integração oficial para todos os colaboradores: cultura operacional, segurança da informação, ferramentas internas e padrões de comunicação.',
        category: 'Integração Geral',
        isGeneral: true,
        departmentIds: [],
        published: true,
        estimatedMinutes: 45,
        createdAt: now,
        modules: [
          {
            id: 'mod-onb-1',
            courseId: 'course-onboarding',
            title: 'Módulo 1 — Cultura, Processos e Segurança',
            description: 'Fundamentos essenciais para o dia a dia na Entrelinks.',
            position: 1,
            lessons: [
              {
                id: 'les-onb-1',
                moduleId: 'mod-onb-1',
                title: 'Boas-vindas e Padrão Operacional Entrelinks',
                summary: 'Como organizamos nossas rotinas, canais oficiais e entregas.',
                videoUrl: '',
                minPassingScore: 70,
                position: 1,
                contentMarkdown: '## Bem-vindo à Entrelinks\n\nNossa operação é guiada por três pilares inegociáveis: **clareza na comunicação**, **registro rastreável** e **responsabilidade de ponta a ponta**.\n\n### Diretrizes de Rotina\n- Toda demanda de cliente ou alinhamento entre setores deve estar documentada na ferramenta oficial do setor (evite decisões perdidas em conversas paralelas).\n- Ao assumir uma tarefa, mantenha o status atualizado para que o restante do time tenha visibilidade real do andamento.\n- Em caso de bloqueio técnico, escale rapidamente informando: *o que foi tentado*, *qual erro ocorreu* e *qual impacto atual*.\n\n> Dica prática: antes de encerrar o expediente, revise as pendências críticas do seu painel para garantir que nenhuma entrega fique sem posicionamento.',
                attachments: [
                  { id: 'att-onb-1', lessonId: 'les-onb-1', title: 'Manual de Cultura e Boas Práticas Entrelinks (PDF)', fileUrl: 'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf', fileSize: '132 KB' },
                ],
                questions: [
                  {
                    id: 'q-onb-1',
                    lessonId: 'les-onb-1',
                    type: 'multiple_choice',
                    prompt: 'Qual é o procedimento correto na Entrelinks ao encontrar um bloqueio técnico em uma entrega crítica?',
                    options: [
                      { id: 'A', text: 'Aguardar a reunião semanal para mencionar o problema ao gestor.' },
                      { id: 'B', text: 'Escalar rapidamente informando o que já foi testado, o erro observado e o impacto atual.' },
                      { id: 'C', text: 'Pausar a demanda sem atualizar o status até conseguir resolver sozinho.' },
                      { id: 'D', text: 'Encerrar o chamado e pedir ao cliente que abra outro no dia seguinte.' },
                    ],
                    correctOption: 'B',
                    explanation: 'Escalar cedo com contexto técnico (testes feitos, erro e impacto) reduz o tempo de resolução e mantém a transparência.',
                    allowFileUpload: false,
                    position: 1,
                  },
                  {
                    id: 'q-onb-2',
                    lessonId: 'les-onb-1',
                    type: 'true_false',
                    prompt: 'Decisões importantes sobre projetos ou clientes devem sempre ficar registradas na ferramenta oficial do setor.',
                    options: [
                      { id: 'true', text: 'Verdadeiro' },
                      { id: 'false', text: 'Falso' },
                    ],
                    correctOption: 'true',
                    explanation: 'O registro centralizado garante histórico, auditoria e continuidade caso outro colega precise atuar na conta.',
                    allowFileUpload: false,
                    position: 2,
                  },
                ],
              },
              {
                id: 'les-onb-2',
                moduleId: 'mod-onb-1',
                title: 'Segurança da Informação e Acessos Corporativos',
                summary: 'Proteção de credenciais, LGPD e boas práticas com dados de clientes.',
                videoUrl: '',
                minPassingScore: 70,
                position: 2,
                contentMarkdown: '## Segurança de Credenciais e Dados\n\nCada colaborador é responsável direto pelos acessos vinculados ao seu perfil corporativo.\n\n### Regras Obrigatórias\n- **Autenticação e Senhas:** Nunca compartilhe sua senha individual em grupos ou planilhas abertas. Utilize apenas o cofre corporativo autorizado quando um acesso técnico precisar ser compartilhado com a equipe.\n- **Dados de Clientes (LGPD):** Exporte relatórios contendo dados pessoais apenas quando estritamente necessário para a operação e remova cópias temporárias locais após a conclusão.\n- **Verificação de Links:** Antes de autenticar em qualquer painel, confira o domínio oficial para evitar tentativas de phishing.',
                attachments: [],
                questions: [
                  {
                    id: 'q-onb-3',
                    lessonId: 'les-onb-2',
                    type: 'multiple_choice',
                    prompt: 'Como credenciais técnicas compartilhadas de sistemas devem ser armazenadas e repassadas internamente?',
                    options: [
                      { id: 'A', text: 'Por mensagem direta ou bloco de notas na área de trabalho.' },
                      { id: 'B', text: 'Em planilha pública para facilitar o acesso rápido.' },
                      { id: 'C', text: 'Exclusivamente pelo cofre de senhas corporativo homologado.' },
                    ],
                    correctOption: 'C',
                    explanation: 'O cofre corporativo controla permissões por cargo, registra acessos e permite revogação imediata.',
                    allowFileUpload: false,
                    position: 1,
                  },
                  {
                    id: 'q-onb-4',
                    lessonId: 'les-onb-2',
                    type: 'essay',
                    prompt: 'Atividade Prática: Descreva um cenário do seu setor em que você lida com informações sensíveis de clientes e quais 2 cuidados práticos você aplicará no dia a dia.',
                    options: [],
                    explanation: '',
                    allowFileUpload: true,
                    position: 2,
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        id: 'course-comercial',
        title: 'Playbook Comercial & Qualificação Consultiva',
        description: 'Treinamento exclusivo do time Comercial sobre diagnóstico de necessidades, registro no CRM e condução de propostas Entrelinks.',
        category: 'Vendas & CRM',
        isGeneral: false,
        departmentIds: ['dept-comercial'],
        published: true,
        estimatedMinutes: 35,
        createdAt: now,
        modules: [
          {
            id: 'mod-com-1',
            courseId: 'course-comercial',
            title: 'Módulo 1 — Diagnóstico e Passagem de Bastão',
            description: 'Como qualificar oportunidades com precisão técnica.',
            position: 1,
            lessons: [
              {
                id: 'les-com-1',
                moduleId: 'mod-com-1',
                title: 'Qualificação de Oportunidades e Handoff para Operações',
                summary: 'Critérios objetivos para propostas sustentáveis e implantação sem atrito.',
                videoUrl: '',
                minPassingScore: 75,
                position: 1,
                contentMarkdown: '## Qualificação antes da Proposta\n\nUma venda bem feita começa por mapear expectativas reais e restrições técnicas antes de prometer prazos.\n\n### Checklist de Handoff (Comercial → Operações)\n- Escopo contratado detalhado no CRM com expectativas principais do cliente.\n- Responsável técnico do lado do cliente identificado (nome, cargo e contato).\n- Prazos alinhados de acordo com a tabela vigente de SLA de implantação.',
                attachments: [],
                questions: [
                  {
                    id: 'q-com-1',
                    lessonId: 'les-com-1',
                    type: 'true_false',
                    prompt: 'O envio do contrato assinado dispensa o preenchimento do resumo técnico de handoff no CRM.',
                    options: [
                      { id: 'true', text: 'Verdadeiro' },
                      { id: 'false', text: 'Falso' },
                    ],
                    correctOption: 'false',
                    explanation: 'Sem o registro estruturado de handoff no CRM, a equipe de Operações perde contexto crítico acordado durante a negociação.',
                    allowFileUpload: false,
                    position: 1,
                  },
                  {
                    id: 'q-com-2',
                    lessonId: 'les-com-1',
                    type: 'essay',
                    prompt: 'Simulação de Handoff: Redija um resumo enxuto (5 a 8 linhas) passando um novo cliente fictício para a equipe de Operações.',
                    options: [],
                    explanation: '',
                    allowFileUpload: false,
                    position: 2,
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        id: 'course-suporte',
        title: 'Protocolo de Atendimento Técnico e SLA',
        description: 'Diretrizes para triagem, reprodução de incidentes, comunicação clara com o usuário e escalonamento N2/N3.',
        category: 'Operação Técnica',
        isGeneral: false,
        departmentIds: ['dept-suporte', 'dept-operacoes'],
        published: true,
        estimatedMinutes: 40,
        createdAt: now,
        modules: [
          {
            id: 'mod-sup-1',
            courseId: 'course-suporte',
            title: 'Módulo 1 — Triagem e Resolução Estruturada',
            description: 'Classificação de severidade e documentação de chamados.',
            position: 1,
            lessons: [
              {
                id: 'les-sup-1',
                moduleId: 'mod-sup-1',
                title: 'Classificação de Severidade e Primeiro Retorno',
                summary: 'Como priorizar chamados críticos e orientar o cliente com precisão.',
                videoUrl: '',
                minPassingScore: 70,
                position: 1,
                contentMarkdown: '## Níveis de Severidade no Suporte\n\n- **Crítico (S1):** Indisponibilidade total da operação do cliente. Primeiro diagnóstico em até 15 minutos.\n- **Alto (S2):** Funcionalidade principal degradada sem solução de contorno imediata.\n- **Normal (S3):** Dúvidas operacionais, ajustes pontuais ou solicitações planejadas.',
                attachments: [],
                questions: [
                  {
                    id: 'q-sup-1',
                    lessonId: 'les-sup-1',
                    type: 'multiple_choice',
                    prompt: 'Um cliente reporta paralisação completa do ambiente em horário comercial. Qual classificação deve ser atribuída?',
                    options: [
                      { id: 'A', text: 'Normal (S3)' },
                      { id: 'B', text: 'Alto (S2)' },
                      { id: 'C', text: 'Crítico (S1)' },
                    ],
                    correctOption: 'C',
                    explanation: 'Indisponibilidade total em produção caracteriza incidente Crítico (S1) com prioridade máxima.',
                    allowFileUpload: false,
                    position: 1,
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
    lessonProgress: [
      { id: 'lp-demo-1', userId: 'user-lucas', lessonId: 'les-onb-1', contentCompleted: true, objectiveScore: 100, objectivePassed: true, attemptsCount: 1, status: 'completed', submittedAt: now, completedAt: now, updatedAt: now },
      { id: 'lp-demo-2', userId: 'user-lucas', lessonId: 'les-onb-2', contentCompleted: true, objectiveScore: 100, objectivePassed: true, attemptsCount: 1, status: 'pending_review', submittedAt: now, completedAt: null, updatedAt: now },
    ],
    questionSubmissions: [
      { id: 'qs-demo-1', userId: 'user-lucas', lessonId: 'les-onb-1', questionId: 'q-onb-1', selectedOption: 'B', isCorrect: true, reviewStatus: 'auto_graded', adminFeedback: '', submittedAt: now },
      { id: 'qs-demo-2', userId: 'user-lucas', lessonId: 'les-onb-1', questionId: 'q-onb-2', selectedOption: 'true', isCorrect: true, reviewStatus: 'auto_graded', adminFeedback: '', submittedAt: now },
      { id: 'qs-demo-3', userId: 'user-lucas', lessonId: 'les-onb-2', questionId: 'q-onb-3', selectedOption: 'C', isCorrect: true, reviewStatus: 'auto_graded', adminFeedback: '', submittedAt: now },
      { id: 'qs-demo-4', userId: 'user-lucas', lessonId: 'les-onb-2', questionId: 'q-onb-4', essayText: 'No Comercial recebemos contratos com CPF/CNPJ e contatos diretos dos decisores. Cuidados práticos: 1) Salvar os documentos direto no CRM oficial sem manter cópias na pasta Downloads pessoal; 2) Compartilhar acessos apenas via cofre corporativo.', isCorrect: null, reviewStatus: 'pending_review', adminFeedback: '', submittedAt: now },
    ],
  };

  const encrypted = await encryptPayload(seed);
  fs.mkdirSync(path.resolve('public/data/submissions'), { recursive: true });
  fs.writeFileSync(path.resolve('public/data/entrelinks.vault'), encrypted, 'utf8');
  fs.writeFileSync(path.resolve('public/data/submissions/.gitkeep'), '', 'utf8');
  console.log('Generated encrypted vault public/data/entrelinks.vault (' + encrypted.length + ' chars)');
}

main();
