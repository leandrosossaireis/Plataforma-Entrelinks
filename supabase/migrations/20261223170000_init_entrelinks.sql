-- ============================================================================
-- PLATAFORMA ENTRELINKS — SUPABASE SCHEMA COMPLETO (PostgreSQL + RLS + RPC)
-- Cole e execute este script inteiro uma única vez no SQL Editor do Supabase.
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. SETORES DA EMPRESA
create table if not exists public.departments (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  description text default '',
  color text default 'cyan',
  created_at timestamptz not null default now()
);

-- 2. PERFIS DE USUÁRIOS (vinculados ao Supabase Auth)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null,
  role text not null check (role in ('admin', 'employee')) default 'employee',
  department_id uuid references public.departments(id) on delete set null,
  job_title text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 3. CONVITES CONTROLADOS PELO ADMIN
create table if not exists public.invites (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  email text,
  full_name text,
  role text not null check (role in ('admin', 'employee')) default 'employee',
  department_id uuid references public.departments(id) on delete set null,
  job_title text not null default '',
  max_uses int not null default 1 check (max_uses >= 1),
  uses_count int not null default 0,
  active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- 4. CURSOS E DIRECIONAMENTO POR SETOR
create table if not exists public.courses (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  category text not null default 'Treinamento Interno',
  is_general boolean not null default true,
  published boolean not null default true,
  estimated_minutes int not null default 30,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.course_departments (
  course_id uuid not null references public.courses(id) on delete cascade,
  department_id uuid not null references public.departments(id) on delete cascade,
  primary key (course_id, department_id)
);

-- 5. MÓDULOS
create table if not exists public.modules (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  title text not null,
  description text not null default '',
  position int not null default 0,
  created_at timestamptz not null default now()
);

-- 6. CONTEÚDOS / AULAS
create table if not exists public.lessons (
  id uuid primary key default gen_random_uuid(),
  module_id uuid not null references public.modules(id) on delete cascade,
  title text not null,
  summary text not null default '',
  content_markdown text not null default '',
  video_url text not null default '',
  min_passing_score int not null default 70 check (min_passing_score between 0 and 100),
  position int not null default 0,
  created_at timestamptz not null default now()
);

-- 7. ANEXOS / PDFs DAS AULAS
create table if not exists public.lesson_attachments (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  title text not null,
  file_url text not null,
  file_size text not null default '',
  created_at timestamptz not null default now()
);

-- 8. QUESTÕES E ATIVIDADES (gabarito protegido via RLS)
create table if not exists public.questions (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  type text not null check (type in ('multiple_choice', 'true_false', 'essay')),
  prompt text not null,
  options jsonb not null default '[]'::jsonb,
  correct_option text,
  explanation text not null default '',
  allow_file_upload boolean not null default false,
  position int not null default 0,
  created_at timestamptz not null default now()
);

-- 9. PROGRESSO POR CONTEÚDO / AULA
create table if not exists public.lesson_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  content_completed boolean not null default false,
  objective_score numeric(5,2),
  objective_passed boolean not null default false,
  attempts_count int not null default 0,
  status text not null check (status in ('in_progress', 'pending_review', 'revision_requested', 'completed')) default 'in_progress',
  submitted_at timestamptz,
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (user_id, lesson_id)
);

-- 10. RESPOSTAS POR QUESTÃO / ATIVIDADE
create table if not exists public.question_submissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  question_id uuid not null references public.questions(id) on delete cascade,
  selected_option text,
  essay_text text,
  file_url text,
  file_name text,
  is_correct boolean,
  review_status text not null check (review_status in ('auto_graded', 'pending_review', 'approved', 'revision_requested')) default 'auto_graded',
  admin_feedback text not null default '',
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  submitted_at timestamptz not null default now(),
  unique (user_id, question_id)
);

-- ============================================================================
-- FUNÇÕES AUXILIARES E TRIGGERS DE AUTENTICAÇÃO
-- ============================================================================

create or replace function public.is_admin()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin' and active = true
  );
$$;

