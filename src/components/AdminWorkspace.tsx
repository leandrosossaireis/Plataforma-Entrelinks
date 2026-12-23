import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  ClipboardCheck,
  BookOpen,
  Users,
  Download,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  Copy,
  Plus,
  Trash2,
  Building2,
  ChevronDown,
  ChevronUp,
  Search,
  KeyRound,
  UserPlus,
} from 'lucide-react';
import {
  AppSnapshot,
  Course,
  Lesson,
  Question,
  QuestionSubmissionRecord,
  UserProfile,
  UserRole,
} from '../types/domain';
import { computeCourseMetrics, computeLessonMetrics } from '../utils/progress';
import {
  exportDetailedLessonProgressCsv,
  exportEmployeeCourseSummaryCsv,
} from '../utils/csvExport';
import { AdminCourseEditor } from './AdminCourseEditor';
import { dataService } from '../services/dataService';

interface AdminWorkspaceProps {
  currentUser: UserProfile;
  snapshot: AppSnapshot;
  onRefresh: () => Promise<void>;
}

export const AdminWorkspace: React.FC<AdminWorkspaceProps> = ({
  currentUser,
  snapshot,
  onRefresh,
}) => {
  const [activeTab, setActiveTab] = useState<'reports' | 'reviews' | 'courses' | 'team'>('reports');

  // Filtros de Relatórios
  const [deptFilter, setDeptFilter] = useState<string>('all');
  const [courseFilter, setCourseFilter] = useState<string>('all');
  const [userSearch, setUserSearch] = useState('');
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);

  // Fila de Correção
  const [reviewFilter, setReviewFilter] = useState<
    'pending_review' | 'revision_requested' | 'approved' | 'all'
  >('pending_review');
  const [feedbackDrafts, setFeedbackDrafts] = useState<Record<string, string>>({});
  const [reviewingId, setReviewingId] = useState<string | null>(null);

  // Equipe, Convites & Setores
  const [inviteMode, setInviteMode] = useState<'invite' | 'direct'>('invite');
  const [invName, setInvName] = useState('');
  const [invEmail, setInvEmail] = useState('');
  const [invPassword, setInvPassword] = useState('123456');
  const [invRole, setInvRole] = useState<UserRole>('employee');
  const [invDept, setInvDept] = useState<string>(snapshot.departments[0]?.id || '');
  const [invJob, setInvJob] = useState('');
  const [invMaxUses, setInvMaxUses] = useState(1);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Novo Setor
  const [newDeptName, setNewDeptName] = useState('');
  const [newDeptDesc, setNewDeptDesc] = useState('');
  const [teamBusy, setTeamBusy] = useState(false);

  // Mapa rápido de questões, aulas e cursos para a Fila de Correção
  const catalogIndex = useMemo(() => {
    const map = new Map<
      string,
      { course: Course; lesson: Lesson; question: Question }
    >();
    for (const c of snapshot.courses) {
      for (const m of c.modules) {
        for (const l of m.lessons) {
          for (const q of l.questions) {
            map.set(q.id, { course: c, lesson: l, question: q });
          }
        }
      }
    }
    return map;
  }, [snapshot.courses]);

  // Submissões Dissertativas enriquecidas
  const essaySubmissions = useMemo(() => {
    const items: {
      submission: QuestionSubmissionRecord;
      employee: UserProfile;
      deptName: string;
      course: Course;
      lesson: Lesson;
      question: Question;
    }[] = [];

    for (const sub of snapshot.questionSubmissions) {
      const meta = catalogIndex.get(sub.questionId);
      if (!meta || meta.question.type !== 'essay') continue;
      const emp = snapshot.profiles.find((p) => p.id === sub.userId);
      if (!emp) continue;
      const dept = snapshot.departments.find((d) => d.id === emp.departmentId);
      items.push({
        submission: sub,
        employee: emp,
        deptName: dept?.name || 'Sem setor',
        ...meta,
      });
    }

    return items.sort(
      (a, b) =>
        new Date(b.submission.submittedAt).getTime() -
        new Date(a.submission.submittedAt).getTime()
    );
  }, [snapshot.questionSubmissions, snapshot.profiles, snapshot.departments, catalogIndex]);

  const pendingReviewsCount = useMemo(
    () => essaySubmissions.filter((i) => i.submission.reviewStatus === 'pending_review').length,
    [essaySubmissions]
  );

  // Cálculo de progresso consolidado por funcionário
  const employeeRows = useMemo(() => {
    return snapshot.profiles
      .filter((u) => {
        if (deptFilter !== 'all' && (u.departmentId || 'none') !== deptFilter) return false;
        if (userSearch.trim()) {
          const q = userSearch.toLowerCase();
          if (!u.fullName.toLowerCase().includes(q) && !u.email.toLowerCase().includes(q)) {
            return false;
          }
        }
        return true;
      })
      .map((u) => {
        const dept = snapshot.departments.find((d) => d.id === u.departmentId);
        const applicableCourses = snapshot.courses.filter((c) => {
          if (!c.published) return false;
          if (courseFilter !== 'all' && c.id !== courseFilter) return false;
          if (c.isGeneral) return true;
          return u.departmentId ? c.departmentIds.includes(u.departmentId) : false;
        });

        const perCourse = applicableCourses.map((c) => ({
          course: c,
          metrics: computeCourseMetrics(
            c,
            u.id,
            snapshot.lessonProgress,
            snapshot.questionSubmissions
          ),
        }));

        const avgPct =
          perCourse.length > 0
            ? Math.round(
                perCourse.reduce((acc, item) => acc + item.metrics.percentage, 0) /
                  perCourse.length
              )
            : 0;

        const completedQuestions = perCourse.reduce(
          (acc, item) => acc + item.metrics.completedQuestions,
          0
        );
        const totalQuestions = perCourse.reduce(
          (acc, item) => acc + item.metrics.totalQuestions,
          0
        );
        const completedLessons = perCourse.reduce(
          (acc, item) => acc + item.metrics.completedLessons,
          0
        );
        const totalLessons = perCourse.reduce((acc, item) => acc + item.metrics.totalLessons, 0);

        const validScores = perCourse
          .map((i) => i.metrics.averageObjectiveScore)
          .filter((s): s is number => s !== null);
        const avgScore =
          validScores.length > 0
            ? Math.round((validScores.reduce((a, b) => a + b, 0) / validScores.length) * 10) / 10
            : null;

        return {
          user: u,
          deptName: dept?.name || 'Sem setor',
          perCourse,
          avgPct,
          completedQuestions,
          totalQuestions,
          completedLessons,
          totalLessons,
          avgScore,
        };
      });
  }, [
    snapshot.profiles,
    snapshot.departments,
    snapshot.courses,
    snapshot.lessonProgress,
    snapshot.questionSubmissions,
    deptFilter,
    courseFilter,
    userSearch,
  ]);

  // Progresso médio agrupado por Setor
  const departmentStats = useMemo(() => {
    return snapshot.departments.map((dept) => {
      const members = snapshot.profiles.filter((p) => p.departmentId === dept.id && p.active);
      if (members.length === 0) {
        return { dept, count: 0, avgPct: 0 };
      }

      let sum = 0;
      for (const m of members) {
        const courses = snapshot.courses.filter(
          (c) => c.published && (c.isGeneral || c.departmentIds.includes(dept.id))
        );
        const userAvg =
          courses.length > 0
            ? courses.reduce(
                (acc, c) =>
                  acc +
                  computeCourseMetrics(
                    c,
                    m.id,
                    snapshot.lessonProgress,
                    snapshot.questionSubmissions
                  ).percentage,
                0
              ) / courses.length
            : 0;
        sum += userAvg;
      }

      return {
        dept,
        count: members.length,
        avgPct: Math.round(sum / members.length),
      };
    });
  }, [
    snapshot.departments,
    snapshot.profiles,
    snapshot.courses,
    snapshot.lessonProgress,
    snapshot.questionSubmissions,
  ]);

  const companyAvgPct = useMemo(() => {
    if (employeeRows.length === 0) return 0;
    return Math.round(
      employeeRows.reduce((acc, r) => acc + r.avgPct, 0) / employeeRows.length
    );
  }, [employeeRows]);

  const handleReviewDecision = async (
    submissionId: string,
    decision: 'approved' | 'revision_requested',
    defaultFeedback: string
  ) => {
    const comment = feedbackDrafts[submissionId] ?? defaultFeedback;
    if (decision === 'revision_requested' && !comment.trim()) {
      alert('Escreva uma orientação no comentário explicando o que o funcionário deve ajustar.');
      return;
    }
    setReviewingId(submissionId);
    try {
      await dataService.reviewEssaySubmission(submissionId, decision, comment);
      await onRefresh();
    } catch (err: any) {
      alert(err?.message || 'Erro ao salvar avaliação.');
    } finally {
      setReviewingId(null);
    }
  };

  const handleCreateInviteOrUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setTeamBusy(true);
    try {
      if (inviteMode === 'direct' && snapshot.mode === 'local') {
        await dataService.createLocalEmployeeDirect({
          email: invEmail,
          password: invPassword,
          fullName: invName,
          role: invRole,
          departmentId: invDept || null,
          jobTitle: invJob,
        });
      } else {
        const created = await dataService.createInvite({
          email: invEmail || undefined,
          fullName: invName || undefined,
          role: invRole,
          departmentId: invDept || null,
          jobTitle: invJob,
          maxUses: invMaxUses,
        });
        copyInviteLink(created.code);
      }
      setInvName('');
      setInvEmail('');
      setInvJob('');
      await onRefresh();
    } catch (err: any) {
      alert(err?.message || 'Erro ao criar acesso.');
    } finally {
      setTeamBusy(false);
    }
  };

  const copyInviteLink = (code: string) => {
    const baseUrl = `${window.location.origin}${window.location.pathname}`;
    const fullLink = `${baseUrl}#convite=${encodeURIComponent(code)}`;
    navigator.clipboard?.writeText(fullLink);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 2500);
  };

  const handleCreateDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDeptName.trim()) return;
    setTeamBusy(true);
    try {
      await dataService.saveDepartment({
        name: newDeptName,
        description: newDeptDesc,
        color: 'cyan',
      });
      setNewDeptName('');
      setNewDeptDesc('');
      await onRefresh();
    } catch (err: any) {
      alert(err?.message || 'Erro ao criar setor.');
    } finally {
      setTeamBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 py-8 space-y-6">
      {/* Navegação Interna do Painel Admin */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setActiveTab('reports')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition ${
              activeTab === 'reports'
                ? 'bg-cyan-500 text-slate-950'
                : 'border border-slate-800 bg-slate-900 text-slate-300 hover:text-white'
            }`}
          >
            <BarChart3 className="h-4 w-4" />
            Progresso & Relatórios
          </button>

          <button
            onClick={() => setActiveTab('reviews')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition ${
              activeTab === 'reviews'
                ? 'bg-cyan-500 text-slate-950'
                : 'border border-slate-800 bg-slate-900 text-slate-300 hover:text-white'
            }`}
          >
            <ClipboardCheck className="h-4 w-4" />
            Fila de Correção
            {pendingReviewsCount > 0 && (
              <span
                className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ${
                  activeTab === 'reviews'
                    ? 'bg-slate-950 text-cyan-400'
                    : 'bg-cyan-500/20 text-cyan-300'
                }`}
              >
                {pendingReviewsCount}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('courses')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition ${
              activeTab === 'courses'
                ? 'bg-cyan-500 text-slate-950'
                : 'border border-slate-800 bg-slate-900 text-slate-300 hover:text-white'
            }`}
          >
            <BookOpen className="h-4 w-4" />
            Cursos, Aulas & Questões
          </button>

          <button
            onClick={() => setActiveTab('team')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition ${
              activeTab === 'team'
                ? 'bg-cyan-500 text-slate-950'
                : 'border border-slate-800 bg-slate-900 text-slate-300 hover:text-white'
            }`}
          >
            <Users className="h-4 w-4" />
            Funcionários, Convites & Setores
          </button>
        </div>
      </div>

      {/* =====================================================================
          ABA 1: ACOMPANHAMENTO & RELATÓRIOS CSV
         ===================================================================== */}
      {activeTab === 'reports' && (
        <div className="space-y-6">
          {/* KPIs Globais */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
              <div className="text-xs text-slate-400">Funcionários Cadastrados</div>
              <div className="mt-2 font-mono text-3xl font-bold text-white">
                {snapshot.profiles.filter((p) => p.active).length}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Em {snapshot.departments.length} setores ativos
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
              <div className="text-xs text-slate-400">Média Geral de Conclusão</div>
              <div className="mt-2 font-mono text-3xl font-bold text-cyan-400">
                {companyAvgPct}%
              </div>
              <div className="mt-2 h-2 w-full rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-cyan-400 to-indigo-500"
                  style={{ width: `${companyAvgPct}%` }}
                />
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
              <div className="text-xs text-slate-400">Dissertativas Aguardando Correção</div>
              <div className="mt-2 flex items-center justify-between">
                <span className="font-mono text-3xl font-bold text-amber-400">
                  {pendingReviewsCount}
                </span>
                {pendingReviewsCount > 0 && (
                  <button
                    onClick={() => setActiveTab('reviews')}
                    className="text-xs font-semibold text-cyan-400 hover:underline"
                  >
                    Avaliar agora →
                  </button>
                )}
              </div>
              <div className="mt-1 text-xs text-slate-500">Entregas práticas e abertas</div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
              <div className="text-xs text-slate-400">Cursos Publicados</div>
              <div className="mt-2 font-mono text-3xl font-bold text-indigo-400">
                {snapshot.courses.filter((c) => c.published).length}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {snapshot.courses.reduce(
                  (acc, c) => acc + c.modules.reduce((mAcc, m) => mAcc + m.lessons.length, 0),
                  0
                )}{' '}
                conteúdos/aulas no total
              </div>
            </div>
          </div>

          {/* Desempenho por Setor */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6">
            <h3 className="text-sm font-bold text-white mb-4 flex items-center gap-2">
              <Building2 className="h-4 w-4 text-cyan-400" />
              Progresso Médio por Setor
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {departmentStats.map(({ dept, count, avgPct }) => (
                <div
                  key={dept.id}
                  className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-200">{dept.name}</span>
                    <span className="font-mono text-xs font-bold text-cyan-400">{avgPct}%</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-cyan-400 transition-all"
                      style={{ width: `${avgPct}%` }}
                    />
                  </div>
                  <div className="text-[11px] text-slate-500">{count} colaborador(es)</div>
                </div>
              ))}
            </div>
          </div>

          {/* Filtros e Exportação CSV */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative">
                <Search className="h-4 w-4 text-slate-500 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Buscar funcionário..."
                  className="rounded-xl border border-slate-800 bg-slate-900 pl-9 pr-3.5 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
              </div>

              <select
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                className="rounded-xl border border-slate-800 bg-slate-900 px-3.5 py-2 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
              >
                <option value="all">Todos os Setores</option>
                {snapshot.departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
                <option value="none">Sem setor</option>
              </select>

              <select
                value={courseFilter}
                onChange={(e) => setCourseFilter(e.target.value)}
                className="rounded-xl border border-slate-800 bg-slate-900 px-3.5 py-2 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
              >
                <option value="all">Todos os Cursos</option>
                {snapshot.courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => exportEmployeeCourseSummaryCsv(snapshot)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-cyan-500/40 hover:text-white transition"
              >
                <Download className="h-3.5 w-3.5 text-cyan-400" />
                Exportar Resumo CSV
              </button>
              <button
                onClick={() => exportDetailedLessonProgressCsv(snapshot)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-cyan-500/40 hover:text-white transition"
              >
                <Download className="h-3.5 w-3.5 text-indigo-400" />
                Exportar Aulas Detalhado CSV
              </button>
            </div>
          </div>

          {/* Tabela de Progresso por Funcionário */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/80 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 bg-slate-950/70 text-[11px] uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-5 py-3.5">Funcionário</th>
                    <th className="px-4 py-3.5">Setor / Cargo</th>
                    <th className="px-4 py-3.5">Aulas</th>
                    <th className="px-4 py-3.5">Questões Realizadas</th>
                    <th className="px-4 py-3.5">Média Objetiva</th>
                    <th className="px-4 py-3.5">Progresso</th>
                    <th className="px-4 py-3.5 text-right">Detalhes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {employeeRows.map((row) => {
                    const expanded = expandedUserId === row.user.id;
                    return (
                      <React.Fragment key={row.user.id}>
                        <tr
                          onClick={() =>
                            setExpandedUserId(expanded ? null : row.user.id)
                          }
                          className="cursor-pointer hover:bg-slate-800/40 transition"
                        >
                          <td className="px-5 py-3.5">
                            <div className="font-semibold text-white flex items-center gap-2">
                              {row.user.fullName}
                              {row.user.role === 'admin' && (
                                <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] text-indigo-300">
                                  Admin
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500">{row.user.email}</div>
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="text-slate-200">{row.deptName}</div>
                            <div className="text-[11px] text-slate-500">
                              {row.user.jobTitle || '—'}
                            </div>
                          </td>
                          <td className="px-4 py-3.5 font-mono text-slate-300">
                            {row.completedLessons}/{row.totalLessons}
                          </td>
                          <td className="px-4 py-3.5 font-mono text-slate-300">
                            {row.completedQuestions}/{row.totalQuestions}
                          </td>
                          <td className="px-4 py-3.5 font-mono">
                            {row.avgScore !== null ? (
                              <span className="text-emerald-400 font-semibold">
                                {row.avgScore}%
                              </span>
                            ) : (
                              <span className="text-slate-500">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="flex items-center gap-2.5">
                              <div className="h-2 w-24 rounded-full bg-slate-800 overflow-hidden">
                                <div
                                  className="h-full bg-gradient-to-r from-cyan-400 to-indigo-500"
                                  style={{ width: `${row.avgPct}%` }}
                                />
                              </div>
                              <span className="font-mono font-bold text-cyan-400">
                                {row.avgPct}%
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3.5 text-right text-slate-400">
                            {expanded ? (
                              <ChevronUp className="h-4 w-4 inline" />
                            ) : (
                              <ChevronDown className="h-4 w-4 inline" />
                            )}
                          </td>
                        </tr>

                        {expanded && (
                          <tr className="bg-slate-950/80">
                            <td colSpan={7} className="px-6 py-4">
                              <div className="space-y-3">
                                <div className="text-[11px] font-semibold uppercase tracking-wider text-cyan-400">
                                  Detalhamento por Curso e Conteúdo — {row.user.fullName}
                                </div>
                                {row.perCourse.length === 0 ? (
                                  <div className="text-xs text-slate-500">
                                    Nenhum curso atribuído a este setor.
                                  </div>
                                ) : (
                                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                    {row.perCourse.map(({ course, metrics }) => (
                                      <div
                                        key={course.id}
                                        className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-2.5"
                                      >
                                        <div className="flex items-center justify-between">
                                          <span className="font-semibold text-white">
                                            {course.title}
                                          </span>
                                          <span className="font-mono font-bold text-cyan-400">
                                            {metrics.percentage}%
                                          </span>
                                        </div>

                                        <div className="space-y-1.5 pt-1 border-t border-slate-800/80">
                                          {course.modules
                                            .flatMap((m) => m.lessons)
                                            .map((les) => {
                                              const lm = computeLessonMetrics(
                                                les,
                                                row.user.id,
                                                snapshot.lessonProgress,
                                                snapshot.questionSubmissions
                                              );
                                              return (
                                                <div
                                                  key={les.id}
                                                  className="flex items-center justify-between text-[11px]"
                                                >
                                                  <span className="text-slate-300 truncate pr-2">
                                                    • {les.title}
                                                  </span>
                                                  <div className="flex items-center gap-2 shrink-0 font-mono">
                                                    <span className="text-slate-400">
                                                      {lm.completedQuestions}/{lm.totalQuestions} q.
                                                    </span>
                                                    {lm.objectiveScore !== null && (
                                                      <span className="text-emerald-400">
                                                        ({lm.objectiveScore}%)
                                                      </span>
                                                    )}
                                                    <span
                                                      className={`rounded px-1.5 py-0.5 text-[10px] ${
                                                        lm.status === 'completed'
                                                          ? 'bg-emerald-500/15 text-emerald-300'
                                                          : lm.status === 'pending_review'
                                                            ? 'bg-cyan-500/15 text-cyan-300'
                                                            : lm.status === 'revision_requested'
                                                              ? 'bg-amber-500/15 text-amber-300'
                                                              : 'bg-slate-800 text-slate-400'
                                                      }`}
                                                    >
                                                      {lm.percentage}%
                                                    </span>
                                                  </div>
                                                </div>
                                              );
                                            })}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          ABA 2: FILA DE CORREÇÃO DE DISSERTATIVAS / PRÁTICAS
         ===================================================================== */}
      {activeTab === 'reviews' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-white">
                Avaliação de Questões Dissertativas e Práticas
              </h2>
              <p className="text-xs text-slate-400">
                Aprove as respostas abertas ou solicite ajustes com comentário direto para o
                funcionário.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'pending_review', label: `Aguardando (${pendingReviewsCount})` },
                  { id: 'revision_requested', label: 'Ajuste Solicitado' },
                  { id: 'approved', label: 'Aprovadas' },
                  { id: 'all', label: 'Todas' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  onClick={() => setReviewFilter(f.id)}
                  className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                    reviewFilter === f.id
                      ? 'bg-cyan-500 text-slate-950'
                      : 'border border-slate-800 bg-slate-900 text-slate-300'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {essaySubmissions.filter((item) =>
            reviewFilter === 'all' ? true : item.submission.reviewStatus === reviewFilter
          ).length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-12 text-center text-sm text-slate-400">
              Nenhuma submissão encontrada neste filtro.
            </div>
          ) : (
            <div className="space-y-4">
              {essaySubmissions
                .filter((item) =>
                  reviewFilter === 'all' ? true : item.submission.reviewStatus === reviewFilter
                )
                .map(({ submission, employee, deptName, course, lesson, question }) => {
                  const feedbackVal =
                    feedbackDrafts[submission.id] ?? submission.adminFeedback ?? '';

                  return (
                    <div
                      key={submission.id}
                      className="rounded-2xl border border-slate-800 bg-slate-900/85 p-6 space-y-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-white">
                              {employee.fullName}
                            </span>
                            <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-cyan-300">
                              {deptName}
                            </span>
                          </div>
                          <div className="mt-1 text-xs text-slate-400">
                            {course.title} → <strong className="text-slate-200">{lesson.title}</strong>
                          </div>
                        </div>

                        <div className="text-right">
                          <span
                            className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                              submission.reviewStatus === 'approved'
                                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                                : submission.reviewStatus === 'revision_requested'
                                  ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                                  : 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                            }`}
                          >
                            {submission.reviewStatus === 'approved'
                              ? 'Aprovada'
                              : submission.reviewStatus === 'revision_requested'
                                ? 'Ajuste Solicitado'
                                : 'Aguardando Avaliação'}
                          </span>
                          <div className="mt-1 text-[11px] text-slate-500">
                            Enviado em{' '}
                            {new Date(submission.submittedAt).toLocaleString('pt-BR')}
                          </div>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div className="text-xs font-semibold text-slate-400">
                          Pergunta / Atividade:
                        </div>
                        <p className="text-xs sm:text-sm text-slate-200">{question.prompt}</p>
                      </div>

                      <div className="rounded-xl border border-slate-800 bg-slate-950 p-4 space-y-3">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-cyan-400">
                          Resposta enviada pelo funcionário
                        </div>
                        {submission.essayText ? (
                          <p className="text-sm text-slate-100 whitespace-pre-line leading-relaxed">
                            {submission.essayText}
                          </p>
                        ) : (
                          <p className="text-xs italic text-slate-500">
                            (Sem texto — apenas arquivo anexado)
                          </p>
                        )}

                        {submission.fileUrl && (
                          <a
                            href={submission.fileUrl}
                            download={
                              submission.fileUrl.startsWith('data:')
                                ? submission.fileName || 'entrega'
                                : undefined
                            }
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-2 rounded-lg border border-cyan-500/30 bg-cyan-950/30 px-3 py-2 text-xs font-medium text-cyan-300 hover:bg-cyan-950/50"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            Abrir arquivo enviado ({submission.fileName || 'Anexo'})
                          </a>
                        )}
                      </div>

                      <div className="space-y-3 pt-1">
                        <div>
                          <label className="block text-xs font-medium text-slate-300 mb-1">
                            Comentário / Feedback do Administrador para {employee.fullName}
                          </label>
                          <textarea
                            rows={2}
                            value={feedbackVal}
                            onChange={(e) =>
                              setFeedbackDrafts((prev) => ({
                                ...prev,
                                [submission.id]: e.target.value,
                              }))
                            }
                            placeholder="Opcional ao aprovar; obrigatório ao solicitar ajuste..."
                            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                          />
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-2.5">
                          <button
                            type="button"
                            disabled={reviewingId === submission.id}
                            onClick={() =>
                              handleReviewDecision(
                                submission.id,
                                'revision_requested',
                                submission.adminFeedback
                              )
                            }
                            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-950/30 px-4 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-950/60 transition"
                          >
                            <AlertTriangle className="h-3.5 w-3.5" />
                            Solicitar Ajuste
                          </button>

                          <button
                            type="button"
                            disabled={reviewingId === submission.id}
                            onClick={() =>
                              handleReviewDecision(
                                submission.id,
                                'approved',
                                submission.adminFeedback
                              )
                            }
                            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 transition"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Aprovar Atividade
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          ABA 3: CURSOS, MÓDULOS, AULAS E QUESTÕES
         ===================================================================== */}
      {activeTab === 'courses' && (
        <AdminCourseEditor snapshot={snapshot} onRefresh={onRefresh} />
      )}

      {/* =====================================================================
          ABA 4: EQUIPE, CONVITES E SETORES
         ===================================================================== */}
      {activeTab === 'team' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Coluna Esquerda: Criar Convite / Cadastrar Funcionário + Lista de Convites */}
          <div className="lg:col-span-5 space-y-6">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <UserPlus className="h-4 w-4 text-cyan-400" />
                  Convidar ou Cadastrar Funcionário
                </h3>
                {snapshot.mode === 'local' && (
                  <div className="flex rounded-lg bg-slate-950 p-0.5 border border-slate-800 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setInviteMode('invite')}
                      className={`rounded-md px-2 py-1 font-medium ${
                        inviteMode === 'invite' ? 'bg-slate-800 text-white' : 'text-slate-400'
                      }`}
                    >
                      Link Convite
                    </button>
                    <button
                      type="button"
                      onClick={() => setInviteMode('direct')}
                      className={`rounded-md px-2 py-1 font-medium ${
                        inviteMode === 'direct' ? 'bg-slate-800 text-white' : 'text-slate-400'
                      }`}
                    >
                      Direto
                    </button>
                  </div>
                )}
              </div>

              <form onSubmit={handleCreateInviteOrUser} className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Nome {inviteMode === 'invite' && '(opcional)'}
                    </label>
                    <input
                      type="text"
                      required={inviteMode === 'direct'}
                      value={invName}
                      onChange={(e) => setInvName(e.target.value)}
                      placeholder="Ex: João Silva"
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-cyan-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      E-mail {inviteMode === 'invite' && '(opcional)'}
                    </label>
                    <input
                      type="email"
                      required={inviteMode === 'direct'}
                      value={invEmail}
                      onChange={(e) => setInvEmail(e.target.value)}
                      placeholder="joao@entrelinks.com.br"
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-cyan-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Setor</label>
                    <select
                      value={invDept}
                      onChange={(e) => setInvDept(e.target.value)}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-cyan-500 focus:outline-none"
                    >
                      <option value="">Sem setor específico</option>
                      {snapshot.departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Cargo</label>
                    <input
                      type="text"
                      value={invJob}
                      onChange={(e) => setInvJob(e.target.value)}
                      placeholder="Ex: Analista N1"
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-cyan-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Perfil</label>
                    <select
                      value={invRole}
                      onChange={(e) => setInvRole(e.target.value as UserRole)}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-cyan-500 focus:outline-none"
                    >
                      <option value="employee">Funcionário (Aluno)</option>
                      <option value="admin">Administrador</option>
                    </select>
                  </div>

                  {inviteMode === 'direct' && snapshot.mode === 'local' ? (
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        Senha inicial
                      </label>
                      <input
                        type="text"
                        required
                        minLength={6}
                        value={invPassword}
                        onChange={(e) => setInvPassword(e.target.value)}
                        className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white focus:border-cyan-500 focus:outline-none"
                      />
                    </div>
                  ) : (
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        Limite de usos do convite
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={500}
                        value={invMaxUses}
                        onChange={(e) => setInvMaxUses(Number(e.target.value) || 1)}
                        className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-cyan-500 focus:outline-none"
                      />
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={teamBusy}
                  className="w-full rounded-xl bg-cyan-500 py-2.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400 transition"
                >
                  {inviteMode === 'direct' && snapshot.mode === 'local'
                    ? 'Criar Conta Diretamente'
                    : 'Gerar Código e Copiar Link de Convite'}
                </button>
              </form>

              {/* Lista de Convites Gerados */}
              <div className="pt-4 border-t border-slate-800 space-y-2.5">
                <div className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                  <KeyRound className="h-3.5 w-3.5 text-cyan-400" />
                  Convites Ativos e Recentes ({snapshot.invites.length})
                </div>

                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {snapshot.invites.map((inv) => {
                    const dept = snapshot.departments.find((d) => d.id === inv.departmentId);
                    return (
                      <div
                        key={inv.id}
                        className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-xs"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-cyan-400">{inv.code}</span>
                            <span className="text-[10px] text-slate-500">
                              ({inv.usesCount}/{inv.maxUses} usos)
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {dept?.name || 'Geral'}
                            {inv.email ? ` • ${inv.email}` : ''}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => copyInviteLink(inv.code)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-slate-700"
                          >
                            <Copy className="h-3 w-3 text-cyan-400" />
                            {copiedCode === inv.code ? 'Copiado!' : 'Link'}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await dataService.toggleInvite(inv.id, !inv.active);
                              await onRefresh();
                            }}
                            className={`rounded-lg px-2 py-1 text-[10px] font-semibold ${
                              inv.active
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : 'bg-slate-800 text-slate-500'
                            }`}
                          >
                            {inv.active ? 'Ativo' : 'Inativo'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Gestão de Setores */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 space-y-4">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Building2 className="h-4 w-4 text-cyan-400" />
                Setores da Empresa ({snapshot.departments.length})
              </h3>

              <form onSubmit={handleCreateDepartment} className="flex gap-2">
                <input
                  type="text"
                  required
                  value={newDeptName}
                  onChange={(e) => setNewDeptName(e.target.value)}
                  placeholder="Nome do novo setor..."
                  className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-cyan-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={teamBusy}
                  className="inline-flex items-center gap-1 rounded-xl bg-slate-800 border border-cyan-500/30 px-3.5 py-2 text-xs font-semibold text-cyan-300 hover:bg-cyan-500 hover:text-slate-950 transition"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Adicionar
                </button>
              </form>

              <div className="divide-y divide-slate-800/70">
                {snapshot.departments.map((d) => (
                  <div key={d.id} className="flex items-center justify-between py-2.5 text-xs">
                    <div>
                      <div className="font-semibold text-slate-200">{d.name}</div>
                      {d.description && (
                        <div className="text-[11px] text-slate-500">{d.description}</div>
                      )}
                    </div>
                    <button
                      onClick={async () => {
                        if (!confirm(`Remover o setor "${d.name}"?`)) return;
                        await dataService.deleteDepartment(d.id);
                        await onRefresh();
                      }}
                      className="p-1.5 text-slate-500 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Coluna Direita: Lista e Edição de Funcionários */}
          <div className="lg:col-span-7">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 space-y-4">
              <h3 className="text-sm font-bold text-white">
                Quadros de Funcionários ({snapshot.profiles.length})
              </h3>

              <div className="space-y-3">
                {snapshot.profiles.map((prof) => (
                  <div
                    key={prof.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/75 p-4"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-white">{prof.fullName}</span>
                        {!prof.active && (
                          <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] text-rose-300">
                            Desativado
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-400">{prof.email}</div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={prof.departmentId || ''}
                        onChange={async (e) => {
                          await dataService.updateProfile(prof.id, {
                            departmentId: e.target.value || null,
                          });
                          await onRefresh();
                        }}
                        className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
                      >
                        <option value="">Sem setor</option>
                        {snapshot.departments.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>

                      <select
                        value={prof.role}
                        disabled={prof.id === currentUser.id}
                        onChange={async (e) => {
                          await dataService.updateProfile(prof.id, {
                            role: e.target.value as UserRole,
                          });
                          await onRefresh();
                        }}
                        className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none disabled:opacity-50"
                      >
                        <option value="employee">Funcionário</option>
                        <option value="admin">Admin</option>
                      </select>

                      {prof.id !== currentUser.id && (
                        <button
                          onClick={async () => {
                            await dataService.updateProfile(prof.id, { active: !prof.active });
                            await onRefresh();
                          }}
                          className={`rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                            prof.active
                              ? 'border border-slate-700 text-slate-300 hover:border-rose-500/40 hover:text-rose-300'
                              : 'bg-emerald-500/20 text-emerald-300'
                          }`}
                        >
                          {prof.active ? 'Desativar' : 'Reativar'}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
