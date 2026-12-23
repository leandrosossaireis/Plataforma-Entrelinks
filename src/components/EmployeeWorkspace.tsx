import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Clock,
  FileText,
  AlertTriangle,
  ExternalLink,
  Upload,
  Send,
  ChevronRight,
  RotateCcw,
  PlayCircle,
  Search,
  Layers,
  CheckSquare,
  Hourglass,
  XCircle,
} from 'lucide-react';
import {
  AppSnapshot,
  BatchSubmissionOutcome,
  Course,
  Lesson,
  LessonDraftAnswers,
  QuestionSubmissionRecord,
  UserProfile,
} from '../types/domain';
import {
  computeCourseMetrics,
  computeLessonMetrics,
  computeModuleMetrics,
} from '../utils/progress';
import { parseVideoUrl } from '../utils/media';
import { RichTextRenderer } from './RichTextRenderer';
import { dataService } from '../services/dataService';

interface EmployeeWorkspaceProps {
  user: UserProfile;
  snapshot: AppSnapshot;
  onRefresh: () => Promise<void>;
}

function getDraftStorageKey(userId: string, lessonId: string): string {
  return `entrelinks_draft_${userId}_${lessonId}`;
}

export const EmployeeWorkspace: React.FC<EmployeeWorkspaceProps> = ({
  user,
  snapshot,
  onRefresh,
}) => {
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'in_progress' | 'completed' | 'revision'>('all');

  // Lesson answering state
  const [draft, setDraft] = useState<LessonDraftAnswers>({});
  const [submitting, setSubmitting] = useState(false);
  const [uploadingQuestionId, setUploadingQuestionId] = useState<string | null>(null);
  const [lastOutcome, setLastOutcome] = useState<BatchSubmissionOutcome | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const userDept = useMemo(
    () => snapshot.departments.find((d) => d.id === user.departmentId),
    [snapshot.departments, user.departmentId]
  );

  // Cursos visíveis ao funcionário (se for Admin visualizando a aba "Visão Aluno", mostra publicados)
  const availableCourses = useMemo(() => {
    return snapshot.courses.filter((c) => {
      if (!c.published) return false;
      if (user.role === 'admin') return true;
      if (c.isGeneral) return true;
      return user.departmentId ? c.departmentIds.includes(user.departmentId) : false;
    });
  }, [snapshot.courses, user.departmentId, user.role]);

  const selectedCourse: Course | null = useMemo(
    () => availableCourses.find((c) => c.id === selectedCourseId) || null,
    [availableCourses, selectedCourseId]
  );

  const flatCourseLessons: Lesson[] = useMemo(
    () => (selectedCourse ? selectedCourse.modules.flatMap((m) => m.lessons) : []),
    [selectedCourse]
  );

  const selectedLesson: Lesson | null = useMemo(() => {
    if (!selectedCourse) return null;
    if (selectedLessonId) {
      const found = flatCourseLessons.find((l) => l.id === selectedLessonId);
      if (found) return found;
    }
    return flatCourseLessons[0] || null;
  }, [selectedCourse, selectedLessonId, flatCourseLessons]);

  // Hidrata rascunho ou respostas anteriores ao abrir uma aula
  useEffect(() => {
    if (!selectedLesson) return;
    setLastOutcome(null);
    setErrorMsg('');

    const key = getDraftStorageKey(user.id, selectedLesson.id);
    let savedDraft: LessonDraftAnswers = {};
    try {
      const raw = localStorage.getItem(key);
      if (raw) savedDraft = JSON.parse(raw);
    } catch {
      // ignore
    }

    const existingSubs = snapshot.questionSubmissions.filter(
      (s) => s.userId === user.id && s.lessonId === selectedLesson.id
    );

    const merged: LessonDraftAnswers = {};
    for (const q of selectedLesson.questions) {
      const sub = existingSubs.find((s) => s.questionId === q.id);
      const localItem = savedDraft[q.id];
      merged[q.id] = {
        selectedOption: localItem?.selectedOption ?? sub?.selectedOption ?? '',
        essayText: localItem?.essayText ?? sub?.essayText ?? '',
        fileUrl: localItem?.fileUrl ?? sub?.fileUrl ?? undefined,
        fileName: localItem?.fileName ?? sub?.fileName ?? undefined,
      };
    }
    setDraft(merged);
  }, [selectedLesson?.id, user.id, snapshot.questionSubmissions]);

  const updateDraftItem = (
    questionId: string,
    patch: Partial<LessonDraftAnswers[string]>
  ) => {
    if (!selectedLesson) return;
    setDraft((prev) => {
      const next = {
        ...prev,
        [questionId]: {
          ...(prev[questionId] || {}),
          ...patch,
        },
      };
      try {
        localStorage.setItem(
          getDraftStorageKey(user.id, selectedLesson.id),
          JSON.stringify(next)
        );
      } catch {
        // ignore quota error
      }
      return next;
    });
  };

  // Métricas globais do funcionário
  const globalStats = useMemo(() => {
    let totalLessons = 0;
    let completedLessons = 0;
    let totalQuestions = 0;
    let completedQuestions = 0;
    let revisions = 0;
    let pendingReviews = 0;

    for (const c of availableCourses) {
      const m = computeCourseMetrics(
        c,
        user.id,
        snapshot.lessonProgress,
        snapshot.questionSubmissions
      );
      totalLessons += m.totalLessons;
      completedLessons += m.completedLessons;
      totalQuestions += m.totalQuestions;
      completedQuestions += m.completedQuestions;
      revisions += m.revisionsRequested;
      pendingReviews += m.pendingReviews;
    }

    const totalUnits = totalQuestions + (totalLessons > 0 && totalQuestions === 0 ? totalLessons : 0);
    const doneUnits =
      completedQuestions + (totalLessons > 0 && totalQuestions === 0 ? completedLessons : 0);

    // Ponderação geral pelos cursos disponíveis
    const overallPct =
      availableCourses.length > 0
        ? Math.round(
            availableCourses.reduce(
              (acc, c) =>
                acc +
                computeCourseMetrics(
                  c,
                  user.id,
                  snapshot.lessonProgress,
                  snapshot.questionSubmissions
                ).percentage,
              0
            ) / availableCourses.length
          )
        : totalUnits > 0
          ? Math.round((doneUnits / totalUnits) * 100)
          : 0;

    return {
      overallPct,
      totalLessons,
      completedLessons,
      totalQuestions,
      completedQuestions,
      revisions,
      pendingReviews,
    };
  }, [availableCourses, user.id, snapshot.lessonProgress, snapshot.questionSubmissions]);

  // Lista de dissertativas com ajuste solicitado para atalho rápido
  const revisionAlerts = useMemo(() => {
    const items: {
      course: Course;
      lesson: Lesson;
      submission: QuestionSubmissionRecord;
    }[] = [];

    for (const c of availableCourses) {
      for (const m of c.modules) {
        for (const l of m.lessons) {
          for (const sub of snapshot.questionSubmissions) {
            if (
              sub.userId === user.id &&
              sub.lessonId === l.id &&
              sub.reviewStatus === 'revision_requested'
            ) {
              items.push({ course: c, lesson: l, submission: sub });
            }
          }
        }
      }
    }
    return items;
  }, [availableCourses, snapshot.questionSubmissions, user.id]);

  const openCourse = (course: Course, specificLessonId?: string) => {
    setSelectedCourseId(course.id);
    if (specificLessonId) {
      setSelectedLessonId(specificLessonId);
      return;
    }
    const lessons = course.modules.flatMap((m) => m.lessons);
    const firstIncomplete = lessons.find((l) => {
      const m = computeLessonMetrics(
        l,
        user.id,
        snapshot.lessonProgress,
        snapshot.questionSubmissions
      );
      return !m.unlockedCompleted || m.status === 'revision_requested';
    });
    setSelectedLessonId(firstIncomplete?.id || lessons[0]?.id || null);
  };

  const handleFileUpload = async (questionId: string, file: File) => {
    if (!selectedLesson) return;
    setErrorMsg('');
    setUploadingQuestionId(questionId);
    try {
      const uploaded = await dataService.uploadActivityFile(
        user.id,
        selectedLesson.id,
        questionId,
        file
      );
      updateDraftItem(questionId, {
        fileUrl: uploaded.fileUrl,
        fileName: uploaded.fileName,
      });
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao anexar arquivo.');
    } finally {
      setUploadingQuestionId(null);
    }
  };

  const handleSubmitLessonBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLesson) return;
    setErrorMsg('');

    // Verifica se todas as questões foram preenchidas antes de enviar o lote
    for (let idx = 0; idx < selectedLesson.questions.length; idx++) {
      const q = selectedLesson.questions[idx];
      const item = draft[q.id];
      if (q.type === 'multiple_choice' || q.type === 'true_false') {
        if (!item?.selectedOption) {
          setErrorMsg(`Responda a Questão ${idx + 1} antes de enviar o formulário da aula.`);
          return;
        }
      } else {
        const hasText = Boolean(item?.essayText?.trim());
        const hasFile = Boolean(item?.fileUrl);
        if (!hasText && !hasFile) {
          setErrorMsg(
            `Preencha sua resposta (ou anexe o arquivo solicitado) na Atividade ${idx + 1}.`
          );
          return;
        }
      }
    }

    setSubmitting(true);
    try {
      const outcome = await dataService.submitLessonBatch(user.id, selectedLesson.id, draft);
      localStorage.removeItem(getDraftStorageKey(user.id, selectedLesson.id));
      setLastOutcome(outcome);
      await onRefresh();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Falha ao enviar respostas.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCompleteContentOnly = async () => {
    if (!selectedLesson) return;
    setSubmitting(true);
    setErrorMsg('');
    try {
      await dataService.markContentOnlyLessonComplete(user.id, selectedLesson.id);
      await onRefresh();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao concluir aula.');
    } finally {
      setSubmitting(false);
    }
  };

  // ==========================================================================
  // TELA 2: PLAYER DO CURSO E AULA SELECIONADA
  // ==========================================================================
  if (selectedCourse) {
    const courseMetrics = computeCourseMetrics(
      selectedCourse,
      user.id,
      snapshot.lessonProgress,
      snapshot.questionSubmissions
    );

    const currentLessonIndex = selectedLesson
      ? flatCourseLessons.findIndex((l) => l.id === selectedLesson.id)
      : -1;
    const nextLesson =
      currentLessonIndex >= 0 && currentLessonIndex + 1 < flatCourseLessons.length
        ? flatCourseLessons[currentLessonIndex + 1]
        : null;

    const lessonMetrics = selectedLesson
      ? computeLessonMetrics(
          selectedLesson,
          user.id,
          snapshot.lessonProgress,
          snapshot.questionSubmissions
        )
      : null;

    const parsedVideo = selectedLesson ? parseVideoUrl(selectedLesson.videoUrl) : null;

    return (
      <div className="mx-auto max-w-7xl px-4 sm:px-6 py-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
          <button
            onClick={() => {
              setSelectedCourseId(null);
              setSelectedLessonId(null);
            }}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-300 hover:border-slate-700 hover:text-white transition"
          >
            <ArrowLeft className="h-4 w-4" />
            Voltar para Meus Treinamentos
          </button>

          <div className="flex items-center gap-4 rounded-xl border border-slate-800 bg-slate-900/90 px-4 py-2">
            <div>
              <div className="text-[11px] text-slate-400">Progresso no Curso</div>
              <div className="text-xs font-semibold text-white">
                {courseMetrics.completedLessons}/{courseMetrics.totalLessons} aulas •{' '}
                {courseMetrics.completedQuestions}/{courseMetrics.totalQuestions} questões
              </div>
            </div>
            <div className="flex items-center gap-2.5">
              <div className="h-2 w-24 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-cyan-400 to-indigo-500 transition-all duration-300"
                  style={{ width: `${courseMetrics.percentage}%` }}
                />
              </div>
              <span className="font-mono text-xs font-bold text-cyan-400">
                {courseMetrics.percentage}%
              </span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Sidebar de Módulos e Aulas */}
          <aside className="lg:col-span-4 xl:col-span-3 space-y-4">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
              <h2 className="text-sm font-bold text-white leading-snug">{selectedCourse.title}</h2>
              <p className="mt-1 text-xs text-slate-400 line-clamp-2">
                {selectedCourse.description}
              </p>

              <div className="mt-4 space-y-4">
                {selectedCourse.modules.map((mod, mIdx) => {
                  const modMetrics = computeModuleMetrics(
                    mod,
                    user.id,
                    snapshot.lessonProgress,
                    snapshot.questionSubmissions
                  );
                  return (
                    <div
                      key={mod.id}
                      className="rounded-xl border border-slate-800/90 bg-slate-950/60 overflow-hidden"
                    >
                      <div className="border-b border-slate-800/80 px-3.5 py-2.5 flex items-center justify-between">
                        <div>
                          <div className="text-[10px] font-semibold uppercase tracking-wider text-cyan-400">
                            Módulo {mIdx + 1}
                          </div>
                          <div className="text-xs font-semibold text-slate-100">{mod.title}</div>
                        </div>
                        <span className="font-mono text-[11px] text-slate-400">
                          {modMetrics.percentage}%
                        </span>
                      </div>

                      <div className="divide-y divide-slate-800/50">
                        {mod.lessons.map((les, lIdx) => {
                          const lm = computeLessonMetrics(
                            les,
                            user.id,
                            snapshot.lessonProgress,
                            snapshot.questionSubmissions
                          );
                          const isCurrent = selectedLesson?.id === les.id;

                          return (
                            <button
                              key={les.id}
                              type="button"
                              onClick={() => setSelectedLessonId(les.id)}
                              className={`w-full px-3.5 py-3 text-left transition flex items-start gap-2.5 ${
                                isCurrent
                                  ? 'bg-cyan-500/10 border-l-2 border-cyan-400'
                                  : 'hover:bg-slate-900/80'
                              }`}
                            >
                              <div className="mt-0.5 shrink-0">
                                {lm.status === 'completed' ? (
                                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                                ) : lm.status === 'pending_review' ? (
                                  <Hourglass className="h-4 w-4 text-cyan-400" />
                                ) : lm.status === 'revision_requested' ? (
                                  <AlertTriangle className="h-4 w-4 text-amber-400" />
                                ) : (
                                  <PlayCircle
                                    className={`h-4 w-4 ${
                                      isCurrent ? 'text-cyan-400' : 'text-slate-500'
                                    }`}
                                  />
                                )}
                              </div>

                              <div className="min-w-0 flex-1">
                                <div
                                  className={`text-xs font-medium leading-snug ${
                                    isCurrent ? 'text-white' : 'text-slate-300'
                                  }`}
                                >
                                  {lIdx + 1}. {les.title}
                                </div>
                                <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-500">
                                  {lm.totalQuestions > 0 ? (
                                    <span>
                                      {lm.completedQuestions}/{lm.totalQuestions} ativ.
                                    </span>
                                  ) : (
                                    <span>Leitura/Vídeo</span>
                                  )}
                                  {lm.objectiveScore !== null && (
                                    <span className="font-mono text-slate-400">
                                      • Nota {lm.objectiveScore}%
                                    </span>
                                  )}
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </aside>

          {/* Painel Principal da Aula e Formulário Único de Atividades */}
          <section className="lg:col-span-8 xl:col-span-9 space-y-6">
            {!selectedLesson || !lessonMetrics ? (
              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-10 text-center text-sm text-slate-400">
                Este curso ainda não possui aulas cadastradas.
              </div>
            ) : (
              <>
                {/* Cabeçalho e Material de Estudo */}
                <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 sm:p-8 space-y-6">
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-5">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 mb-2">
                        {lessonMetrics.status === 'completed' && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Concluído
                          </span>
                        )}
                        {lessonMetrics.status === 'pending_review' && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-cyan-500/10 border border-cyan-500/30 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-300">
                            <Hourglass className="h-3.5 w-3.5" /> Avanço Liberado • Dissertativa em
                            avaliação
                          </span>
                        )}
                        {lessonMetrics.status === 'revision_requested' && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 border border-amber-500/30 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
                            <AlertTriangle className="h-3.5 w-3.5" /> Ajuste solicitado pelo Admin
                          </span>
                        )}
                        {selectedLesson.questions.some(
                          (q) => q.type === 'multiple_choice' || q.type === 'true_false'
                        ) && (
                          <span className="rounded-full bg-slate-800 px-2.5 py-0.5 font-mono text-[11px] text-slate-300">
                            Nota mínima objetiva: {selectedLesson.minPassingScore}%
                          </span>
                        )}
                      </div>
                      <h1 className="text-xl sm:text-2xl font-bold text-white">
                        {selectedLesson.title}
                      </h1>
                      {selectedLesson.summary && (
                        <p className="mt-1 text-sm text-slate-400">{selectedLesson.summary}</p>
                      )}
                    </div>

                    <div className="text-right">
                      <div className="text-[11px] text-slate-400">Progresso do Conteúdo</div>
                      <div className="font-mono text-lg font-bold text-cyan-400">
                        {lessonMetrics.percentage}%
                      </div>
                    </div>
                  </div>

                  {/* Player de Vídeo (se houver link) */}
                  {parsedVideo && (
                    <div className="space-y-2">
                      {parsedVideo.kind === 'iframe' ? (
                        <div className="aspect-video w-full overflow-hidden rounded-xl border border-slate-800 bg-black shadow-lg">
                          <iframe
                            src={parsedVideo.embedUrl}
                            title={selectedLesson.title}
                            className="h-full w-full"
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                            allowFullScreen
                          />
                        </div>
                      ) : parsedVideo.kind === 'video' ? (
                        <video
                          controls
                          src={parsedVideo.embedUrl}
                          className="aspect-video w-full rounded-xl border border-slate-800 bg-black"
                        />
                      ) : (
                        <a
                          href={parsedVideo.embedUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 rounded-xl border border-cyan-500/30 bg-cyan-950/20 px-4 py-3 text-sm font-medium text-cyan-300 hover:bg-cyan-950/40"
                        >
                          <PlayCircle className="h-5 w-5" />
                          Assistir vídeo externo ({parsedVideo.provider})
                          <ExternalLink className="h-4 w-4" />
                        </a>
                      )}
                    </div>
                  )}

                  {/* Texto Rico Formatado */}
                  {selectedLesson.contentMarkdown && (
                    <div className="prose-invert max-w-none">
                      <RichTextRenderer content={selectedLesson.contentMarkdown} />
                    </div>
                  )}

                  {/* Anexos e PDFs */}
                  {selectedLesson.attachments.length > 0 && (
                    <div className="pt-4 border-t border-slate-800">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">
                        Materiais e Documentos Anexos
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {selectedLesson.attachments.map((att) => (
                          <a
                            key={att.id}
                            href={att.fileUrl}
                            download={att.fileUrl.startsWith('data:') ? att.title : undefined}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 hover:border-cyan-500/40 hover:bg-slate-900 transition group"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="rounded-lg bg-indigo-500/10 p-2 text-indigo-400 border border-indigo-500/20">
                                <FileText className="h-4 w-4" />
                              </div>
                              <div className="min-w-0">
                                <div className="truncate text-xs font-semibold text-slate-200 group-hover:text-white">
                                  {att.title}
                                </div>
                                {att.fileSize && (
                                  <div className="text-[11px] text-slate-500">{att.fileSize}</div>
                                )}
                              </div>
                            </div>
                            <ExternalLink className="h-4 w-4 text-slate-500 group-hover:text-cyan-400 shrink-0 ml-2" />
                          </a>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Aula sem questões: botão direto de conclusão */}
                  {selectedLesson.questions.length === 0 && (
                    <div className="pt-4 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
                      <span className="text-xs text-slate-400">
                        Este conteúdo não possui questões avaliativas.
                      </span>
                      <div className="flex items-center gap-3">
                        {!lessonMetrics.unlockedCompleted ? (
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={handleCompleteContentOnly}
                            className="inline-flex items-center gap-2 rounded-xl bg-cyan-500 px-5 py-2.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400 transition"
                          >
                            <CheckCircle2 className="h-4 w-4" />
                            {submitting ? 'Salvando...' : 'Marcar Conteúdo como Concluído'}
                          </button>
                        ) : (
                          nextLesson && (
                            <button
                              type="button"
                              onClick={() => setSelectedLessonId(nextLesson.id)}
                              className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-5 py-2.5 text-xs font-semibold text-white hover:bg-indigo-400 transition"
                            >
                              Próximo Conteúdo
                              <ChevronRight className="h-4 w-4" />
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* FORMULÁRIO DE ENVIO ÚNICO DE QUESTÕES E ATIVIDADES DA AULA */}
                {selectedLesson.questions.length > 0 && (
                  <form
                    onSubmit={handleSubmitLessonBatch}
                    className="rounded-2xl border border-slate-800 bg-slate-900/85 p-6 sm:p-8 space-y-6"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
                      <div>
                        <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
                          <CheckSquare className="h-5 w-5 text-cyan-400" />
                          Atividades deste Conteúdo ({selectedLesson.questions.length})
                        </h2>
                        <p className="text-xs text-slate-400 mt-0.5">
                          Responda todas as questões abaixo e clique em{' '}
                          <strong className="text-slate-200">Enviar respostas</strong> ao final para
                          corrigir o lote e registrar seu progresso.
                        </p>
                      </div>

                      {lessonMetrics.attemptsCount > 0 && (
                        <div className="rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2 text-right">
                          <div className="text-[11px] text-slate-400">
                            Tentativas: {lessonMetrics.attemptsCount}
                          </div>
                          {lessonMetrics.objectiveScore !== null && (
                            <div
                              className={`font-mono text-xs font-bold ${
                                lessonMetrics.objectivePassed
                                  ? 'text-emerald-400'
                                  : 'text-amber-400'
                              }`}
                            >
                              Nota Objetiva: {lessonMetrics.objectiveScore}% (mín.{' '}
                              {selectedLesson.minPassingScore}%)
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Resultado do último envio do lote */}
                    {lastOutcome && (
                      <div
                        className={`rounded-xl border p-4 text-xs space-y-2 ${
                          lastOutcome.objectivePassed
                            ? 'border-emerald-500/30 bg-emerald-950/25 text-emerald-200'
                            : 'border-amber-500/30 bg-amber-950/25 text-amber-200'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="font-semibold text-sm">
                            {lastOutcome.objectivePassed
                              ? lastOutcome.essayPending > 0
                                ? 'Respostas enviadas! Nota objetiva atingida e atividade dissertativa encaminhada para avaliação.'
                                : 'Parabéns! Conteúdo aprovado e 100% concluído.'
                              : `Nota objetiva insuficiente (${lastOutcome.objectiveScore}% de no mínimo ${lastOutcome.minPassingScore}%). Revise as questões sinalizadas e envie novamente.`}
                          </div>
                          {lastOutcome.objectivePassed && nextLesson && (
                            <button
                              type="button"
                              onClick={() => setSelectedLessonId(nextLesson.id)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                            >
                              Ir para Próxima Aula
                              <ChevronRight className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Lista de Questões */}
                    <div className="space-y-5">
                      {selectedLesson.questions.map((q, qIdx) => {
                        const prevSub = snapshot.questionSubmissions.find(
                          (s) => s.userId === user.id && s.questionId === q.id
                        );
                        const ans = draft[q.id] || {};

                        return (
                          <div
                            key={q.id}
                            className="rounded-xl border border-slate-800 bg-slate-950/70 p-5 space-y-4"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-slate-800 font-mono text-xs font-bold text-cyan-400">
                                  {qIdx + 1}
                                </span>
                                <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                                  {q.type === 'multiple_choice'
                                    ? 'Múltipla Escolha'
                                    : q.type === 'true_false'
                                      ? 'Verdadeiro ou Falso'
                                      : 'Atividade Dissertativa / Prática'}
                                </span>
                              </div>

                              {/* Status individual da questão */}
                              {prevSub && (
                                <div>
                                  {(q.type === 'multiple_choice' || q.type === 'true_false') &&
                                    (prevSub.isCorrect ? (
                                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                                        <CheckCircle2 className="h-3 w-3" /> Correta
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/10 border border-rose-500/30 px-2.5 py-0.5 text-[11px] font-semibold text-rose-300">
                                        <XCircle className="h-3 w-3" /> Incorreta — tente novamente
                                      </span>
                                    ))}

                                  {q.type === 'essay' && prevSub.reviewStatus === 'pending_review' && (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-cyan-500/10 border border-cyan-500/30 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-300">
                                      <Hourglass className="h-3 w-3" /> Em avaliação pelo Admin
                                    </span>
                                  )}
                                  {q.type === 'essay' && prevSub.reviewStatus === 'approved' && (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                                      <CheckCircle2 className="h-3 w-3" /> Aprovada pelo Admin
                                    </span>
                                  )}
                                  {q.type === 'essay' &&
                                    prevSub.reviewStatus === 'revision_requested' && (
                                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 border border-amber-500/30 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
                                        <AlertTriangle className="h-3 w-3" /> Ajuste solicitado
                                      </span>
                                    )}
                                </div>
                              )}
                            </div>

                            <p className="text-sm font-medium text-slate-100 leading-relaxed whitespace-pre-line">
                              {q.prompt}
                            </p>

                            {/* Opções Objetivas */}
                            {(q.type === 'multiple_choice' || q.type === 'true_false') && (
                              <div className="space-y-2 pt-1">
                                {q.options.map((opt) => {
                                  const checked = ans.selectedOption === opt.id;
                                  return (
                                    <label
                                      key={opt.id}
                                      className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-sm transition ${
                                        checked
                                          ? 'border-cyan-500 bg-cyan-500/10 text-white'
                                          : 'border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-700'
                                      }`}
                                    >
                                      <input
                                        type="radio"
                                        name={`question-${q.id}`}
                                        value={opt.id}
                                        checked={checked}
                                        onChange={() =>
                                          updateDraftItem(q.id, { selectedOption: opt.id })
                                        }
                                        className="mt-1 accent-cyan-400"
                                      />
                                      <span className="leading-snug">
                                        {q.type === 'multiple_choice' && (
                                          <strong className="mr-1.5 font-mono text-xs text-cyan-400">
                                            {opt.id})
                                          </strong>
                                        )}
                                        {opt.text}
                                      </span>
                                    </label>
                                  );
                                })}
                              </div>
                            )}

                            {/* Campo Dissertativo + Upload Prático */}
                            {q.type === 'essay' && (
                              <div className="space-y-3">
                                {prevSub?.adminFeedback && (
                                  <div
                                    className={`rounded-xl border p-3.5 text-xs ${
                                      prevSub.reviewStatus === 'revision_requested'
                                        ? 'border-amber-500/40 bg-amber-950/30 text-amber-200'
                                        : 'border-emerald-500/30 bg-emerald-950/20 text-emerald-200'
                                    }`}
                                  >
                                    <div className="font-semibold mb-1">
                                      Comentário do Administrador:
                                    </div>
                                    <p className="whitespace-pre-line">{prevSub.adminFeedback}</p>
                                  </div>
                                )}

                                <textarea
                                  rows={4}
                                  value={ans.essayText || ''}
                                  onChange={(e) =>
                                    updateDraftItem(q.id, { essayText: e.target.value })
                                  }
                                  placeholder="Digite sua resposta detalhada aqui..."
                                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-3 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                                />

                                {q.allowFileUpload && (
                                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-slate-700 bg-slate-900/50 px-4 py-3">
                                    <div className="text-xs text-slate-300">
                                      {ans.fileName ? (
                                        <span className="text-cyan-300 font-medium">
                                          Arquivo anexado: {ans.fileName}
                                        </span>
                                      ) : (
                                        <span className="text-slate-400">
                                          Opcional: anexe evidência, planilha, imagem ou PDF desta
                                          atividade
                                        </span>
                                      )}
                                    </div>

                                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700">
                                      <Upload className="h-3.5 w-3.5 text-cyan-400" />
                                      {uploadingQuestionId === q.id
                                        ? 'Enviando...'
                                        : ans.fileName
                                          ? 'Trocar arquivo'
                                          : 'Anexar arquivo'}
                                      <input
                                        type="file"
                                        className="hidden"
                                        onChange={(e) => {
                                          const f = e.target.files?.[0];
                                          if (f) handleFileUpload(q.id, f);
                                        }}
                                      />
                                    </label>
                                  </div>
                                )}
                              </div>
                            )}

                            {/* Explicação exibida apenas quando o aluno já acertou a questão */}
                            {prevSub?.isCorrect && q.explanation && (
                              <div className="rounded-xl border border-emerald-500/20 bg-emerald-950/20 px-3.5 py-2.5 text-xs text-emerald-200/90">
                                <strong className="text-emerald-300">Explicação: </strong>
                                {q.explanation}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {errorMsg && (
                      <div className="rounded-xl border border-rose-500/30 bg-rose-950/30 p-3.5 text-xs text-rose-200">
                        {errorMsg}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-800">
                      <span className="text-xs text-slate-500">
                        Rascunho salvo automaticamente neste dispositivo enquanto você preenche.
                      </span>

                      <div className="flex items-center gap-3">
                        <button
                          type="submit"
                          disabled={submitting}
                          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-500 px-6 py-3 text-sm font-semibold text-slate-950 hover:from-cyan-400 hover:to-indigo-400 transition disabled:opacity-50"
                        >
                          {lessonMetrics.attemptsCount > 0 ? (
                            <>
                              <RotateCcw className="h-4 w-4" />
                              {submitting ? 'Corrigindo lote...' : 'Reenviar Respostas da Aula'}
                            </>
                          ) : (
                            <>
                              <Send className="h-4 w-4" />
                              {submitting ? 'Enviando respostas...' : 'Enviar Respostas'}
                            </>
                          )}
                        </button>

                        {lessonMetrics.unlockedCompleted && nextLesson && (
                          <button
                            type="button"
                            onClick={() => setSelectedLessonId(nextLesson.id)}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-xs font-semibold text-white hover:bg-slate-700 transition"
                          >
                            Próxima Aula
                            <ChevronRight className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </form>
                )}
              </>
            )}
          </section>
        </div>
      </div>
    );
  }

  // ==========================================================================
  // TELA 1: PAINEL DE TREINAMENTOS DO FUNCIONÁRIO
  // ==========================================================================
  const filteredCourses = availableCourses.filter((c) => {
    const matchesText =
      c.title.toLowerCase().includes(search.toLowerCase()) ||
      c.category.toLowerCase().includes(search.toLowerCase()) ||
      c.description.toLowerCase().includes(search.toLowerCase());
    if (!matchesText) return false;

    const m = computeCourseMetrics(
      c,
      user.id,
      snapshot.lessonProgress,
      snapshot.questionSubmissions
    );
    if (statusFilter === 'completed') return m.percentage === 100 && m.revisionsRequested === 0;
    if (statusFilter === 'in_progress') return m.percentage > 0 && m.percentage < 100;
    if (statusFilter === 'revision') return m.revisionsRequested > 0;
    return true;
  });

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 py-8 space-y-8">
      {/* Resumo de Progresso do Funcionário */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
          <div className="text-xs text-slate-400">Progresso Geral nos Treinamentos</div>
          <div className="mt-2 flex items-end justify-between">
            <span className="font-mono text-3xl font-bold text-cyan-400">
              {globalStats.overallPct}%
            </span>
            <span className="text-xs text-slate-400">
              Setor: <strong className="text-slate-200">{userDept?.name || 'Geral'}</strong>
            </span>
          </div>
          <div className="mt-3 h-2 w-full rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-cyan-400 to-indigo-500 transition-all duration-300"
              style={{ width: `${globalStats.overallPct}%` }}
            />
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
          <div className="text-xs text-slate-400">Conteúdos / Aulas Concluídas</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-bold text-white">
              {globalStats.completedLessons}
            </span>
            <span className="font-mono text-sm text-slate-500">/ {globalStats.totalLessons}</span>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Em {availableCourses.length} cursos disponíveis para seu perfil
          </p>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
          <div className="text-xs text-slate-400">Questões & Atividades Realizadas</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-bold text-indigo-400">
              {globalStats.completedQuestions}
            </span>
            <span className="font-mono text-sm text-slate-500">
              / {globalStats.totalQuestions}
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Contabilizadas a cada lote enviado e aprovado
          </p>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
          <div className="text-xs text-slate-400">Avaliações Dissertativas</div>
          <div className="mt-2 flex items-center gap-4">
            <div>
              <span className="font-mono text-2xl font-bold text-cyan-300">
                {globalStats.pendingReviews}
              </span>
              <span className="block text-[11px] text-slate-500">Em análise</span>
            </div>
            <div className="h-8 w-px bg-slate-800" />
            <div>
              <span
                className={`font-mono text-2xl font-bold ${
                  globalStats.revisions > 0 ? 'text-amber-400' : 'text-slate-400'
                }`}
              >
                {globalStats.revisions}
              </span>
              <span className="block text-[11px] text-slate-500">Pedem ajuste</span>
            </div>
          </div>
        </div>
      </div>

      {/* Alertas de Ajuste Solicitado pelo Gestor */}
      {revisionAlerts.length > 0 && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-950/20 p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-amber-300">
            <AlertTriangle className="h-4 w-4" />
            O Administrador solicitou ajustes em {revisionAlerts.length} atividade(s):
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {revisionAlerts.map((al) => (
              <button
                key={al.submission.id}
                onClick={() => openCourse(al.course, al.lesson.id)}
                className="flex items-center justify-between rounded-xl border border-amber-500/20 bg-slate-950/70 p-3.5 text-left hover:border-amber-400 transition"
              >
                <div className="min-w-0 pr-3">
                  <div className="text-xs font-semibold text-white truncate">
                    {al.course.title} • {al.lesson.title}
                  </div>
                  {al.submission.adminFeedback && (
                    <div className="mt-0.5 text-xs text-amber-200/80 truncate">
                      Feedback: "{al.submission.adminFeedback}"
                    </div>
                  )}
                </div>
                <span className="shrink-0 text-xs font-semibold text-amber-400">Revisar →</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Filtros e Busca */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'all', label: 'Todos os Cursos' },
              { id: 'in_progress', label: 'Em Andamento' },
              { id: 'completed', label: 'Concluídos' },
              { id: 'revision', label: 'Ajuste Solicitado' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              onClick={() => setStatusFilter(f.id)}
              className={`rounded-xl px-3.5 py-2 text-xs font-medium transition ${
                statusFilter === f.id
                  ? 'bg-cyan-500 text-slate-950 font-semibold'
                  : 'border border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="h-4 w-4 text-slate-500 absolute left-3.5 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar treinamento..."
            className="w-full rounded-xl border border-slate-800 bg-slate-900 pl-9 pr-3.5 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Grid de Cursos */}
      {filteredCourses.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-12 text-center text-sm text-slate-400">
          Nenhum treinamento encontrado para este filtro.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredCourses.map((course) => {
            const m = computeCourseMetrics(
              course,
              user.id,
              snapshot.lessonProgress,
              snapshot.questionSubmissions
            );
            const targetDeptNames = course.isGeneral
              ? ['Toda a Empresa']
              : course.departmentIds
                  .map((id) => snapshot.departments.find((d) => d.id === id)?.name)
                  .filter(Boolean);

            return (
              <div
                key={course.id}
                className="group flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900/80 p-6 hover:border-cyan-500/40 transition shadow-lg"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <span className="rounded-lg bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-cyan-300">
                      {course.category}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                      <Clock className="h-3.5 w-3.5" />
                      {course.estimatedMinutes} min
                    </span>
                  </div>

                  <h3 className="text-base font-bold text-white group-hover:text-cyan-300 transition">
                    {course.title}
                  </h3>
                  <p className="mt-2 text-xs text-slate-400 leading-relaxed line-clamp-3">
                    {course.description}
                  </p>

                  <div className="mt-4 flex flex-wrap gap-1.5">
                    {targetDeptNames.map((name, i) => (
                      <span
                        key={i}
                        className="rounded-md border border-slate-800 bg-slate-950 px-2 py-0.5 text-[10px] text-slate-400"
                      >
                        {name}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="mt-6 pt-4 border-t border-slate-800/80 space-y-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400">
                        {m.completedLessons}/{m.totalLessons} aulas • {m.completedQuestions}/
                        {m.totalQuestions} questões
                      </span>
                      <span className="font-mono font-bold text-cyan-400">{m.percentage}%</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-cyan-400 to-indigo-500 transition-all duration-300"
                        style={{ width: `${m.percentage}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <div className="text-[11px] text-slate-400">
                      {m.revisionsRequested > 0 ? (
                        <span className="text-amber-400 font-medium">
                          • {m.revisionsRequested} ajuste(s) pendente(s)
                        </span>
                      ) : m.pendingReviews > 0 ? (
                        <span className="text-cyan-300">
                          • {m.pendingReviews} aguardando avaliação
                        </span>
                      ) : m.averageObjectiveScore !== null ? (
                        <span>
                          Média objetiva:{' '}
                          <strong className="font-mono text-slate-200">
                            {m.averageObjectiveScore}%
                          </strong>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1">
                          <Layers className="h-3.5 w-3.5" /> {course.modules.length} módulo(s)
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => openCourse(course)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-4 py-2 text-xs font-semibold text-white group-hover:bg-cyan-500 group-hover:text-slate-950 transition"
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                      {m.percentage === 0
                        ? 'Iniciar'
                        : m.percentage === 100
                          ? 'Revisar'
                          : 'Continuar'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
