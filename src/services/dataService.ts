import { decryptPayload, encryptPayload, hashUserPassword } from '../lib/crypto';
import { createInitialSeedState, EncryptedVaultDatabase } from '../lib/seed';
import { githubVault } from './githubVault';
import { formatFileSize } from '../utils/media';
import {
  AppSnapshot,
  BatchSubmissionOutcome,
  BatchSubmissionResultItem,
  Department,
  EmployeeSyncPacket,
  Invite,
  Lesson,
  LessonDraftAnswers,
  LessonProgressRecord,
  QuestionOption,
  QuestionSubmissionRecord,
  QuestionType,
  RegistrationCheckResult,
  UserProfile,
  UserRole,
} from '../types/domain';

const ENCRYPTED_VAULT_STORAGE_KEY = 'entrelinks_encrypted_vault_v2';
const SESSION_USER_KEY = 'entrelinks_session_uid_v2';
const LAST_SYNC_KEY = 'entrelinks_last_gh_sync_v2';

let memoryVaultCache: EncryptedVaultDatabase | null = null;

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

function stripPassword(p: UserProfile & { passwordHash?: string }): UserProfile {
  const { passwordHash: _pw, ...clean } = p;
  return clean;
}

async function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Falha ao ler arquivo.'));
    reader.readAsDataURL(file);
  });
}

async function readVault(): Promise<EncryptedVaultDatabase> {
  if (memoryVaultCache) return memoryVaultCache;

  try {
    const rawEncrypted = localStorage.getItem(ENCRYPTED_VAULT_STORAGE_KEY);
    if (rawEncrypted && rawEncrypted.startsWith('ELK1.')) {
      const decoded = await decryptPayload<EncryptedVaultDatabase>(rawEncrypted);
      memoryVaultCache = decoded;
      return decoded;
    }
  } catch {
    // continua para buscar do GitHub ou seed inicial
  }

  // Tenta carregar o cofre publicado no repositório GitHub (./data/entrelinks.vault)
  const remote = await githubVault.fetchPublishedVault();
  if (remote) {
    await writeVault(remote);
    localStorage.setItem(LAST_SYNC_KEY, new Date().toISOString());
    return remote;
  }

  const seeded = await createInitialSeedState();
  await writeVault(seeded);
  return seeded;
}

async function writeVault(db: EncryptedVaultDatabase): Promise<void> {
  db.updatedAt = new Date().toISOString();
  memoryVaultCache = db;
  const encrypted = await encryptPayload(db);
  localStorage.setItem(ENCRYPTED_VAULT_STORAGE_KEY, encrypted);
}

function mergeEmployeeProgressIntoDb(
  db: EncryptedVaultDatabase,
  packet: EmployeeSyncPacket
): void {
  // Se o funcionário criou conta via convite em outra máquina, garante que o perfil exista
  if (!db.profiles.some((p) => p.id === packet.profile.id || p.email.toLowerCase() === packet.profile.email.toLowerCase())) {
    db.profiles.push({
      ...packet.profile,
      passwordHash: '',
    });
  }

  for (const incomingLp of packet.lessonProgress) {
    const idx = db.lessonProgress.findIndex(
      (lp) => lp.userId === incomingLp.userId && lp.lessonId === incomingLp.lessonId
    );
    if (idx < 0) {
      db.lessonProgress.push(incomingLp);
    } else {
      const cur = db.lessonProgress[idx];
      if (new Date(incomingLp.updatedAt).getTime() >= new Date(cur.updatedAt).getTime()) {
        db.lessonProgress[idx] = incomingLp;
      }
    }
  }

  for (const incomingSub of packet.questionSubmissions) {
    const idx = db.questionSubmissions.findIndex(
      (s) => s.userId === incomingSub.userId && s.questionId === incomingSub.questionId
    );
    if (idx < 0) {
      db.questionSubmissions.push(incomingSub);
    } else {
      const cur = db.questionSubmissions[idx];
      const incomingTime = new Date(incomingSub.submittedAt).getTime();
      const curReviewTime = cur.reviewedAt ? new Date(cur.reviewedAt).getTime() : 0;
      // Preserva avaliação mais recente do Admin se o funcionário não reenviou depois
      if (curReviewTime > incomingTime) {
        continue;
      }
      db.questionSubmissions[idx] = incomingSub;
    }
  }
}

