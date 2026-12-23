import { getSupabaseClient } from '../lib/supabase';
import { createInitialSeedState, LocalDatabaseState } from '../lib/seed';
import { formatFileSize } from '../utils/media';
import {
  AppSnapshot,
  BatchSubmissionOutcome,
  BatchSubmissionResultItem,
  Course,
  CourseModule,
  Department,
  Invite,
  Lesson,
  LessonAttachment,
  LessonDraftAnswers,
  LessonProgressRecord,
  Question,
  QuestionOption,
  QuestionSubmissionRecord,
  QuestionType,
  RegistrationCheckResult,
  UserProfile,
  UserRole,
} from '../types/domain';

const LOCAL_DB_KEY = 'entrelinks_academy_local_db_v1';
const LOCAL_SESSION_KEY = 'entrelinks_academy_local_session_v1';

function uid(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function generateInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let part = '';
  for (let i = 0; i < 6; i++) {
    part += chars[Math.floor(Math.random() * chars.length)];
  }
  return `ELK-${part}`;
}

function readLocalDb(): LocalDatabaseState {
  try {
    const raw = localStorage.getItem(LOCAL_DB_KEY);
    if (raw) {
      return JSON.parse(raw) as LocalDatabaseState;
    }
  } catch {
    // fallback to seed
  }
  const seeded = createInitialSeedState();
  localStorage.setItem(LOCAL_DB_KEY, JSON.stringify(seeded));
  return seeded;
}

function writeLocalDb(state: LocalDatabaseState): void {
  localStorage.setItem(LOCAL_DB_KEY, JSON.stringify(state));
}

function stripPassword(p: UserProfile & { passwordHash?: string }): UserProfile {
  const { passwordHash: _pw, ...clean } = p;
  return clean;
}

async function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Falha ao ler arquivo local.'));
    reader.readAsDataURL(file);
  });
}