-- Verifica se a plataforma ainda não possui nenhum usuário (o 1º cadastro vira Admin Master)
-- ou valida um código de convite antes do signup
create or replace function public.check_registration_status(p_code text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int;
  v_inv record;
begin
  select count(*) into v_count from public.profiles;
  if v_count = 0 then
    return jsonb_build_object(
      'can_register', true,
      'is_first_admin', true,
      'role', 'admin',
      'message', 'Configuração inicial: o primeiro cadastro será o Administrador Geral.'
    );
  end if;

  if p_code is null or trim(p_code) = '' then
    return jsonb_build_object(
      'can_register', false,
      'is_first_admin', false,
      'message', 'Informe um código de convite válido fornecido pelo Administrador.'
    );
  end if;

  select i.*, d.name as department_name
  into v_inv
  from public.invites i
  left join public.departments d on d.id = i.department_id
  where upper(i.code) = upper(trim(p_code))
    and i.active = true
    and i.uses_count < i.max_uses;

  if not found then
    return jsonb_build_object(
      'can_register', false,
      'is_first_admin', false,
      'message', 'Código de convite inválido, desativado ou já utilizado.'
    );
  end if;

  return jsonb_build_object(
    'can_register', true,
    'is_first_admin', false,
    'role', v_inv.role,
    'department_id', v_inv.department_id,
    'department_name', v_inv.department_name,
    'job_title', v_inv.job_title,
    'suggested_name', v_inv.full_name,
    'suggested_email', v_inv.email
  );
end;
$$;

-- Trigger automático ao criar usuário no Supabase Auth
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int;
  v_code text;
  v_full_name text;
  v_inv public.invites%rowtype;
begin
  select count(*) into v_count from public.profiles;
  v_code := trim(coalesce(new.raw_user_meta_data->>'invite_code', ''));
  v_full_name := trim(coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)));

  if v_count = 0 then
    insert into public.profiles (id, email, full_name, role, job_title, active)
    values (new.id, new.email, v_full_name, 'admin', 'Administrador Geral', true);
    return new;
  end if;

  select * into v_inv
  from public.invites
  where upper(code) = upper(v_code)
    and active = true
    and uses_count < max_uses
  for update;

  if not found then
    raise exception 'Cadastro permitido apenas com código de convite válido da Entrelinks.';
  end if;

  if v_inv.email is not null and trim(v_inv.email) <> '' and lower(trim(v_inv.email)) <> lower(new.email) then
    raise exception 'Este convite é exclusivo para o e-mail %.', v_inv.email;
  end if;

  update public.invites
  set uses_count = uses_count + 1,
      active = case when uses_count + 1 >= max_uses then false else active end
  where id = v_inv.id;

  insert into public.profiles (id, email, full_name, role, department_id, job_title, active)
  values (
    new.id,
    new.email,
    coalesce(nullif(v_full_name, ''), coalesce(v_inv.full_name, split_part(new.email, '@', 1))),
    v_inv.role,
    v_inv.department_id,
    coalesce(v_inv.job_title, ''),
    true
  );

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- ============================================================================
-- RPC DE QUESTÕES PARA ALUNOS (SEM VAZAR GABARITO) E CORREÇÃO EM LOTE
-- ============================================================================