export const dataService = {
  getDemoAccounts(): { label: string; email: string; role: string }[] {
    return [
      { label: 'Admin Geral', email: 'admin@entrelinks.com.br', role: 'Painel Admin + Gestão GitHub' },
      { label: 'Lucas (Comercial)', email: 'lucas@entrelinks.com.br', role: 'Funcionário • Setor Comercial' },
      { label: 'Mariana (Suporte)', email: 'mariana@entrelinks.com.br', role: 'Funcionária • Suporte Técnico' },
    ];
  },

  /**
   * Sincroniza o catálogo publicado no repositório GitHub (entrelinks.vault)
   * e, caso seja Admin, puxa também submissões individuais de public/data/submissions/*.elk.
   */
  async syncFromGitHub(isAdmin = false): Promise<{ updated: boolean; revision: number }> {
    const localDb = await readVault();
    const remoteDb = await githubVault.fetchPublishedVault();
    let updated = false;

    if (remoteDb && (remoteDb.vaultRevision || 0) > (localDb.vaultRevision || 0)) {
      // Atualiza catálogo, setores, convites e avaliações do Admin mantendo progresso local mais recente
      const merged: EncryptedVaultDatabase = {
        ...remoteDb,
        profiles: [...remoteDb.profiles],
        lessonProgress: [...remoteDb.lessonProgress],
        questionSubmissions: [...remoteDb.questionSubmissions],
      };

      // Preserva perfis ou progressos locais ainda não publicados
      for (const localProf of localDb.profiles) {
        if (!merged.profiles.some((p) => p.id === localProf.id || p.email === localProf.email)) {
          merged.profiles.push(localProf);
        }
      }

      for (const lp of localDb.lessonProgress) {
        const rIdx = merged.lessonProgress.findIndex(
          (x) => x.userId === lp.userId && x.lessonId === lp.lessonId
        );
        if (rIdx < 0) {
          merged.lessonProgress.push(lp);
        } else if (new Date(lp.updatedAt).getTime() > new Date(merged.lessonProgress[rIdx].updatedAt).getTime()) {
          merged.lessonProgress[rIdx] = lp;
        }
      }

      for (const qs of localDb.questionSubmissions) {
        const rIdx = merged.questionSubmissions.findIndex(
          (x) => x.userId === qs.userId && x.questionId === qs.questionId
        );
        if (rIdx < 0) {
          merged.questionSubmissions.push(qs);
        } else {
          const remoteItem = merged.questionSubmissions[rIdx];
          const remoteReviewedAt = remoteItem.reviewedAt ? new Date(remoteItem.reviewedAt).getTime() : 0;
          const localSubmittedAt = new Date(qs.submittedAt).getTime();
          if (localSubmittedAt > remoteReviewedAt && localSubmittedAt > new Date(remoteItem.submittedAt).getTime()) {
            merged.questionSubmissions[rIdx] = qs;
          }
        }
      }

      await writeVault(merged);
      updated = true;
    }

    const currentDb = await readVault();
    if (isAdmin) {
      const packets = await githubVault.pullAllEmployeeSubmissionsFromGitHub();
      if (packets.length > 0) {
        for (const pkt of packets) {
          mergeEmployeeProgressIntoDb(currentDb, pkt);
        }
        await writeVault(currentDb);
        updated = true;
      }
    }

    localStorage.setItem(LAST_SYNC_KEY, new Date().toISOString());
    return { updated, revision: currentDb.vaultRevision };
  },

  async publishVaultToGitHub(commitMsg?: string): Promise<{ commitUrl: string; vaultRevision: number }> {
    const db = await readVault();
    // Antes de publicar, puxa eventuais entregas de funcionários já gravadas no repositório
    const packets = await githubVault.pullAllEmployeeSubmissionsFromGitHub();
    for (const pkt of packets) {
      mergeEmployeeProgressIntoDb(db, pkt);
    }

    const res = await githubVault.pushVaultToGitHub(db, commitMsg);
    db.vaultRevision = res.vaultRevision;
    await writeVault(db);
    localStorage.setItem(LAST_SYNC_KEY, new Date().toISOString());
    return res;
  },

  async exportEncryptedVaultEnvelope(): Promise<string> {
    const db = await readVault();
    return encryptPayload(db);
  },

  async exportEmployeeProgressEnvelope(userId: string): Promise<{
    filename: string;
    envelope: string;
  }> {
    const db = await readVault();
    const prof = db.profiles.find((p) => p.id === userId);
    if (!prof) throw new Error('Perfil não encontrado.');

    const packet: EmployeeSyncPacket = {
      kind: 'entrelinks_employee_progress_v1',
      exportedAt: new Date().toISOString(),
      profile: stripPassword(prof),
      lessonProgress: db.lessonProgress.filter((lp) => lp.userId === userId),
      questionSubmissions: db.questionSubmissions.filter((qs) => qs.userId === userId),
    };

    const envelope = await encryptPayload(packet);
    const slug = prof.fullName
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-');

    return {
      filename: `progresso-${slug || 'funcionario'}.elk`,
      envelope,
    };
  },

  async importEncryptedEnvelope(envelopeText: string): Promise<string> {
    const decoded = await decryptPayload<any>(envelopeText);
    const db = await readVault();

    if (decoded?.kind === 'entrelinks_employee_progress_v1') {
      const pkt = decoded as EmployeeSyncPacket;
      mergeEmployeeProgressIntoDb(db, pkt);
      await writeVault(db);
      return `Progresso de ${pkt.profile.fullName} importado e validado com criptografia AES-256-GCM.`;
    }

    if (Array.isArray(decoded?.courses) && Array.isArray(decoded?.departments)) {
      const incomingVault = decoded as EncryptedVaultDatabase;
      await writeVault(incomingVault);
      return `Cofre completo Entrelinks (revisão #${incomingVault.vaultRevision || 1}) carregado com sucesso.`;
    }

    throw new Error('Estrutura de pacote criptografado não reconhecida.');
  },

  // ==========================================================================
  // AUTENTICAÇÃO CRIPTOGRAFADA (SHA-256 + AES-256-GCM)
  // ==========================================================================

  async getCurrentUser(): Promise<UserProfile | null> {
    const userId = localStorage.getItem(SESSION_USER_KEY);
    if (!userId) return null;
    const db = await readVault();
    const found = db.profiles.find((p) => p.id === userId && p.active);
    return found ? stripPassword(found) : null;
  },

  async signIn(email: string, password: string): Promise<UserProfile> {
    const cleanEmail = email.trim().toLowerCase();
    const db = await readVault();
    const user = db.profiles.find((p) => p.email.toLowerCase() === cleanEmail);
    if (!user) {
      throw new Error('E-mail ou senha incorretos.');
    }

    const inputHash = await hashUserPassword(cleanEmail, password);
    if (user.passwordHash !== inputHash) {
      throw new Error('E-mail ou senha incorretos.');
    }
    if (!user.active) {
      throw new Error('Conta desativada pelo Administrador.');
    }

    localStorage.setItem(SESSION_USER_KEY, user.id);
    return stripPassword(user);
  },

  async quickDemoLogin(email: string): Promise<UserProfile> {
    const db = await readVault();
    const user = db.profiles.find((p) => p.email.toLowerCase() === email.toLowerCase());
    if (!user) throw new Error('Conta não encontrada.');
    localStorage.setItem(SESSION_USER_KEY, user.id);
    return stripPassword(user);
  },

  async signOut(): Promise<void> {
    localStorage.removeItem(SESSION_USER_KEY);
  },

  async checkInviteCode(code?: string): Promise<RegistrationCheckResult> {
    const db = await readVault();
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

    const db = await readVault();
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

    const passwordHash = await hashUserPassword(cleanEmail, params.password);
    const newUser = {
      id: uid('user'),
      email: cleanEmail,
      fullName: cleanName,
      role,
      departmentId,
      jobTitle,
      active: true,
      createdAt: new Date().toISOString(),
      passwordHash,
    };

    db.profiles.push(newUser);
    await writeVault(db);
    localStorage.setItem(SESSION_USER_KEY, newUser.id);
    return stripPassword(newUser);
  },

  // ==========================================================================
  // CARREGAMENTO DO SNAPSHOT
  // ==========================================================================

  async loadSnapshot(currentUser: UserProfile): Promise<AppSnapshot> {
    const db = await readVault();
    const isAdmin = currentUser.role === 'admin';
    const hasGhToken = await githubVault.hasToken();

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
      vaultRevision: db.vaultRevision || 1,
      lastSyncedAt: localStorage.getItem(LAST_SYNC_KEY),
      githubTokenConfigured: hasGhToken,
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
  },

  // ==========================================================================
  // ADMIN: SETORES, CONVITES E FUNCIONÁRIOS
  // ==========================================================================

  async saveDepartment(dept: {
    id?: string;
    name: string;
    description: string;
    color: string;
  }): Promise<void> {
    const db = await readVault();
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
    await writeVault(db);
  },

  async deleteDepartment(id: string): Promise<void> {
    const db = await readVault();
    db.departments = db.departments.filter((d) => d.id !== id);
    db.profiles = db.profiles.map((p) => (p.departmentId === id ? { ...p, departmentId: null } : p));
    db.courses = db.courses.map((c) => ({
      ...c,
      departmentIds: c.departmentIds.filter((dId) => dId !== id),
    }));
    await writeVault(db);
  },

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
    const db = await readVault();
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
    await writeVault(db);
    return inv;
  },

  async createEmployeeDirect(params: {
    email: string;
    password: string;
    fullName: string;
    role: UserRole;
    departmentId: string | null;
    jobTitle: string;
  }): Promise<void> {
    const db = await readVault();
    const cleanEmail = params.email.trim().toLowerCase();
    if (db.profiles.some((p) => p.email.toLowerCase() === cleanEmail)) {
      throw new Error('Já existe um funcionário com este e-mail.');
    }
    const passwordHash = await hashUserPassword(cleanEmail, params.password);
    db.profiles.push({
      id: uid('user'),
      email: cleanEmail,
      fullName: params.fullName.trim(),
      role: params.role,
      departmentId: params.departmentId || null,
      jobTitle: params.jobTitle.trim(),
      active: true,
      createdAt: new Date().toISOString(),
      passwordHash,
    });
    await writeVault(db);
  },

  async toggleInvite(id: string, active: boolean): Promise<void> {
    const db = await readVault();
    const inv = db.invites.find((i) => i.id === id);
    if (inv) inv.active = active;
    await writeVault(db);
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
    const db = await readVault();
    const prof = db.profiles.find((p) => p.id === userId);
    if (prof) {
      if (patch.fullName !== undefined) prof.fullName = patch.fullName.trim();
      if (patch.role !== undefined) prof.role = patch.role;
      if (patch.departmentId !== undefined) prof.departmentId = patch.departmentId;
      if (patch.jobTitle !== undefined) prof.jobTitle = patch.jobTitle.trim();
      if (patch.active !== undefined) prof.active = patch.active;
      await writeVault(db);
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
    const db = await readVault();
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
      await writeVault(db);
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
    await writeVault(db);
    return newId;
  },

  async deleteCourse(courseId: string): Promise<void> {
    const db = await readVault();
    const target = db.courses.find((c) => c.id === courseId);
    const lessonIds = new Set(target?.modules.flatMap((m) => m.lessons.map((l) => l.id)) || []);
    db.courses = db.courses.filter((c) => c.id !== courseId);
    db.lessonProgress = db.lessonProgress.filter((lp) => !lessonIds.has(lp.lessonId));
    db.questionSubmissions = db.questionSubmissions.filter((qs) => !lessonIds.has(qs.lessonId));
    await writeVault(db);
  },

  async saveModule(mod: {
    id?: string;
    courseId: string;
    title: string;
    description: string;
    position: number;
  }): Promise<string> {
    const db = await readVault();
    const course = db.courses.find((c) => c.id === mod.courseId);
    if (!course) throw new Error('Curso não encontrado.');

    if (mod.id) {
      const existing = course.modules.find((m) => m.id === mod.id);
      if (existing) {
        existing.title = mod.title.trim();
        existing.description = mod.description.trim();
        existing.position = mod.position;
      }
      await writeVault(db);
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
    await writeVault(db);
    return newId;
  },

  async deleteModule(moduleId: string): Promise<void> {
    const db = await readVault();
    for (const c of db.courses) {
      const target = c.modules.find((m) => m.id === moduleId);
      if (target) {
        const lessonIds = new Set(target.lessons.map((l) => l.id));
        c.modules = c.modules.filter((m) => m.id !== moduleId);
        db.lessonProgress = db.lessonProgress.filter((lp) => !lessonIds.has(lp.lessonId));
        db.questionSubmissions = db.questionSubmissions.filter((qs) => !lessonIds.has(qs.lessonId));
      }
    }
    await writeVault(db);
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
    const db = await readVault();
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
          await writeVault(db);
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
        await writeVault(db);
        return newId;
      }
    }
    throw new Error('Módulo não encontrado.');
  },

  async deleteLesson(lessonId: string): Promise<void> {
    const db = await readVault();
    for (const c of db.courses) {
      for (const m of c.modules) {
        m.lessons = m.lessons.filter((l) => l.id !== lessonId);
      }
    }
    db.lessonProgress = db.lessonProgress.filter((lp) => lp.lessonId !== lessonId);
    db.questionSubmissions = db.questionSubmissions.filter((qs) => qs.lessonId !== lessonId);
    await writeVault(db);
  },

  async addLessonAttachment(params: {
    lessonId: string;
    title: string;
    file?: File;
    externalUrl?: string;
  }): Promise<void> {
    let fileUrl = (params.externalUrl || '').trim();
    let fileSize = '';

    if (params.file) {
      fileSize = formatFileSize(params.file.size);
      if (params.file.size > 3 * 1024 * 1024) {
        throw new Error('Para anexos acima de 3 MB no GitHub Pages, utilize um link externo (Google Drive / PDF) ou arquivo compacto.');
      }
      fileUrl = await fileToDataUrl(params.file);
    }

    if (!fileUrl) {
      throw new Error('Selecione um arquivo PDF/anexo ou informe um link válido.');
    }

    const db = await readVault();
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
          await writeVault(db);
          return;
        }
      }
    }
  },

  async deleteLessonAttachment(attachmentId: string): Promise<void> {
    const db = await readVault();
    for (const c of db.courses) {
      for (const m of c.modules) {
        for (const l of m.lessons) {
          l.attachments = l.attachments.filter((a) => a.id !== attachmentId);
        }
      }
    }
    await writeVault(db);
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

    const db = await readVault();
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
            await writeVault(db);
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
          await writeVault(db);
          return newId;
        }
      }
    }
    throw new Error('Aula não encontrada.');
  },

  async deleteQuestion(questionId: string): Promise<void> {
    const db = await readVault();
    for (const c of db.courses) {
      for (const m of c.modules) {
        for (const l of m.lessons) {
          l.questions = l.questions.filter((q) => q.id !== questionId);
        }
      }
    }
    db.questionSubmissions = db.questionSubmissions.filter((qs) => qs.questionId !== questionId);
    await writeVault(db);
  },

  // ==========================================================================
  // FUNCIONÁRIO: CONCLUSÃO DE AULA, UPLOAD E ENVIO EM LOTE
  // ==========================================================================

  async markContentOnlyLessonComplete(userId: string, lessonId: string): Promise<void> {
    const now = new Date().toISOString();
    const db = await readVault();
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
    await writeVault(db);
    await this.tryAutoPushEmployeeProgress(userId);
  },

  async uploadActivityFile(
    _userId: string,
    _lessonId: string,
    _questionId: string,
    file: File
  ): Promise<{ fileUrl: string; fileName: string }> {
    if (file.size > 2.5 * 1024 * 1024) {
      throw new Error('Envie arquivos de até 2,5 MB para embutir no pacote criptografado.');
    }
    const dataUrl = await fileToDataUrl(file);
    return { fileUrl: dataUrl, fileName: file.name };
  },

  async tryAutoPushEmployeeProgress(userId: string): Promise<void> {
    if (!(await githubVault.hasToken())) return;
    const db = await readVault();
    const prof = db.profiles.find((p) => p.id === userId);
    if (!prof) return;

    const packet: EmployeeSyncPacket = {
      kind: 'entrelinks_employee_progress_v1',
      exportedAt: new Date().toISOString(),
      profile: stripPassword(prof),
      lessonProgress: db.lessonProgress.filter((lp) => lp.userId === userId),
      questionSubmissions: db.questionSubmissions.filter((qs) => qs.userId === userId),
    };
    await githubVault.pushEmployeeSubmissionToGitHub(packet).catch(() => {});
  },

  async submitLessonBatch(
    userId: string,
    lessonId: string,
    answers: LessonDraftAnswers
  ): Promise<BatchSubmissionOutcome> {
    const db = await readVault();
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

    await writeVault(db);
    await this.tryAutoPushEmployeeProgress(userId);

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
    const db = await readVault();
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

    await writeVault(db);
  },
};