export const dataService = {
  getMode(): 'supabase' | 'local' {
    return getSupabaseClient() ? 'supabase' : 'local';
  },

  resetLocalDemoData(): void {
    const seeded = createInitialSeedState();
    writeLocalDb(seeded);
  },

  getLocalDemoAccounts(): { label: string; email: string; role: string }[] {
    return [
      { label: 'Admin Geral', email: 'admin@entrelinks.com.br', role: 'Painel Admin + Visão Geral' },
      { label: 'Lucas (Comercial)', email: 'lucas@entrelinks.com.br', role: 'Funcionário • Setor Comercial' },
      { label: 'Mariana (Suporte)', email: 'mariana@entrelinks.com.br', role: 'Funcionária • Suporte Técnico' },
    ];
  },

  // ==========================================================================
  // AUTENTICAÇÃO E SESSÃO
  // ==========================================================================

  async getCurrentUser(): Promise<UserProfile | null> {
    const sb = getSupabaseClient();
    if (sb) {
      const { data: sessionData } = await sb.auth.getSession();
      const authUser = sessionData.session?.user;
      if (!authUser) return null;

      const { data: prof, error } = await sb
        .from('profiles')
        .select('*')
        .eq('id', authUser.id)
        .maybeSingle();

      if (error || !prof) return null;
      if (!prof.active) {
        await sb.auth.signOut();
        throw new Error('Sua conta está desativada. Contate o Administrador.');
      }

      return {
        id: prof.id,
        email: prof.email,
        fullName: prof.full_name,
        role: prof.role as UserRole,
        departmentId: prof.department_id,
        jobTitle: prof.job_title || '',
        active: prof.active,
        createdAt: prof.created_at,
      };
    }

    const userId = localStorage.getItem(LOCAL_SESSION_KEY);
    if (!userId) return null;
    const db = readLocalDb();
    const found = db.profiles.find((p) => p.id === userId && p.active);
    return found ? stripPassword(found) : null;
  },

  async signIn(email: string, password: string): Promise<UserProfile> {
    const cleanEmail = email.trim().toLowerCase();
    const sb = getSupabaseClient();

    if (sb) {
      const { data, error } = await sb.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });
      if (error || !data.user) {
        throw new Error(error?.message || 'E-mail ou senha inválidos.');
      }
      const profile = await this.getCurrentUser();
      if (!profile) {
        throw new Error('Perfil não encontrado. Verifique se o script SQL foi executado no Supabase.');
      }
      return profile;
    }

    const db = readLocalDb();
    const user = db.profiles.find((p) => p.email.toLowerCase() === cleanEmail);
    if (!user || user.passwordHash !== password) {
      throw new Error('E-mail ou senha incorretos.');
    }
    if (!user.active) {
      throw new Error('Conta desativada pelo Administrador.');
    }
    localStorage.setItem(LOCAL_SESSION_KEY, user.id);
    return stripPassword(user);
  },

  async quickLocalLogin(email: string): Promise<UserProfile> {
    const db = readLocalDb();
    const user = db.profiles.find((p) => p.email.toLowerCase() === email.toLowerCase());
    if (!user) throw new Error('Conta de demonstração não encontrada.');
    localStorage.setItem(LOCAL_SESSION_KEY, user.id);
    return stripPassword(user);
  },

  async signOut(): Promise<void> {
    const sb = getSupabaseClient();
    if (sb) {
      await sb.auth.signOut();
      return;
    }
    localStorage.removeItem(LOCAL_SESSION_KEY);
  },

  async checkInviteCode(code?: string): Promise<RegistrationCheckResult> {
    const sb = getSupabaseClient();
    if (sb) {
      const { data, error } = await sb.rpc('check_registration_status', {
        p_code: code?.trim() || null,
      });
      if (error) {
        throw new Error(
          'Não foi possível validar o convite no Supabase. Confirme se executou supabase/schema.sql.'
        );
      }
      return {
        canRegister: Boolean(data?.can_register),
        isFirstAdmin: Boolean(data?.is_first_admin),
        role: data?.role,
        departmentId: data?.department_id ?? null,
        departmentName: data?.department_name ?? null,
        jobTitle: data?.job_title ?? '',
        suggestedName: data?.suggested_name ?? null,
        suggestedEmail: data?.suggested_email ?? null,
        message: data?.message ?? '',
      };
    }

    const db = readLocalDb();
    if (db.profiles.length === 0) {
      return {
        canRegister: true,
        isFirstAdmin: true,
        role: 'admin',
        message: 'Primeiro acesso: esta conta será configurada como Administrador Geral.',
      };
    }

    const clean = (code || '').trim().toUpperCase();
    if (!clean) {
      return {
        canRegister: false,
        isFirstAdmin: false,
        message: 'Informe o código de convite fornecido pelo Administrador (ex: ENTRELINKS-2026).',
      };
    }

    const inv = db.invites.find(
      (i) => i.code.toUpperCase() === clean && i.active && i.usesCount < i.maxUses
    );
    if (!inv) {
      return {
        canRegister: false,
        isFirstAdmin: false,
        message: 'Código de convite inválido, expirado ou já utilizado.',
      };
    }

    const dept = db.departments.find((d) => d.id === inv.departmentId);
    return {
      canRegister: true,
      isFirstAdmin: false,
      role: inv.role,
      departmentId: inv.departmentId,
      departmentName: dept?.name || null,
      jobTitle: inv.jobTitle,
      suggestedName: inv.fullName || null,
      suggestedEmail: inv.email || null,
    };
  },

  async signUpWithInvite(params: {
    email: string;
    password: string;
    fullName: string;
    inviteCode?: string;
  }): Promise<UserProfile> {
    const cleanEmail = params.email.trim().toLowerCase();
    const cleanName = params.fullName.trim();
    const cleanCode = (params.inviteCode || '').trim().toUpperCase();

    if (!cleanEmail || !cleanName || params.password.length < 6) {
      throw new Error('Preencha nome, e-mail válido e senha com pelo menos 6 caracteres.');
    }

    const sb = getSupabaseClient();
    if (sb) {
      const check = await this.checkInviteCode(cleanCode);
      if (!check.canRegister) {
        throw new Error(check.message || 'Código de convite inválido.');
      }

      const { data, error } = await sb.auth.signUp({
        email: cleanEmail,
        password: params.password,
        options: {
          data: {
            full_name: cleanName,
            invite_code: cleanCode,
          },
        },
      });

      if (error) {
        throw new Error(error.message);
      }

      if (!data.session) {
        throw new Error(
          'Conta criada! Caso a confirmação de e-mail esteja ativa no Supabase Auth, confirme seu e-mail (ou desative "Confirm email" em Authentication → Providers → Email para login imediato).'
        );
      }

      const profile = await this.getCurrentUser();
      if (!profile) {
        throw new Error('Conta criada, faça login para continuar.');
      }
      return profile;
    }

    const db = readLocalDb();
    if (db.profiles.some((p) => p.email.toLowerCase() === cleanEmail)) {
      throw new Error('Já existe um funcionário cadastrado com este e-mail.');
    }

    let role: UserRole = 'employee';
    let departmentId: string | null = null;
    let jobTitle = '';

    if (db.profiles.length === 0) {
      role = 'admin';
      jobTitle = 'Administrador Geral';
    } else {
      const inv = db.invites.find(
        (i) => i.code.toUpperCase() === cleanCode && i.active && i.usesCount < i.maxUses
      );
      if (!inv) {
        throw new Error('Código de convite inválido ou expirado.');
      }
      if (inv.email && inv.email.trim().toLowerCase() !== cleanEmail) {
        throw new Error(`Este convite é exclusivo para ${inv.email}.`);
      }
      inv.usesCount += 1;
      if (inv.usesCount >= inv.maxUses) {
        inv.active = false;
      }
      role = inv.role;
      departmentId = inv.departmentId;
      jobTitle = inv.jobTitle;
    }

    const newUser = {
      id: uid('user'),
      email: cleanEmail,
      fullName: cleanName,
      role,
      departmentId,
      jobTitle,
      active: true,
      createdAt: new Date().toISOString(),
      passwordHash: params.password,
    };

    db.profiles.push(newUser);
    writeLocalDb(db);
    localStorage.setItem(LOCAL_SESSION_KEY, newUser.id);
    return stripPassword(newUser);
  },

  // ==========================================================================
  // CARREGAMENTO COMPLETO DO ESTADO (SNAPSHOT)
  // ==========================================================================

  async loadSnapshot(currentUser: UserProfile): Promise<AppSnapshot> {
    const sb = getSupabaseClient();
    if (!sb) {
      const db = readLocalDb();
      const isAdmin = currentUser.role === 'admin';

      // Em modo funcionário, oculta o gabarito das questões e filtra cursos do setor
      const visibleCourses = db.courses
        .filter((c) => {
          if (isAdmin) return true;
          if (!c.published) return false;
          if (c.isGeneral) return true;
          return currentUser.departmentId ? c.departmentIds.includes(currentUser.departmentId) : false;
        })
        .map((c) => ({
          ...c,
          modules: [...c.modules]
            .sort((a, b) => a.position - b.position)
            .map((m) => ({
              ...m,
              lessons: [...m.lessons]
                .sort((a, b) => a.position - b.position)
                .map((l) => ({
                  ...l,
                  questions: [...l.questions]
                    .sort((a, b) => a.position - b.position)
                    .map((q) => {
                      if (isAdmin) return q;
                      const ownSub = db.questionSubmissions.find(
                        (s) => s.userId === currentUser.id && s.questionId === q.id
                      );
                      const canSeeExplanation = Boolean(
                        ownSub?.isCorrect || ownSub?.reviewStatus === 'approved'
                      );
                      return {
                        ...q,
                        correctOption: undefined,
                        explanation: canSeeExplanation ? q.explanation : '',
                      };
                    }),
                })),
            })),
        }));

      return {
        mode: 'local',
        departments: [...db.departments].sort((a, b) => a.name.localeCompare(b.name)),
        profiles: isAdmin
          ? db.profiles.map(stripPassword)
          : db.profiles.filter((p) => p.id === currentUser.id).map(stripPassword),
        invites: isAdmin ? [...db.invites] : [],
        courses: visibleCourses,
        lessonProgress: isAdmin
          ? [...db.lessonProgress]
          : db.lessonProgress.filter((lp) => lp.userId === currentUser.id),
        questionSubmissions: isAdmin
          ? [...db.questionSubmissions]
          : db.questionSubmissions.filter((qs) => qs.userId === currentUser.id),
      };
    }

    // MODO SUPABASE CLOUD
    const isAdmin = currentUser.role === 'admin';

    const [
      deptRes,
      profRes,
      invRes,
      coursesRes,
      cdRes,
      modRes,
      lesRes,
      attRes,
      progRes,
      subRes,
    ] = await Promise.all([
      sb.from('departments').select('*').order('name'),
      sb.from('profiles').select('*').order('created_at'),
      isAdmin ? sb.from('invites').select('*').order('created_at', { ascending: false }) : Promise.resolve({ data: [] }),
      sb.from('courses').select('*').order('created_at', { ascending: false }),
      sb.from('course_departments').select('*'),
      sb.from('modules').select('*').order('position'),
      sb.from('lessons').select('*').order('position'),
      sb.from('lesson_attachments').select('*').order('created_at'),
      sb.from('lesson_progress').select('*'),
      sb.from('question_submissions').select('*'),
    ]);

    const departments: Department[] = (deptRes.data || []).map((d: any) => ({
      id: d.id,
      name: d.name,
      description: d.description || '',
      color: d.color || 'cyan',
      createdAt: d.created_at,
    }));

    const profiles: UserProfile[] = (profRes.data || []).map((p: any) => ({
      id: p.id,
      email: p.email,
      fullName: p.full_name,
      role: p.role as UserRole,
      departmentId: p.department_id,
      jobTitle: p.job_title || '',
      active: p.active,
      createdAt: p.created_at,
    }));

    const invites: Invite[] = (invRes.data || []).map((i: any) => ({
      id: i.id,
      code: i.code,
      email: i.email,
      fullName: i.full_name,
      role: i.role as UserRole,
      departmentId: i.department_id,
      jobTitle: i.job_title || '',
      maxUses: i.max_uses,
      usesCount: i.uses_count,
      active: i.active,
      createdAt: i.created_at,
    }));

    // Questões: Admin lê direto da tabela; Aluno usa a função segura sem gabarito
    const questionsByLesson = new Map<string, Question[]>();
    const rawLessons = lesRes.data || [];

    if (isAdmin) {
      const { data: qData } = await sb.from('questions').select('*').order('position');
      for (const q of qData || []) {
        const mapped: Question = {
          id: q.id,
          lessonId: q.lesson_id,
          type: q.type as QuestionType,
          prompt: q.prompt,
          options: Array.isArray(q.options) ? (q.options as QuestionOption[]) : [],
          correctOption: q.correct_option ?? undefined,
          explanation: q.explanation || '',
          allowFileUpload: Boolean(q.allow_file_upload),
          position: q.position ?? 0,
        };
        const arr = questionsByLesson.get(mapped.lessonId) || [];
        arr.push(mapped);
        questionsByLesson.set(mapped.lessonId, arr);
      }
    } else {
      await Promise.all(
        rawLessons.map(async (l: any) => {
          const { data: qRows } = await sb.rpc('get_lesson_questions_for_student', {
            p_lesson_id: l.id,
          });
          const arr: Question[] = (qRows || []).map((q: any) => ({
            id: q.id,
            lessonId: q.lesson_id,
            type: q.type as QuestionType,
            prompt: q.prompt,
            options: Array.isArray(q.options) ? (q.options as QuestionOption[]) : [],
            explanation: q.explanation || '',
            allowFileUpload: Boolean(q.allow_file_upload),
            position: q.position ?? 0,
          }));
          questionsByLesson.set(l.id, arr);
        })
      );
    }

    const attachmentsByLesson = new Map<string, LessonAttachment[]>();
    for (const a of attRes.data || []) {
      const item: LessonAttachment = {
        id: a.id,
        lessonId: a.lesson_id,
        title: a.title,
        fileUrl: a.file_url,
        fileSize: a.file_size || '',
      };
      const arr = attachmentsByLesson.get(item.lessonId) || [];
      arr.push(item);
      attachmentsByLesson.set(item.lessonId, arr);
    }

    const lessonsByModule = new Map<string, Lesson[]>();
    for (const l of rawLessons) {
      const item: Lesson = {
        id: l.id,
        moduleId: l.module_id,
        title: l.title,
        summary: l.summary || '',
        contentMarkdown: l.content_markdown || '',
        videoUrl: l.video_url || '',
        minPassingScore: l.min_passing_score ?? 70,
        position: l.position ?? 0,
        attachments: attachmentsByLesson.get(l.id) || [],
        questions: questionsByLesson.get(l.id) || [],
      };
      const arr = lessonsByModule.get(item.moduleId) || [];
      arr.push(item);
      lessonsByModule.set(item.moduleId, arr);
    }

    const modulesByCourse = new Map<string, CourseModule[]>();
    for (const m of modRes.data || []) {
      const item: CourseModule = {
        id: m.id,
        courseId: m.course_id,
        title: m.title,
        description: m.description || '',
        position: m.position ?? 0,
        lessons: lessonsByModule.get(m.id) || [],
      };
      const arr = modulesByCourse.get(item.courseId) || [];
      arr.push(item);
      modulesByCourse.set(item.courseId, arr);
    }

    const deptsByCourse = new Map<string, string[]>();
    for (const cd of cdRes.data || []) {
      const arr = deptsByCourse.get(cd.course_id) || [];
      arr.push(cd.department_id);
      deptsByCourse.set(cd.course_id, arr);
    }

    const courses: Course[] = (coursesRes.data || []).map((c: any) => ({
      id: c.id,
      title: c.title,
      description: c.description || '',
      category: c.category || 'Treinamento Interno',
      isGeneral: Boolean(c.is_general),
      departmentIds: deptsByCourse.get(c.id) || [],
      published: Boolean(c.published),
      estimatedMinutes: c.estimated_minutes ?? 30,
      createdAt: c.created_at,
      modules: modulesByCourse.get(c.id) || [],
    }));

    const lessonProgress: LessonProgressRecord[] = (progRes.data || []).map((lp: any) => ({
      id: lp.id,
      userId: lp.user_id,
      lessonId: lp.lesson_id,
      contentCompleted: Boolean(lp.content_completed),
      objectiveScore: lp.objective_score !== null ? Number(lp.objective_score) : null,
      objectivePassed: Boolean(lp.objective_passed),
      attemptsCount: lp.attempts_count ?? 0,
      status: lp.status,
      submittedAt: lp.submitted_at,
      completedAt: lp.completed_at,
      updatedAt: lp.updated_at,
    }));

    const questionSubmissions: QuestionSubmissionRecord[] = (subRes.data || []).map((qs: any) => ({
      id: qs.id,
      userId: qs.user_id,
      lessonId: qs.lesson_id,
      questionId: qs.question_id,
      selectedOption: qs.selected_option,
      essayText: qs.essay_text,
      fileUrl: qs.file_url,
      fileName: qs.file_name,
      isCorrect: qs.is_correct,
      reviewStatus: qs.review_status,
      adminFeedback: qs.admin_feedback || '',
      reviewedAt: qs.reviewed_at,
      submittedAt: qs.submitted_at,
    }));

    return {
      mode: 'supabase',
      departments,
      profiles,
      invites,
      courses,
      lessonProgress,
      questionSubmissions,
    };
  },

  // ==========================================================================
  // ADMIN: SETORES
  // ==========================================================================

  async saveDepartment(dept: {
    id?: string;
    name: string;
    description: string;
    color: string;
  }): Promise<void> {
    const sb = getSupabaseClient();
    if (sb) {
      if (dept.id) {
        const { error } = await sb
          .from('departments')
          .update({ name: dept.name.trim(), description: dept.description.trim(), color: dept.color })
          .eq('id', dept.id);
        if (error) throw new Error(error.message);
      } else {
        const { error } = await sb.from('departments').insert({
          name: dept.name.trim(),
          description: dept.description.trim(),
          color: dept.color,
        });
        if (error) throw new Error(error.message);
      }
      return;
    }

    const db = readLocalDb();
    if (dept.id) {
      const idx = db.departments.findIndex((d) => d.id === dept.id);
      if (idx >= 0) {
        db.departments[idx] = {
          ...db.departments[idx],
          name: dept.name.trim(),
          description: dept.description.trim(),
          color: dept.color,
        };
      }
    } else {
      db.departments.push({
        id: uid('dept'),
        name: dept.name.trim(),
        description: dept.description.trim(),
        color: dept.color,
        createdAt: new Date().toISOString(),
      });
    }
    writeLocalDb(db);
  },

  async deleteDepartment(id: string): Promise<void> {
    const sb = getSupabaseClient();
    if (sb) {
      const { error } = await sb.from('departments').delete().eq('id', id);
      if (error) throw new Error(error.message);
      return;
    }
    const db = readLocalDb();
    db.departments = db.departments.filter((d) => d.id !== id);
    db.profiles = db.profiles.map((p) => (p.departmentId === id ? { ...p, departmentId: null } : p));
    db.courses = db.courses.map((c) => ({
      ...c,
      departmentIds: c.departmentIds.filter((dId) => dId !== id),
    }));
    writeLocalDb(db);
  },

  // ==========================================================================
  // ADMIN: CONVITES E FUNCIONÁRIOS
  // ==========================================================================

  async createInvite(params: {
    code?: string;
    email?: string;
    fullName?: string;
    role: UserRole;
    departmentId: string | null;
    jobTitle: string;
    maxUses: number;
  }): Promise<Invite> {
    const code = (params.code?.trim() || generateInviteCode()).toUpperCase();
    const sb = getSupabaseClient();

    if (sb) {
      const { data, error } = await sb
        .from('invites')
        .insert({
          code,
          email: params.email?.trim() || null,
          full_name: params.fullName?.trim() || null,
          role: params.role,
          department_id: params.departmentId || null,
          job_title: params.jobTitle.trim(),
          max_uses: Math.max(1, params.maxUses),
          active: true,
        })
        .select('*')
        .single();

      if (error) throw new Error(error.message);
      return {
        id: data.id,
        code: data.code,
        email: data.email,
        fullName: data.full_name,
        role: data.role as UserRole,
        departmentId: data.department_id,
        jobTitle: data.job_title || '',
        maxUses: data.max_uses,
        usesCount: data.uses_count,
        active: data.active,
        createdAt: data.created_at,
      };
    }

    const db = readLocalDb();
    const inv: Invite = {
      id: uid('inv'),
      code,
      email: params.email?.trim() || null,
      fullName: params.fullName?.trim() || null,
      role: params.role,
      departmentId: params.departmentId || null,
      jobTitle: params.jobTitle.trim(),
      maxUses: Math.max(1, params.maxUses),
      usesCount: 0,
      active: true,
      createdAt: new Date().toISOString(),
    };
    db.invites.unshift(inv);
    writeLocalDb(db);
    return inv;
  },

  async createLocalEmployeeDirect(params: {
    email: string;
    password: string;
    fullName: string;
    role: UserRole;
    departmentId: string | null;
    jobTitle: string;
  }): Promise<void> {
    const sb = getSupabaseClient();
    if (sb) {
      throw new Error('No modo Supabase, gere o convite nominal para o funcionário criar sua senha com segurança.');
    }
    const db = readLocalDb();
    const cleanEmail = params.email.trim().toLowerCase();
    if (db.profiles.some((p) => p.email.toLowerCase() === cleanEmail)) {
      throw new Error('Já existe um usuário com este e-mail.');
    }
    db.profiles.push({
      id: uid('user'),
      email: cleanEmail,
      fullName: params.fullName.trim(),
      role: params.role,
      departmentId: params.departmentId || null,
      jobTitle: params.jobTitle.trim(),
      active: true,
      createdAt: new Date().toISOString(),
      passwordHash: params.password,
    });
    writeLocalDb(db);
  },

  async toggleInvite(id: string, active: boolean): Promise<void> {
    const sb = getSupabaseClient();
    if (sb) {
      const { error } = await sb.from('invites').update({ active }).eq('id', id);
      if (error) throw new Error(error.message);
      return;
    }
    const db = readLocalDb();
    const inv = db.invites.find((i) => i.id === id);
    if (inv) inv.active = active;
    writeLocalDb(db);
  },

  async updateProfile(
    userId: string,
    patch: {
      fullName?: string;
      role?: UserRole;
      departmentId?: string | null;
      jobTitle?: string;
      active?: boolean;
    }
  ): Promise<void> {
    const sb = getSupabaseClient();
    if (sb) {
      const payload: Record<string, any> = {};
      if (patch.fullName !== undefined) payload.full_name = patch.fullName.trim();
      if (patch.role !== undefined) payload.role = patch.role;
      if (patch.departmentId !== undefined) payload.department_id = patch.departmentId;
      if (patch.jobTitle !== undefined) payload.job_title = patch.jobTitle.trim();
      if (patch.active !== undefined) payload.active = patch.active;

      const { error } = await sb.from('profiles').update(payload).eq('id', userId);
      if (error) throw new Error(error.message);
      return;
    }

    const db = readLocalDb();
    const prof = db.profiles.find((p) => p.id === userId);
    if (prof) {
      if (patch.fullName !== undefined) prof.fullName = patch.fullName.trim();
      if (patch.role !== undefined) prof.role = patch.role;
      if (patch.departmentId !== undefined) prof.departmentId = patch.departmentId;
      if (patch.jobTitle !== undefined) prof.jobTitle = patch.jobTitle.trim();
      if (patch.active !== undefined) prof.active = patch.active;
      writeLocalDb(db);
    }
  },

  // ==========================================================================
  // ADMIN: CURSOS, MÓDULOS, AULAS, ANEXOS E QUESTÕES
  // ==========================================================================

  async saveCourse(course: {
    id?: string;
    title: string;
    description: string;
    category: string;
    isGeneral: boolean;
    departmentIds: string[];
    published: boolean;
    estimatedMinutes: number;
  }): Promise<string> {
    const sb = getSupabaseClient();
    if (sb) {
      let courseId = course.id;
      if (courseId) {
        const { error } = await sb
          .from('courses')
          .update({
            title: course.title.trim(),
            description: course.description.trim(),
            category: course.category.trim() || 'Treinamento Interno',
            is_general: course.isGeneral,
            published: course.published,
            estimated_minutes: course.estimatedMinutes,
          })
          .eq('id', courseId);
        if (error) throw new Error(error.message);
      } else {
        const { data, error } = await sb
          .from('courses')
          .insert({
            title: course.title.trim(),
            description: course.description.trim(),
            category: course.category.trim() || 'Treinamento Interno',
            is_general: course.isGeneral,
            published: course.published,
            estimated_minutes: course.estimatedMinutes,
          })
          .select('id')
          .single();
        if (error) throw new Error(error.message);
        courseId = data.id;
      }

      await sb.from('course_departments').delete().eq('course_id', courseId!);
      if (!course.isGeneral && course.departmentIds.length > 0) {
        const rows = course.departmentIds.map((deptId) => ({
          course_id: courseId!,
          department_id: deptId,
        }));
        const { error: cdErr } = await sb.from('course_departments').insert(rows);
        if (cdErr) throw new Error(cdErr.message);
      }

      return courseId!;
    }

    const db = readLocalDb();
    if (course.id) {
      const existing = db.courses.find((c) => c.id === course.id);
      if (existing) {
        existing.title = course.title.trim();
        existing.description = course.description.trim();
        existing.category = course.category.trim() || 'Treinamento Interno';
        existing.isGeneral = course.isGeneral;
        existing.departmentIds = course.isGeneral ? [] : course.departmentIds;
        existing.published = course.published;
        existing.estimatedMinutes = course.estimatedMinutes;
      }
      writeLocalDb(db);
      return course.id;
    }

    const newId = uid('course');
    db.courses.unshift({
      id: newId,
      title: course.title.trim(),
      description: course.description.trim(),
      category: course.category.trim() || 'Treinamento Interno',
      isGeneral: course.isGeneral,
      departmentIds: course.isGeneral ? [] : course.departmentIds,
      published: course.published,
      estimatedMinutes: course.estimatedMinutes,
      createdAt: new Date().toISOString(),
      modules: [],
    });
    writeLocalDb(db);
    return newId;
  },

  async deleteCourse(courseId: string): Promise<void> {
    const sb = getSupabaseClient();
    if (sb) {
      const { error } = await sb.from('courses').delete().eq('id', courseId);
      if (error) throw new Error(error.message);
      return;
    }
    const db = readLocalDb();
    const target = db.courses.find((c) => c.id === courseId);
    const lessonIds = new Set(target?.modules.flatMap((m) => m.lessons.map((l) => l.id)) || []);
    db.courses = db.courses.filter((c) => c.id !== courseId);
    db.lessonProgress = db.lessonProgress.filter((lp) => !lessonIds.has(lp.lessonId));
    db.questionSubmissions = db.questionSubmissions.filter((qs) => !lessonIds.has(qs.lessonId));
    writeLocalDb(db);
  },

  async saveModule(mod: {
    id?: string;
    courseId: string;
    title: string;
    description: string;
    position: number;
  }): Promise<string> {
    const sb = getSupabaseClient();
    if (sb) {
      if (mod.id) {
        const { error } = await sb
          .from('modules')
          .update({
            title: mod.title.trim(),
            description: mod.description.trim(),
            position: mod.position,
          })
          .eq('id', mod.id);
        if (error) throw new Error(error.message);
        return mod.id;
      }
      const { data, error } = await sb
        .from('modules')
        .insert({
          course_id: mod.courseId,
          title: mod.title.trim(),
          description: mod.description.trim(),
          position: mod.position,
        })
        .select('id')
        .single();
      if (error) throw new Error(error.message);
      return data.id;
    }

    const db = readLocalDb();
    const course = db.courses.find((c) => c.id === mod.courseId);
    if (!course) throw new Error('Curso não encontrado.');

    if (mod.id) {
      const existing = course.modules.find((m) => m.id === mod.id);
      if (existing) {
        existing.title = mod.title.trim();
        existing.description = mod.description.trim();
        existing.position = mod.position;
      }
      writeLocalDb(db);
      return mod.id;
    }

    const newId = uid('mod');
    course.modules.push({
      id: newId,
      courseId: mod.courseId,
      title: mod.title.trim(),
      description: mod.description.trim(),
      position: mod.position,
      lessons: [],
    });
    writeLocalDb(db);
    return newId;
  },

  async deleteModule(moduleId: string): Promise<void> {
    const sb = getSupabaseClient();
    if (sb) {
      const { error } = await sb.from('modules').delete().eq('id', moduleId);
      if (error) throw new Error(error.message);
      return;
    }
    const db = readLocalDb();
    for (const c of db.courses) {
      const target = c.modules.find((m) => m.id === moduleId);
      if (target) {
        const lessonIds = new Set(target.lessons.map((l) => l.id));
        c.modules = c.modules.filter((m) => m.id !== moduleId);
        db.lessonProgress = db.lessonProgress.filter((lp) => !lessonIds.has(lp.lessonId));
        db.questionSubmissions = db.questionSubmissions.filter((qs) => !lessonIds.has(qs.lessonId));
      }
    }
    writeLocalDb(db);
  },

  async saveLesson(lesson: {
    id?: string;
    moduleId: string;
    title: string;
    summary: string;
    contentMarkdown: string;
    videoUrl: string;
    minPassingScore: number;
    position: number;
  }): Promise<string> {
    const sb = getSupabaseClient();
    if (sb) {
      if (lesson.id) {
        const { error } = await sb
          .from('lessons')
          .update({
            title: lesson.title.trim(),
            summary: lesson.summary.trim(),
            content_markdown: lesson.contentMarkdown,
            video_url: lesson.videoUrl.trim(),
            min_passing_score: lesson.minPassingScore,
            position: lesson.position,
          })
          .eq('id', lesson.id);
        if (error) throw new Error(error.message);
        return lesson.id;
      }
      const { data, error } = await sb
        .from('lessons')
        .insert({
          module_id: lesson.moduleId,
          title: lesson.title.trim(),
          summary: lesson.summary.trim(),
          content_markdown: lesson.contentMarkdown,
          video_url: lesson.videoUrl.trim(),
          min_passing_score: lesson.minPassingScore,
          position: lesson.position,
        })
        .select('id')
        .single();
      if (error) throw new Error(error.message);
      return data.id;
    }

    const db = readLocalDb();
    for (const c of db.courses) {
      const mod = c.modules.find((m) => m.id === lesson.moduleId);
      if (mod) {
        if (lesson.id) {
          const existing = mod.lessons.find((l) => l.id === lesson.id);
          if (existing) {
            existing.title = lesson.title.trim();
            existing.summary = lesson.summary.trim();
            existing.contentMarkdown = lesson.contentMarkdown;
            existing.videoUrl = lesson.videoUrl.trim();
            existing.minPassingScore = lesson.minPassingScore;
            existing.position = lesson.position;
          }
          writeLocalDb(db);
          return lesson.id;
        }
        const newId = uid('les');
        mod.lessons.push({
          id: newId,
          moduleId: lesson.moduleId,
          title: lesson.title.trim(),
          summary: lesson.summary.trim(),
          contentMarkdown: lesson.contentMarkdown,
          videoUrl: lesson.videoUrl.trim(),
          minPassingScore: lesson.minPassingScore,
          position: lesson.position,
          attachments: [],
          questions: [],
        });
        writeLocalDb(db);
        return newId;
      }
    }
    throw new Error('Módulo não encontrado.');
  },

  async deleteLesson(lessonId: string): Promise<void> {
    const sb = getSupabaseClient();
    if (sb) {
      const { error } = await sb.from('lessons').delete().eq('id', lessonId);
      if (error) throw new Error(error.message);
      return;
    }
    const db = readLocalDb();
    for (const c of db.courses) {
      for (const m of c.modules) {
        m.lessons = m.lessons.filter((l) => l.id !== lessonId);
      }
    }
    db.lessonProgress = db.lessonProgress.filter((lp) => lp.lessonId !== lessonId);
    db.questionSubmissions = db.questionSubmissions.filter((qs) => qs.lessonId !== lessonId);
    writeLocalDb(db);
  },

  async addLessonAttachment(params: {
    lessonId: string;
    title: string;
    file?: File;
    externalUrl?: string;
  }): Promise<void> {
    let fileUrl = (params.externalUrl || '').trim();
    let fileSize = '';

    const sb = getSupabaseClient();
    if (params.file) {
      fileSize = formatFileSize(params.file.size);
      if (sb) {
        const safeName = params.file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const path = `${params.lessonId}/${Date.now()}_${safeName}`;
        const { error: upErr } = await sb.storage
          .from('course-materials')
          .upload(path, params.file, { upsert: true });
        if (upErr) throw new Error(`Erro no upload do anexo: ${upErr.message}`);
        const { data } = sb.storage.from('course-materials').getPublicUrl(path);
        fileUrl = data.publicUrl;
      } else {
        if (params.file.size > 2.5 * 1024 * 1024) {
          throw new Error(
            'No modo local (sem Supabase conectado), use arquivos de até 2,5 MB ou cole um link externo (Drive/PDF).'
          );
        }
        fileUrl = await fileToDataUrl(params.file);
      }
    }

    if (!fileUrl) {
      throw new Error('Selecione um arquivo PDF/anexo ou informe um link válido.');
    }

    if (sb) {
      const { error } = await sb.from('lesson_attachments').insert({
        lesson_id: params.lessonId,
        title: params.title.trim() || params.file?.name || 'Documento Anexo',
        file_url: fileUrl,
        file_size: fileSize,
      });
      if (error) throw new Error(error.message);
      return;
    }

    const db = readLocalDb();
    for (const c of db.courses) {
      for (const m of c.modules) {
        const lesson = m.lessons.find((l) => l.id === params.lessonId);
        if (lesson) {
          lesson.attachments.push({
            id: uid('att'),
            lessonId: params.lessonId,
            title: params.title.trim() || params.file?.name || 'Documento Anexo',
            fileUrl,
            fileSize,
          });
          writeLocalDb(db);
          return;
        }
      }
    }
  },

  async deleteLessonAttachment(attachmentId: string): Promise<void> {
    const sb = getSupabaseClient();
    if (sb) {
      const { error } = await sb.from('lesson_attachments').delete().eq('id', attachmentId);
      if (error) throw new Error(error.message);
      return;
    }
    const db = readLocalDb();
    for (const c of db.courses) {
      for (const m of c.modules) {
        for (const l of m.lessons) {
          l.attachments = l.attachments.filter((a) => a.id !== attachmentId);
        }
      }
    }
    writeLocalDb(db);
  },

  async saveQuestion(question: {
    id?: string;
    lessonId: string;
    type: QuestionType;
    prompt: string;
    options: QuestionOption[];
    correctOption?: string;
    explanation: string;
    allowFileUpload: boolean;
    position: number;
  }): Promise<string> {
    const normalizedOptions =
      question.type === 'true_false'
        ? [
            { id: 'true', text: 'Verdadeiro' },
            { id: 'false', text: 'Falso' },
          ]
        : question.type === 'multiple_choice'
          ? question.options
          : [];

    const sb = getSupabaseClient();
    if (sb) {
      const payload = {
        lesson_id: question.lessonId,
        type: question.type,
        prompt: question.prompt.trim(),
        options: normalizedOptions,
        correct_option: question.type === 'essay' ? null : question.correctOption || null,
        explanation: question.explanation.trim(),
        allow_file_upload: question.type === 'essay' ? question.allowFileUpload : false,
        position: question.position,
      };

      if (question.id) {
        const { error } = await sb.from('questions').update(payload).eq('id', question.id);
        if (error) throw new Error(error.message);
        return question.id;
      }

      const { data, error } = await sb.from('questions').insert(payload).select('id').single();
      if (error) throw new Error(error.message);
      return data.id;
    }

    const db = readLocalDb();
    for (const c of db.courses) {
      for (const m of c.modules) {
        const lesson = m.lessons.find((l) => l.id === question.lessonId);
        if (lesson) {
          if (question.id) {
            const existing = lesson.questions.find((q) => q.id === question.id);
            if (existing) {
              existing.type = question.type;
              existing.prompt = question.prompt.trim();
              existing.options = normalizedOptions;
              existing.correctOption = question.type === 'essay' ? undefined : question.correctOption;
              existing.explanation = question.explanation.trim();
              existing.allowFileUpload = question.type === 'essay' ? question.allowFileUpload : false;
              existing.position = question.position;
            }
            writeLocalDb(db);
            return question.id;
          }

          const newId = uid('q');
          lesson.questions.push({
            id: newId,
            lessonId: question.lessonId,
            type: question.type,
            prompt: question.prompt.trim(),
            options: normalizedOptions,
            correctOption: question.type === 'essay' ? undefined : question.correctOption,
            explanation: question.explanation.trim(),
            allowFileUpload: question.type === 'essay' ? question.allowFileUpload : false,
            position: question.position,
          });
          writeLocalDb(db);
          return newId;
        }
      }
    }
    throw new Error('Aula não encontrada.');
  },

  async deleteQuestion(questionId: string): Promise<void> {
    const sb = getSupabaseClient();
    if (sb) {
      const { error } = await sb.from('questions').delete().eq('id', questionId);
      if (error) throw new Error(error.message);
      return;
    }
    const db = readLocalDb();
    for (const c of db.courses) {
      for (const m of c.modules) {
        for (const l of m.lessons) {
          l.questions = l.questions.filter((q) => q.id !== questionId);
        }
      }
    }
    db.questionSubmissions = db.questionSubmissions.filter((qs) => qs.questionId !== questionId);
    writeLocalDb(db);
  },

  // ==========================================================================
  // FUNCIONÁRIO: CONCLUSÃO DE AULA, UPLOAD E ENVIO EM LOTE
  // ==========================================================================

  async markContentOnlyLessonComplete(userId: string, lessonId: string): Promise<void> {
    const now = new Date().toISOString();
    const sb = getSupabaseClient();
    if (sb) {
      const { error } = await sb.from('lesson_progress').upsert(
        {
          user_id: userId,
          lesson_id: lessonId,
          content_completed: true,
          objective_passed: true,
          attempts_count: 1,
          status: 'completed',
          submitted_at: now,
          completed_at: now,
          updated_at: now,
        },
        { onConflict: 'user_id,lesson_id' }
      );
      if (error) throw new Error(error.message);
      return;
    }

    const db = readLocalDb();
    const existing = db.lessonProgress.find(
      (lp) => lp.userId === userId && lp.lessonId === lessonId
    );
    if (existing) {
      existing.contentCompleted = true;
      existing.objectivePassed = true;
      existing.status = 'completed';
      existing.completedAt = now;
      existing.updatedAt = now;
    } else {
      db.lessonProgress.push({
        id: uid('lp'),
        userId,
        lessonId,
        contentCompleted: true,
        objectiveScore: null,
        objectivePassed: true,
        attemptsCount: 1,
        status: 'completed',
        submittedAt: now,
        completedAt: now,
        updatedAt: now,
      });
    }
    writeLocalDb(db);
  },

  async uploadActivityFile(
    userId: string,
    lessonId: string,
    questionId: string,
    file: File
  ): Promise<{ fileUrl: string; fileName: string }> {
    const sb = getSupabaseClient();
    if (sb) {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const path = `${userId}/${lessonId}/${questionId}_${Date.now()}_${safeName}`;
      const { error } = await sb.storage
        .from('activity-submissions')
        .upload(path, file, { upsert: true });
      if (error) throw new Error(`Erro ao enviar arquivo: ${error.message}`);
      const { data } = sb.storage.from('activity-submissions').getPublicUrl(path);
      return { fileUrl: data.publicUrl, fileName: file.name };
    }

    if (file.size > 2 * 1024 * 1024) {
      throw new Error('No modo local de demonstração, envie arquivos de até 2 MB.');
    }
    const dataUrl = await fileToDataUrl(file);
    return { fileUrl: dataUrl, fileName: file.name };
  },

  async submitLessonBatch(
    userId: string,
    lessonId: string,
    answers: LessonDraftAnswers
  ): Promise<BatchSubmissionOutcome> {
    const sb = getSupabaseClient();
    if (sb) {
      const { data, error } = await sb.rpc('submit_lesson_batch', {
        p_lesson_id: lessonId,
        p_answers: answers,
      });
      if (error) throw new Error(error.message);
      return data as BatchSubmissionOutcome;
    }

    const db = readLocalDb();
    let targetLesson: Lesson | undefined;
    for (const c of db.courses) {
      for (const m of c.modules) {
        const found = m.lessons.find((l) => l.id === lessonId);
        if (found) {
          targetLesson = found;
          break;
        }
      }
    }

    if (!targetLesson) throw new Error('Conteúdo/aula não encontrado.');

    const now = new Date().toISOString();
    let objectiveTotal = 0;
    let objectiveCorrect = 0;
    let essayTotal = 0;
    let essayPending = 0;
    const results: BatchSubmissionResultItem[] = [];

    const orderedQuestions = [...targetLesson.questions].sort((a, b) => a.position - b.position);

    for (const q of orderedQuestions) {
      const ans = answers[q.id] || {};
      const existingIdx = db.questionSubmissions.findIndex(
        (s) => s.userId === userId && s.questionId === q.id
      );

      if (q.type === 'multiple_choice' || q.type === 'true_false') {
        objectiveTotal += 1;
        const selected = ans.selectedOption || '';
        const isCorrect = Boolean(selected && selected === q.correctOption);
        if (isCorrect) objectiveCorrect += 1;

        const record: QuestionSubmissionRecord = {
          id: existingIdx >= 0 ? db.questionSubmissions[existingIdx].id : uid('qs'),
          userId,
          lessonId,
          questionId: q.id,
          selectedOption: selected,
          isCorrect,
          reviewStatus: 'auto_graded',
          adminFeedback: '',
          submittedAt: now,
        };

        if (existingIdx >= 0) db.questionSubmissions[existingIdx] = record;
        else db.questionSubmissions.push(record);

        results.push({
          questionId: q.id,
          type: q.type,
          isCorrect,
          reviewStatus: 'auto_graded',
          // Não vaza explicação/gabarito nas erradas durante tentativa
          explanation: isCorrect ? q.explanation : '',
        });
      } else {
        essayTotal += 1;
        const essayText = (ans.essayText || '').trim();
        const fileUrl = ans.fileUrl || null;
        const fileName = ans.fileName || null;

        const prev = existingIdx >= 0 ? db.questionSubmissions[existingIdx] : null;
        if (
          prev &&
          prev.reviewStatus === 'approved' &&
          (prev.essayText || '') === essayText &&
          (prev.fileUrl || null) === fileUrl
        ) {
          results.push({
            questionId: q.id,
            type: q.type,
            reviewStatus: 'approved',
            adminFeedback: prev.adminFeedback,
          });
        } else {
          essayPending += 1;
          const record: QuestionSubmissionRecord = {
            id: prev ? prev.id : uid('qs'),
            userId,
            lessonId,
            questionId: q.id,
            essayText,
            fileUrl: fileUrl ?? prev?.fileUrl ?? null,
            fileName: fileName ?? prev?.fileName ?? null,
            isCorrect: null,
            reviewStatus: 'pending_review',
            adminFeedback: prev?.adminFeedback || '',
            submittedAt: now,
          };

          if (existingIdx >= 0) db.questionSubmissions[existingIdx] = record;
          else db.questionSubmissions.push(record);

          results.push({
            questionId: q.id,
            type: q.type,
            reviewStatus: 'pending_review',
          });
        }
      }
    }

    const objectiveScore =
      objectiveTotal > 0 ? Math.round((objectiveCorrect / objectiveTotal) * 1000) / 10 : null;
    const objectivePassed =
      objectiveTotal > 0 ? (objectiveScore ?? 0) >= targetLesson.minPassingScore : true;

    let lessonStatus: Exclude<LessonProgressRecord['status'], 'not_started'> = 'completed';
    if (!objectivePassed) {
      lessonStatus = 'in_progress';
    } else if (essayPending > 0) {
      lessonStatus = 'pending_review';
    }

    const progIdx = db.lessonProgress.findIndex(
      (lp) => lp.userId === userId && lp.lessonId === lessonId
    );
    if (progIdx >= 0) {
      const prev = db.lessonProgress[progIdx];
      db.lessonProgress[progIdx] = {
        ...prev,
        contentCompleted: true,
        objectiveScore,
        objectivePassed,
        attemptsCount: prev.attemptsCount + 1,
        status: lessonStatus,
        submittedAt: now,
        completedAt: lessonStatus === 'completed' ? prev.completedAt || now : null,
        updatedAt: now,
      };
    } else {
      db.lessonProgress.push({
        id: uid('lp'),
        userId,
        lessonId,
        contentCompleted: true,
        objectiveScore,
        objectivePassed,
        attemptsCount: 1,
        status: lessonStatus,
        submittedAt: now,
        completedAt: lessonStatus === 'completed' ? now : null,
        updatedAt: now,
      });
    }

    writeLocalDb(db);

    return {
      objectiveTotal,
      objectiveCorrect,
      objectiveScore,
      minPassingScore: targetLesson.minPassingScore,
      objectivePassed,
      essayTotal,
      essayPending,
      lessonStatus,
      results,
    };
  },

  // ==========================================================================
  // ADMIN: AVALIAÇÃO DE ATIVIDADES DISSERTATIVAS / PRÁTICAS
  // ==========================================================================

  async reviewEssaySubmission(
    submissionId: string,
    decision: 'approved' | 'revision_requested',
    feedback: string
  ): Promise<void> {
    const sb = getSupabaseClient();
    if (sb) {
      const { error } = await sb.rpc('review_essay_submission', {
        p_submission_id: submissionId,
        p_decision: decision,
        p_feedback: feedback.trim(),
      });
      if (error) throw new Error(error.message);
      return;
    }

    const db = readLocalDb();
    const sub = db.questionSubmissions.find((s) => s.id === submissionId);
    if (!sub) throw new Error('Submissão não encontrada.');

    const now = new Date().toISOString();
    sub.reviewStatus = decision;
    sub.isCorrect = decision === 'approved';
    sub.adminFeedback = feedback.trim();
    sub.reviewedAt = now;

    const lessonSubs = db.questionSubmissions.filter(
      (s) => s.userId === sub.userId && s.lessonId === sub.lessonId
    );
    const hasRevision = lessonSubs.some((s) => s.reviewStatus === 'revision_requested');
    const hasPending = lessonSubs.some((s) => s.reviewStatus === 'pending_review');

    const prog = db.lessonProgress.find(
      (lp) => lp.userId === sub.userId && lp.lessonId === sub.lessonId
    );
    if (prog) {
      if (hasRevision) {
        prog.status = 'revision_requested';
        prog.completedAt = null;
      } else if (!prog.objectivePassed) {
        prog.status = 'in_progress';
        prog.completedAt = null;
      } else if (hasPending) {
        prog.status = 'pending_review';
        prog.completedAt = null;
      } else {
        prog.status = 'completed';
        prog.completedAt = prog.completedAt || now;
      }
      prog.updatedAt = now;
    }

    writeLocalDb(db);
  },
};