create or replace function public.get_lesson_questions_for_student(p_lesson_id uuid)
returns table (
  id uuid,
  lesson_id uuid,
  type text,
  prompt text,
  options jsonb,
  allow_file_upload boolean,
  position int,
  explanation text
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Não autenticado';
  end if;

  return query
  select
    q.id,
    q.lesson_id,
    q.type,
    q.prompt,
    q.options,
    q.allow_file_upload,
    q.position,
    case
      when public.is_admin() then q.explanation
      when exists (
        select 1 from public.question_submissions qs
        where qs.question_id = q.id
          and qs.user_id = auth.uid()
          and (qs.is_correct = true or qs.review_status = 'approved')
      ) then q.explanation
      else ''
    end as explanation
  from public.questions q
  where q.lesson_id = p_lesson_id
  order by q.position asc, q.created_at asc;
end;
$$;

-- Correção segura do formulário único por aula
create or replace function public.submit_lesson_batch(
  p_lesson_id uuid,
  p_answers jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_min_score int;
  v_q record;
  v_ans jsonb;
  v_selected text;
  v_essay text;
  v_file_url text;
  v_file_name text;
  v_obj_total int := 0;
  v_obj_correct int := 0;
  v_essay_total int := 0;
  v_essay_pending int := 0;
  v_essay_revision int := 0;
  v_is_correct boolean;
  v_score numeric(5,2) := 100;
  v_passed boolean := true;
  v_status text;
  v_existing public.question_submissions%rowtype;
  v_results jsonb := '[]'::jsonb;
begin
  if v_user_id is null then
    raise exception 'Usuário não autenticado.';
  end if;

  select min_passing_score into v_min_score
  from public.lessons
  where id = p_lesson_id;

  if not found then
    raise exception 'Aula não encontrada.';
  end if;

  for v_q in
    select * from public.questions
    where lesson_id = p_lesson_id
    order by position asc, created_at asc
  loop
    v_ans := coalesce(p_answers->(v_q.id::text), '{}'::jsonb);

    if v_q.type in ('multiple_choice', 'true_false') then
      v_obj_total := v_obj_total + 1;
      v_selected := coalesce(v_ans->>'selectedOption', '');
      v_is_correct := (v_selected <> '' and v_selected = coalesce(v_q.correct_option, ''));
      if v_is_correct then
        v_obj_correct := v_obj_correct + 1;
      end if;

      insert into public.question_submissions (
        user_id, lesson_id, question_id, selected_option, is_correct, review_status, submitted_at
      ) values (
        v_user_id, p_lesson_id, v_q.id, v_selected, v_is_correct, 'auto_graded', now()
      )
      on conflict (user_id, question_id) do update
      set selected_option = excluded.selected_option,
          is_correct = excluded.is_correct,
          review_status = 'auto_graded',
          submitted_at = now();

      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'questionId', v_q.id,
        'type', v_q.type,
        'isCorrect', v_is_correct,
        'reviewStatus', 'auto_graded',
        'explanation', case when v_is_correct then v_q.explanation else '' end
      ));
    else
      v_essay_total := v_essay_total + 1;
      v_essay := trim(coalesce(v_ans->>'essayText', ''));
      v_file_url := nullif(trim(coalesce(v_ans->>'fileUrl', '')), '');
      v_file_name := nullif(trim(coalesce(v_ans->>'fileName', '')), '');

      select * into v_existing
      from public.question_submissions
      where user_id = v_user_id and question_id = v_q.id;

      if found and v_existing.review_status = 'approved'
         and coalesce(v_existing.essay_text, '') = v_essay
         and coalesce(v_existing.file_url, '') = coalesce(v_file_url, '') then
        -- Mantém aprovação anterior caso não tenha alterado a resposta já aprovada
        v_results := v_results || jsonb_build_array(jsonb_build_object(
          'questionId', v_q.id,
          'type', v_q.type,
          'reviewStatus', 'approved',
          'adminFeedback', v_existing.admin_feedback
        ));
      else
        v_essay_pending := v_essay_pending + 1;
        insert into public.question_submissions (
          user_id, lesson_id, question_id, essay_text, file_url, file_name,
          is_correct, review_status, submitted_at
        ) values (
          v_user_id, p_lesson_id, v_q.id, v_essay, v_file_url, v_file_name,
          null, 'pending_review', now()
        )
        on conflict (user_id, question_id) do update
        set essay_text = excluded.essay_text,
            file_url = coalesce(excluded.file_url, public.question_submissions.file_url),
            file_name = coalesce(excluded.file_name, public.question_submissions.file_name),
            review_status = 'pending_review',
            submitted_at = now();

        v_results := v_results || jsonb_build_array(jsonb_build_object(
          'questionId', v_q.id,
          'type', v_q.type,
          'reviewStatus', 'pending_review'
        ));
      end if;
    end if;
  end loop;

  if v_obj_total > 0 then
    v_score := round((v_obj_correct::numeric / v_obj_total::numeric) * 100, 2);
    v_passed := (v_score >= v_min_score);
  else
    v_score := 100;
    v_passed := true;
  end if;

  if not v_passed then
    v_status := 'in_progress';
  elsif v_essay_pending > 0 then
    v_status := 'pending_review';
  else
    v_status := 'completed';
  end if;

  insert into public.lesson_progress (
    user_id, lesson_id, content_completed, objective_score, objective_passed,
    attempts_count, status, submitted_at, completed_at, updated_at
  ) values (
    v_user_id, p_lesson_id, true,
    case when v_obj_total > 0 then v_score else null end,
    v_passed, 1, v_status, now(),
    case when v_status = 'completed' then now() else null end,
    now()
  )
  on conflict (user_id, lesson_id) do update
  set content_completed = true,
      objective_score = case when v_obj_total > 0 then v_score else null end,
      objective_passed = v_passed,
      attempts_count = public.lesson_progress.attempts_count + 1,
      status = v_status,
      submitted_at = now(),
      completed_at = case when v_status = 'completed' then coalesce(public.lesson_progress.completed_at, now()) else null end,
      updated_at = now();

  return jsonb_build_object(
    'objectiveTotal', v_obj_total,
    'objectiveCorrect', v_obj_correct,
    'objectiveScore', case when v_obj_total > 0 then v_score else null end,
    'minPassingScore', v_min_score,
    'objectivePassed', v_passed,
    'essayTotal', v_essay_total,
    'essayPending', v_essay_pending,
    'lessonStatus', v_status,
    'results', v_results
  );
end;
$$;

-- Avaliação de questão dissertativa pelo Admin
create or replace function public.review_essay_submission(
  p_submission_id uuid,
  p_decision text,
  p_feedback text default ''
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sub public.question_submissions%rowtype;
  v_pending_count int;
  v_revision_count int;
  v_prog public.lesson_progress%rowtype;
  v_new_status text;
begin
  if not public.is_admin() then
    raise exception 'Apenas administradores podem avaliar atividades.';
  end if;

  if p_decision not in ('approved', 'revision_requested') then
    raise exception 'Decisão inválida.';
  end if;

  update public.question_submissions
  set review_status = p_decision,
      is_correct = (p_decision = 'approved'),
      admin_feedback = coalesce(p_feedback, ''),
      reviewed_by = auth.uid(),
      reviewed_at = now()
  where id = p_submission_id
  returning * into v_sub;

  if not found then
    raise exception 'Submissão não encontrada.';
  end if;

  select count(*) filter (where review_status = 'pending_review'),
         count(*) filter (where review_status = 'revision_requested')
  into v_pending_count, v_revision_count
  from public.question_submissions
  where user_id = v_sub.user_id and lesson_id = v_sub.lesson_id;

  select * into v_prog
  from public.lesson_progress
  where user_id = v_sub.user_id and lesson_id = v_sub.lesson_id;

  if found then
    if v_revision_count > 0 then
      v_new_status := 'revision_requested';
    elsif not v_prog.objective_passed then
      v_new_status := 'in_progress';
    elsif v_pending_count > 0 then
      v_new_status := 'pending_review';
    else
      v_new_status := 'completed';
    end if;

    update public.lesson_progress
    set status = v_new_status,
        completed_at = case when v_new_status = 'completed' then now() else null end,
        updated_at = now()
    where id = v_prog.id;
  end if;
end;
$$;

-- ============================================================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================================================

alter table public.departments enable row level security;
alter table public.profiles enable row level security;
alter table public.invites enable row level security;
alter table public.courses enable row level security;
alter table public.course_departments enable row level security;
alter table public.modules enable row level security;
alter table public.lessons enable row level security;
alter table public.lesson_attachments enable row level security;
alter table public.questions enable row level security;
alter table public.lesson_progress enable row level security;
alter table public.question_submissions enable row level security;

-- Departments
drop policy if exists "departments_read_all" on public.departments;
create policy "departments_read_all" on public.departments for select using (true);
drop policy if exists "departments_admin_all" on public.departments;
create policy "departments_admin_all" on public.departments for all using (public.is_admin()) with check (public.is_admin());

-- Profiles
drop policy if exists "profiles_read_own_or_admin" on public.profiles;
create policy "profiles_read_own_or_admin" on public.profiles for select using (auth.uid() = id or public.is_admin());
drop policy if exists "profiles_update_admin" on public.profiles;
create policy "profiles_update_admin" on public.profiles for update using (public.is_admin()) with check (public.is_admin());

-- Invites
drop policy if exists "invites_admin_all" on public.invites;
create policy "invites_admin_all" on public.invites for all using (public.is_admin()) with check (public.is_admin());

-- Courses & hierarchy
drop policy if exists "courses_read_auth" on public.courses;
create policy "courses_read_auth" on public.courses for select using (
  public.is_admin() or (
    auth.uid() is not null and published = true and (
      is_general = true or exists (
        select 1 from public.course_departments cd
        join public.profiles p on p.department_id = cd.department_id
        where cd.course_id = public.courses.id and p.id = auth.uid()
      )
    )
  )
);
drop policy if exists "courses_admin_all" on public.courses;
create policy "courses_admin_all" on public.courses for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "course_departments_read_auth" on public.course_departments;
create policy "course_departments_read_auth" on public.course_departments for select using (auth.uid() is not null);
drop policy if exists "course_departments_admin_all" on public.course_departments;
create policy "course_departments_admin_all" on public.course_departments for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "modules_read_auth" on public.modules;
create policy "modules_read_auth" on public.modules for select using (auth.uid() is not null);
drop policy if exists "modules_admin_all" on public.modules;
create policy "modules_admin_all" on public.modules for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "lessons_read_auth" on public.lessons;
create policy "lessons_read_auth" on public.lessons for select using (auth.uid() is not null);
drop policy if exists "lessons_admin_all" on public.lessons;
create policy "lessons_admin_all" on public.lessons for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "attachments_read_auth" on public.lesson_attachments;
create policy "attachments_read_auth" on public.lesson_attachments for select using (auth.uid() is not null);
drop policy if exists "attachments_admin_all" on public.lesson_attachments;
create policy "attachments_admin_all" on public.lesson_attachments for all using (public.is_admin()) with check (public.is_admin());

-- Questions: somente Admin lê a tabela bruta (alunos leem via get_lesson_questions_for_student)
drop policy if exists "questions_admin_all" on public.questions;
create policy "questions_admin_all" on public.questions for all using (public.is_admin()) with check (public.is_admin());

-- Progress & Submissions
drop policy if exists "lesson_progress_read" on public.lesson_progress;
create policy "lesson_progress_read" on public.lesson_progress for select using (auth.uid() = user_id or public.is_admin());
drop policy if exists "lesson_progress_write_own" on public.lesson_progress;
create policy "lesson_progress_write_own" on public.lesson_progress for insert with check (auth.uid() = user_id or public.is_admin());
drop policy if exists "lesson_progress_update_own" on public.lesson_progress;
create policy "lesson_progress_update_own" on public.lesson_progress for update using (auth.uid() = user_id or public.is_admin());

drop policy if exists "question_submissions_read" on public.question_submissions;
create policy "question_submissions_read" on public.question_submissions for select using (auth.uid() = user_id or public.is_admin());

-- ============================================================================
-- STORAGE BUCKETS (Materiais PDF & Entregas Práticas)
-- ============================================================================

insert into storage.buckets (id, name, public)
values ('course-materials', 'course-materials', true)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
values ('activity-submissions', 'activity-submissions', true)
on conflict (id) do nothing;

drop policy if exists "materials_public_read" on storage.objects;
create policy "materials_public_read" on storage.objects
  for select using (bucket_id in ('course-materials', 'activity-submissions'));

drop policy if exists "materials_admin_upload" on storage.objects;
create policy "materials_admin_upload" on storage.objects
  for insert with check (bucket_id = 'course-materials' and public.is_admin());

drop policy if exists "materials_admin_delete" on storage.objects;
create policy "materials_admin_delete" on storage.objects
  for delete using (bucket_id = 'course-materials' and public.is_admin());

drop policy if exists "submissions_auth_upload" on storage.objects;
create policy "submissions_auth_upload" on storage.objects
  for insert with check (bucket_id = 'activity-submissions' and auth.uid() is not null);

-- ============================================================================
-- SEED INICIAL DE SETORES DA ENTRELINKS
-- ============================================================================

insert into public.departments (name, description, color)
values
  ('Comercial', 'Vendas, prospecção e relacionamento com clientes', 'cyan'),
  ('Operações', 'Execução técnica, processos operacionais e entregas', 'indigo'),
  ('Suporte Técnico', 'Atendimento, diagnóstico e resolução de chamados', 'emerald'),
  ('Administrativo & RH', 'Gestão interna, financeiro e cultura organizacional', 'amber')
on conflict (name) do nothing;
