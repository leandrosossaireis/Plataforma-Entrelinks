import React, { useState } from 'react';
import {
  Plus,
  Trash2,
  Edit3,
  BookOpen,
  Layers,
  FileText,
  Video,
  CheckSquare,
  Upload,
  Save,
  X,
  ChevronRight,
} from 'lucide-react';
import {
  AppSnapshot,
  Course,
  CourseModule,
  Lesson,
  Question,
  QuestionOption,
  QuestionType,
} from '../types/domain';
import { dataService } from '../services/dataService';

interface AdminCourseEditorProps {
  snapshot: AppSnapshot;
  onRefresh: () => Promise<void>;
}

export const AdminCourseEditor: React.FC<AdminCourseEditorProps> = ({
  snapshot,
  onRefresh,
}) => {
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(
    snapshot.courses[0]?.id || null
  );
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');

  // Modal: Curso
  const [courseModalOpen, setCourseModalOpen] = useState(false);
  const [courseForm, setCourseForm] = useState<{
    id?: string;
    title: string;
    description: string;
    category: string;
    isGeneral: boolean;
    departmentIds: string[];
    published: boolean;
    estimatedMinutes: number;
  }>({
    title: '',
    description: '',
    category: 'Treinamento Interno',
    isGeneral: true,
    departmentIds: [],
    published: true,
    estimatedMinutes: 30,
  });

  // Modal: Módulo
  const [moduleModalOpen, setModuleModalOpen] = useState(false);
  const [moduleForm, setModuleForm] = useState<{
    id?: string;
    courseId: string;
    title: string;
    description: string;
    position: number;
  }>({
    courseId: '',
    title: '',
    description: '',
    position: 1,
  });

  // Modal: Aula / Conteúdo
  const [lessonModalOpen, setLessonModalOpen] = useState(false);
  const [lessonForm, setLessonForm] = useState<{
    id?: string;
    moduleId: string;
    title: string;
    summary: string;
    contentMarkdown: string;
    videoUrl: string;
    minPassingScore: number;
    position: number;
  }>({
    moduleId: '',
    title: '',
    summary: '',
    contentMarkdown: '',
    videoUrl: '',
    minPassingScore: 70,
    position: 1,
  });

  // Modal: Anexo PDF/Link
  const [attTitle, setAttTitle] = useState('');
  const [attUrl, setAttUrl] = useState('');
  const [attFile, setAttFile] = useState<File | undefined>(undefined);

  // Modal: Questão / Atividade
  const [questionModalOpen, setQuestionModalOpen] = useState(false);
  const [questionForm, setQuestionForm] = useState<{
    id?: string;
    lessonId: string;
    type: QuestionType;
    prompt: string;
    options: QuestionOption[];
    correctOption: string;
    explanation: string;
    allowFileUpload: boolean;
    position: number;
  }>({
    lessonId: '',
    type: 'multiple_choice',
    prompt: '',
    options: [
      { id: 'A', text: '' },
      { id: 'B', text: '' },
      { id: 'C', text: '' },
      { id: 'D', text: '' },
    ],
    correctOption: 'A',
    explanation: '',
    allowFileUpload: false,
    position: 1,
  });

  const selectedCourse: Course | null =
    snapshot.courses.find((c) => c.id === selectedCourseId) || snapshot.courses[0] || null;

  const selectedLesson: Lesson | null = selectedCourse
    ? selectedCourse.modules
        .flatMap((m) => m.lessons)
        .find((l) => l.id === selectedLessonId) ||
      selectedCourse.modules[0]?.lessons[0] ||
      null
    : null;

  const notify = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(''), 3500);
  };

  // Handlers de Curso
  const openNewCourse = () => {
    setCourseForm({
      title: '',
      description: '',
      category: 'Treinamento Interno',
      isGeneral: true,
      departmentIds: [],
      published: true,
      estimatedMinutes: 30,
    });
    setCourseModalOpen(true);
  };

  const openEditCourse = (c: Course) => {
    setCourseForm({
      id: c.id,
      title: c.title,
      description: c.description,
      category: c.category,
      isGeneral: c.isGeneral,
      departmentIds: [...c.departmentIds],
      published: c.published,
      estimatedMinutes: c.estimatedMinutes,
    });
    setCourseModalOpen(true);
  };

  const handleSaveCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!courseForm.isGeneral && courseForm.departmentIds.length === 0) {
      alert('Selecione pelo menos um setor ou marque o curso como Geral para toda a empresa.');
      return;
    }
    setBusy(true);
    try {
      const id = await dataService.saveCourse(courseForm);
      await onRefresh();
      setSelectedCourseId(id);
      setCourseModalOpen(false);
      notify('Curso salvo com sucesso.');
    } catch (err: any) {
      alert(err?.message || 'Erro ao salvar curso.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCourse = async (c: Course) => {
    if (!confirm(`Excluir o curso "${c.title}" e todas as suas aulas/questões?`)) return;
    setBusy(true);
    try {
      await dataService.deleteCourse(c.id);
      await onRefresh();
      setSelectedCourseId(null);
      notify('Curso removido.');
    } catch (err: any) {
      alert(err?.message || 'Erro ao excluir curso.');
    } finally {
      setBusy(false);
    }
  };

  // Handlers de Módulo
  const openNewModule = (c: Course) => {
    setModuleForm({
      courseId: c.id,
      title: '',
      description: '',
      position: c.modules.length + 1,
    });
    setModuleModalOpen(true);
  };

  const openEditModule = (m: CourseModule) => {
    setModuleForm({
      id: m.id,
      courseId: m.courseId,
      title: m.title,
      description: m.description,
      position: m.position,
    });
    setModuleModalOpen(true);
  };

  const handleSaveModule = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await dataService.saveModule(moduleForm);
      await onRefresh();
      setModuleModalOpen(false);
      notify('Módulo salvo.');
    } catch (err: any) {
      alert(err?.message || 'Erro ao salvar módulo.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteModule = async (m: CourseModule) => {
    if (!confirm(`Excluir o módulo "${m.title}" e suas aulas?`)) return;
    setBusy(true);
    try {
      await dataService.deleteModule(m.id);
      await onRefresh();
      notify('Módulo removido.');
    } catch (err: any) {
      alert(err?.message || 'Erro ao excluir módulo.');
    } finally {
      setBusy(false);
    }
  };

  // Handlers de Aula / Conteúdo
  const openNewLesson = (mod: CourseModule) => {
    setLessonForm({
      moduleId: mod.id,
      title: '',
      summary: '',
      contentMarkdown: '',
      videoUrl: '',
      minPassingScore: 70,
      position: mod.lessons.length + 1,
    });
    setLessonModalOpen(true);
  };

  const openEditLesson = (l: Lesson) => {
    setLessonForm({
      id: l.id,
      moduleId: l.moduleId,
      title: l.title,
      summary: l.summary,
      contentMarkdown: l.contentMarkdown,
      videoUrl: l.videoUrl,
      minPassingScore: l.minPassingScore,
      position: l.position,
    });
    setLessonModalOpen(true);
  };

  const handleSaveLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const id = await dataService.saveLesson(lessonForm);
      await onRefresh();
      setSelectedLessonId(id);
      setLessonModalOpen(false);
      notify('Conteúdo/aula salvo.');
    } catch (err: any) {
      alert(err?.message || 'Erro ao salvar aula.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteLesson = async (l: Lesson) => {
    if (!confirm(`Excluir o conteúdo "${l.title}" e todas as suas questões?`)) return;
    setBusy(true);
    try {
      await dataService.deleteLesson(l.id);
      await onRefresh();
      if (selectedLessonId === l.id) setSelectedLessonId(null);
      notify('Conteúdo excluído.');
    } catch (err: any) {
      alert(err?.message || 'Erro ao excluir aula.');
    } finally {
      setBusy(false);
    }
  };

  // Handlers de Anexos
  const handleAddAttachment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLesson) return;
    setBusy(true);
    try {
      await dataService.addLessonAttachment({
        lessonId: selectedLesson.id,
        title: attTitle,
        file: attFile,
        externalUrl: attUrl,
      });
      setAttTitle('');
      setAttUrl('');
      setAttFile(undefined);
      await onRefresh();
      notify('Material anexado à aula.');
    } catch (err: any) {
      alert(err?.message || 'Erro ao anexar material.');
    } finally {
      setBusy(false);
    }
  };

  // Handlers de Questão / Atividade
  const openNewQuestion = (lesson: Lesson) => {
    setQuestionForm({
      lessonId: lesson.id,
      type: 'multiple_choice',
      prompt: '',
      options: [
        { id: 'A', text: '' },
        { id: 'B', text: '' },
        { id: 'C', text: '' },
        { id: 'D', text: '' },
      ],
      correctOption: 'A',
      explanation: '',
      allowFileUpload: false,
      position: lesson.questions.length + 1,
    });
    setQuestionModalOpen(true);
  };

  const openEditQuestion = (q: Question) => {
    setQuestionForm({
      id: q.id,
      lessonId: q.lessonId,
      type: q.type,
      prompt: q.prompt,
      options:
        q.type === 'multiple_choice' && q.options.length > 0
          ? q.options.map((o) => ({ ...o }))
          : [
              { id: 'A', text: '' },
              { id: 'B', text: '' },
              { id: 'C', text: '' },
            ],
      correctOption: q.correctOption || (q.type === 'true_false' ? 'true' : 'A'),
      explanation: q.explanation,
      allowFileUpload: q.allowFileUpload,
      position: q.position,
    });
    setQuestionModalOpen(true);
  };

  const handleSaveQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (questionForm.type === 'multiple_choice') {
      const validOpts = questionForm.options.filter((o) => o.text.trim() !== '');
      if (validOpts.length < 2) {
        alert('Preencha pelo menos 2 alternativas para a questão de múltipla escolha.');
        return;
      }
      if (!validOpts.some((o) => o.id === questionForm.correctOption)) {
        alert('Marque uma alternativa preenchida como correta.');
        return;
      }
    }

    setBusy(true);
    try {
      const cleanOptions =
        questionForm.type === 'multiple_choice'
          ? questionForm.options.filter((o) => o.text.trim() !== '')
          : questionForm.options;

      await dataService.saveQuestion({
        ...questionForm,
        options: cleanOptions,
      });
      await onRefresh();
      setQuestionModalOpen(false);
      notify('Questão/atividade salva.');
    } catch (err: any) {
      alert(err?.message || 'Erro ao salvar questão.');
    } finally {
      setBusy(false);
    }
  };

  const addOptionRow = () => {
    const letters = 'ABCDEFGH';
    const nextId = letters[questionForm.options.length] || `OPT${questionForm.options.length + 1}`;
    setQuestionForm((prev) => ({
      ...prev,
      options: [...prev.options, { id: nextId, text: '' }],
    }));
  };

  return (
    <div className="space-y-6">
      {feedback && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/30 px-4 py-2.5 text-xs font-medium text-emerald-200">
          {feedback}
        </div>
      )}

      {/* Barra superior de Cursos */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {snapshot.courses.map((c) => (
            <button
              key={c.id}
              onClick={() => {
                setSelectedCourseId(c.id);
                setSelectedLessonId(c.modules[0]?.lessons[0]?.id || null);
              }}
              className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                selectedCourse?.id === c.id
                  ? 'border-cyan-500 bg-cyan-500/15 text-white'
                  : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-white'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5 text-cyan-400" />
              {c.title}
              {!c.published && (
                <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-300">
                  Rascunho
                </span>
              )}
            </button>
          ))}
        </div>

        <button
          onClick={openNewCourse}
          className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 transition"
        >
          <Plus className="h-4 w-4" />
          Novo Curso
        </button>
      </div>

      {!selectedCourse ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-12 text-center text-sm text-slate-400">
          Nenhum curso cadastrado. Clique em <strong>Novo Curso</strong> para iniciar.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Coluna Esquerda: Estrutura Curso -> Módulos -> Aulas */}
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5 space-y-4">
              <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-medium text-cyan-300">
                      {selectedCourse.category}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {selectedCourse.isGeneral
                        ? 'Geral (Toda a empresa)'
                        : `${selectedCourse.departmentIds.length} setor(es)`}
                    </span>
                  </div>
                  <h3 className="mt-1.5 text-base font-bold text-white">{selectedCourse.title}</h3>
                  <p className="mt-1 text-xs text-slate-400">{selectedCourse.description}</p>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() => openEditCourse(selectedCourse)}
                    className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
                    title="Editar Curso"
                  >
                    <Edit3 className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => handleDeleteCourse(selectedCourse)}
                    className="rounded-lg p-2 text-slate-400 hover:bg-rose-950/50 hover:text-rose-400"
                    title="Excluir Curso"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Módulos e Conteúdos
                </span>
                <button
                  onClick={() => openNewModule(selectedCourse)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
                >
                  <Plus className="h-3.5 w-3.5 text-cyan-400" />
                  Adicionar Módulo
                </button>
              </div>

              {selectedCourse.modules.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-800 p-6 text-center text-xs text-slate-500">
                  Adicione o primeiro módulo deste curso.
                </div>
              ) : (
                <div className="space-y-3">
                  {selectedCourse.modules.map((mod, mIdx) => (
                    <div
                      key={mod.id}
                      className="rounded-xl border border-slate-800 bg-slate-950/70 overflow-hidden"
                    >
                      <div className="flex items-center justify-between bg-slate-900/90 px-3.5 py-2.5 border-b border-slate-800">
                        <div className="flex items-center gap-2 min-w-0">
                          <Layers className="h-3.5 w-3.5 text-indigo-400 shrink-0" />
                          <span className="text-xs font-semibold text-white truncate">
                            {mIdx + 1}. {mod.title}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={() => openNewLesson(mod)}
                            className="rounded px-2 py-1 text-[11px] font-medium text-cyan-400 hover:bg-slate-800"
                          >
                            + Aula
                          </button>
                          <button
                            onClick={() => openEditModule(mod)}
                            className="rounded p-1 text-slate-400 hover:text-white"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() => handleDeleteModule(mod)}
                            className="rounded p-1 text-slate-500 hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="divide-y divide-slate-800/50">
                        {mod.lessons.length === 0 ? (
                          <div className="px-3.5 py-3 text-[11px] text-slate-500">
                            Nenhuma aula neste módulo. Clique em "+ Aula".
                          </div>
                        ) : (
                          mod.lessons.map((les, lIdx) => {
                            const active = selectedLesson?.id === les.id;
                            return (
                              <div
                                key={les.id}
                                onClick={() => setSelectedLessonId(les.id)}
                                className={`flex cursor-pointer items-center justify-between px-3.5 py-2.5 text-xs transition ${
                                  active
                                    ? 'bg-cyan-500/10 text-white border-l-2 border-cyan-400'
                                    : 'text-slate-300 hover:bg-slate-900/60'
                                }`}
                              >
                                <div className="min-w-0 pr-2">
                                  <div className="font-medium truncate">
                                    {lIdx + 1}. {les.title}
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    {les.questions.length} questão(ões) • Mín.{' '}
                                    {les.minPassingScore}%
                                  </div>
                                </div>
                                <ChevronRight className="h-4 w-4 text-slate-500 shrink-0" />
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Coluna Direita: Detalhes da Aula, Anexos e Questões */}
          <div className="lg:col-span-7 space-y-5">
            {!selectedLesson ? (
              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-12 text-center text-sm text-slate-400">
                Selecione ou crie uma aula à esquerda para editar o material, anexos e questões.
              </div>
            ) : (
              <>
                {/* Resumo da Aula Selecionada */}
                <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
                    <div>
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-cyan-400">
                        Conteúdo / Aula Selecionada
                      </span>
                      <h3 className="text-lg font-bold text-white mt-0.5">
                        {selectedLesson.title}
                      </h3>
                      {selectedLesson.summary && (
                        <p className="text-xs text-slate-400 mt-1">{selectedLesson.summary}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => openEditLesson(selectedLesson)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700"
                      >
                        <Edit3 className="h-3.5 w-3.5 text-cyan-400" />
                        Editar Texto & Vídeo
                      </button>
                      <button
                        onClick={() => handleDeleteLesson(selectedLesson)}
                        className="rounded-xl border border-slate-800 p-2 text-slate-400 hover:border-rose-500/40 hover:text-rose-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-3 text-xs text-slate-400">
                    <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-950 px-3 py-1.5 border border-slate-800">
                      <Video className="h-3.5 w-3.5 text-cyan-400" />
                      {selectedLesson.videoUrl ? 'Vídeo configurado' : 'Sem vídeo'}
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-950 px-3 py-1.5 border border-slate-800">
                      Nota mínima objetiva:{' '}
                      <strong className="text-white">{selectedLesson.minPassingScore}%</strong>
                    </span>
                  </div>

                  {/* Gestão de Anexos / PDFs */}
                  <div className="pt-3 border-t border-slate-800 space-y-3">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      PDFs e Materiais Anexos ({selectedLesson.attachments.length})
                    </h4>

                    {selectedLesson.attachments.length > 0 && (
                      <div className="space-y-2">
                        {selectedLesson.attachments.map((att) => (
                          <div
                            key={att.id}
                            className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2 text-xs"
                          >
                            <div className="flex items-center gap-2 truncate">
                              <FileText className="h-4 w-4 text-indigo-400 shrink-0" />
                              <span className="text-slate-200 truncate">{att.title}</span>
                              {att.fileSize && (
                                <span className="text-slate-500">({att.fileSize})</span>
                              )}
                            </div>
                            <button
                              onClick={async () => {
                                await dataService.deleteLessonAttachment(att.id);
                                await onRefresh();
                              }}
                              className="text-slate-500 hover:text-rose-400 ml-2"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    <form
                      onSubmit={handleAddAttachment}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-1"
                    >
                      <input
                        type="text"
                        value={attTitle}
                        onChange={(e) => setAttTitle(e.target.value)}
                        placeholder="Título do PDF / documento"
                        className="sm:col-span-4 rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                      />
                      <input
                        type="url"
                        value={attUrl}
                        onChange={(e) => setAttUrl(e.target.value)}
                        placeholder="Link externo (opcional) ou envie PDF →"
                        className="sm:col-span-4 rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                      />
                      <label className="sm:col-span-2 inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-slate-700 bg-slate-800 px-2.5 py-2 text-xs text-slate-200 hover:bg-slate-700 truncate">
                        <Upload className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                        <span className="truncate">{attFile ? attFile.name : 'Arquivo'}</span>
                        <input
                          type="file"
                          className="hidden"
                          onChange={(e) => setAttFile(e.target.files?.[0])}
                        />
                      </label>
                      <button
                        type="submit"
                        disabled={busy}
                        className="sm:col-span-2 rounded-xl bg-slate-800 border border-cyan-500/30 px-3 py-2 text-xs font-semibold text-cyan-300 hover:bg-cyan-500 hover:text-slate-950 transition"
                      >
                        Anexar
                      </button>
                    </form>
                  </div>
                </div>

                {/* Gestão de Questões e Atividades da Aula */}
                <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-sm font-bold text-white flex items-center gap-2">
                        <CheckSquare className="h-4 w-4 text-cyan-400" />
                        Questões e Atividades ({selectedLesson.questions.length})
                      </h4>
                      <p className="text-xs text-slate-400">
                        Apresentadas ao funcionário no formulário único desta aula.
                      </p>
                    </div>
                    <button
                      onClick={() => openNewQuestion(selectedLesson)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 transition"
                    >
                      <Plus className="h-4 w-4" />
                      Nova Questão
                    </button>
                  </div>

                  {selectedLesson.questions.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-800 p-8 text-center text-xs text-slate-500">
                      Nenhuma questão cadastrada para esta aula.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {selectedLesson.questions.map((q, idx) => (
                        <div
                          key={q.id}
                          className="rounded-xl border border-slate-800 bg-slate-950/75 p-4 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-center gap-2">
                              <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-xs font-bold text-cyan-400">
                                #{idx + 1}
                              </span>
                              <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                                {q.type === 'multiple_choice'
                                  ? 'Múltipla Escolha'
                                  : q.type === 'true_false'
                                    ? 'Verdadeiro / Falso'
                                    : 'Dissertativa / Prática'}
                              </span>
                              {q.type === 'essay' && q.allowFileUpload && (
                                <span className="rounded bg-indigo-500/15 px-2 py-0.5 text-[10px] text-indigo-300">
                                  Aceita upload
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => openEditQuestion(q)}
                                className="rounded p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                onClick={async () => {
                                  if (!confirm('Excluir esta questão?')) return;
                                  await dataService.deleteQuestion(q.id);
                                  await onRefresh();
                                }}
                                className="rounded p-1.5 text-slate-500 hover:bg-rose-950/40 hover:text-rose-400"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          <p className="text-xs sm:text-sm text-slate-200">{q.prompt}</p>

                          {(q.type === 'multiple_choice' || q.type === 'true_false') && (
                            <div className="text-[11px] text-emerald-400 font-mono">
                              Gabarito correto:{' '}
                              {q.type === 'true_false'
                                ? q.correctOption === 'true'
                                  ? 'Verdadeiro'
                                  : 'Falso'
                                : `Alternativa ${q.correctOption}`}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAIS DE EDIÇÃO (CURSO, MÓDULO, AULA, QUESTÃO)
         ===================================================================== */}

      {/* MODAL CURSO */}
      {courseModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4">
          <form
            onSubmit={handleSaveCourse}
            className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-white">
                {courseForm.id ? 'Editar Curso' : 'Novo Curso'}
              </h3>
              <button
                type="button"
                onClick={() => setCourseModalOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Título do Curso
              </label>
              <input
                type="text"
                required
                value={courseForm.title}
                onChange={(e) => setCourseForm({ ...courseForm, title: e.target.value })}
                placeholder="Ex: Treinamento de Atendimento Entrelinks"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Categoria</label>
                <input
                  type="text"
                  value={courseForm.category}
                  onChange={(e) => setCourseForm({ ...courseForm, category: e.target.value })}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Duração estimada (min)
                </label>
                <input
                  type="number"
                  min={5}
                  value={courseForm.estimatedMinutes}
                  onChange={(e) =>
                    setCourseForm({
                      ...courseForm,
                      estimatedMinutes: Number(e.target.value) || 30,
                    })
                  }
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Descrição</label>
              <textarea
                rows={3}
                value={courseForm.description}
                onChange={(e) => setCourseForm({ ...courseForm, description: e.target.value })}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
              />
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950 p-3.5 space-y-3">
              <label className="flex items-center gap-2 text-xs font-medium text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={courseForm.isGeneral}
                  onChange={(e) =>
                    setCourseForm({ ...courseForm, isGeneral: e.target.checked })
                  }
                  className="accent-cyan-400"
                />
                Curso Geral (visível para todos os setores da empresa)
              </label>

              {!courseForm.isGeneral && (
                <div className="pt-2 border-t border-slate-800 space-y-1.5">
                  <div className="text-[11px] text-slate-400">
                    Selecione os setores que terão acesso a este curso:
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {snapshot.departments.map((d) => {
                      const checked = courseForm.departmentIds.includes(d.id);
                      return (
                        <label
                          key={d.id}
                          className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              const next = e.target.checked
                                ? [...courseForm.departmentIds, d.id]
                                : courseForm.departmentIds.filter((id) => id !== d.id);
                              setCourseForm({ ...courseForm, departmentIds: next });
                            }}
                            className="accent-cyan-400"
                          />
                          {d.name}
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <label className="flex items-center gap-2 text-xs font-medium text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={courseForm.published}
                onChange={(e) => setCourseForm({ ...courseForm, published: e.target.checked })}
                className="accent-cyan-400"
              />
              Curso publicado (disponível imediatamente para os funcionários)
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCourseModalOpen(false)}
                className="rounded-xl px-4 py-2 text-xs text-slate-400 hover:text-white"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
              >
                <Save className="h-3.5 w-3.5" />
                Salvar Curso
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL MÓDULO */}
      {moduleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4">
          <form
            onSubmit={handleSaveModule}
            className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-white">
                {moduleForm.id ? 'Editar Módulo' : 'Novo Módulo'}
              </h3>
              <button
                type="button"
                onClick={() => setModuleModalOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Título do Módulo
              </label>
              <input
                type="text"
                required
                value={moduleForm.title}
                onChange={(e) => setModuleForm({ ...moduleForm, title: e.target.value })}
                placeholder="Ex: Módulo 1 — Fundamentos"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Ordem de exibição
              </label>
              <input
                type="number"
                min={1}
                value={moduleForm.position}
                onChange={(e) =>
                  setModuleForm({ ...moduleForm, position: Number(e.target.value) || 1 })
                }
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModuleModalOpen(false)}
                className="rounded-xl px-4 py-2 text-xs text-slate-400 hover:text-white"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
              >
                Salvar Módulo
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL CONTEÚDO / AULA */}
      {lessonModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4">
          <form
            onSubmit={handleSaveLesson}
            className="w-full max-w-2xl rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-white">
                {lessonForm.id ? 'Editar Conteúdo / Aula' : 'Novo Conteúdo / Aula'}
              </h3>
              <button
                type="button"
                onClick={() => setLessonModalOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Título da Aula
                </label>
                <input
                  type="text"
                  required
                  value={lessonForm.title}
                  onChange={(e) => setLessonForm({ ...lessonForm, title: e.target.value })}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Nota mínima objetiva (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={lessonForm.minPassingScore}
                  onChange={(e) =>
                    setLessonForm({
                      ...lessonForm,
                      minPassingScore: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                    })
                  }
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Resumo curto (subtítulo)
              </label>
              <input
                type="text"
                value={lessonForm.summary}
                onChange={(e) => setLessonForm({ ...lessonForm, summary: e.target.value })}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Link de Vídeo (YouTube não-listado, Vimeo, Loom ou Google Drive)
              </label>
              <input
                type="url"
                value={lessonForm.videoUrl}
                onChange={(e) => setLessonForm({ ...lessonForm, videoUrl: e.target.value })}
                placeholder="https://www.youtube.com/watch?v=..."
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-slate-300">
                  Conteúdo de Estudo (suporta títulos ##, **negrito**, listas - e citações &gt;)
                </label>
              </div>
              <textarea
                rows={9}
                value={lessonForm.contentMarkdown}
                onChange={(e) =>
                  setLessonForm({ ...lessonForm, contentMarkdown: e.target.value })
                }
                placeholder="## Introdução&#10;Escreva aqui o material completo da aula..."
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 font-mono text-xs text-white focus:border-cyan-500 focus:outline-none leading-relaxed"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setLessonModalOpen(false)}
                className="rounded-xl px-4 py-2 text-xs text-slate-400 hover:text-white"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500 px-5 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
              >
                <Save className="h-3.5 w-3.5" />
                Salvar Conteúdo
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL QUESTÃO / ATIVIDADE */}
      {questionModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4">
          <form
            onSubmit={handleSaveQuestion}
            className="w-full max-w-xl rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-white">
                {questionForm.id ? 'Editar Questão / Atividade' : 'Nova Questão / Atividade'}
              </h3>
              <button
                type="button"
                onClick={() => setQuestionModalOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Tipo de Atividade
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'multiple_choice', label: 'Múltipla Escolha' },
                    { id: 'true_false', label: 'Verdadeiro / Falso' },
                    { id: 'essay', label: 'Dissertativa / Prática' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() =>
                      setQuestionForm((prev) => ({
                        ...prev,
                        type: t.id,
                        correctOption:
                          t.id === 'true_false'
                            ? 'true'
                            : t.id === 'multiple_choice'
                              ? prev.options[0]?.id || 'A'
                              : '',
                      }))
                    }
                    className={`rounded-xl border py-2 px-2 text-xs font-semibold transition ${
                      questionForm.type === t.id
                        ? 'border-cyan-500 bg-cyan-500/15 text-white'
                        : 'border-slate-800 bg-slate-950 text-slate-400'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Enunciado da Questão / Atividade
              </label>
              <textarea
                rows={3}
                required
                value={questionForm.prompt}
                onChange={(e) => setQuestionForm({ ...questionForm, prompt: e.target.value })}
                placeholder="Descreva a pergunta ou instrução prática..."
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-cyan-500 focus:outline-none"
              />
            </div>

            {questionForm.type === 'multiple_choice' && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-300">
                    Alternativas (marque o botão da correta)
                  </label>
                  <button
                    type="button"
                    onClick={addOptionRow}
                    className="text-xs text-cyan-400 hover:text-cyan-300 font-medium"
                  >
                    + Adicionar alternativa
                  </button>
                </div>
                {questionForm.options.map((opt, idx) => (
                  <div key={opt.id} className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="correctOpt"
                      checked={questionForm.correctOption === opt.id}
                      onChange={() =>
                        setQuestionForm({ ...questionForm, correctOption: opt.id })
                      }
                      className="accent-emerald-400"
                      title="Marcar como correta"
                    />
                    <span className="w-5 font-mono text-xs font-bold text-cyan-400">
                      {opt.id})
                    </span>
                    <input
                      type="text"
                      value={opt.text}
                      onChange={(e) => {
                        const next = [...questionForm.options];
                        next[idx] = { ...opt, text: e.target.value };
                        setQuestionForm({ ...questionForm, options: next });
                      }}
                      placeholder={`Texto da alternativa ${opt.id}`}
                      className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white focus:border-cyan-500 focus:outline-none"
                    />
                    {questionForm.options.length > 2 && (
                      <button
                        type="button"
                        onClick={() =>
                          setQuestionForm({
                            ...questionForm,
                            options: questionForm.options.filter((o) => o.id !== opt.id),
                          })
                        }
                        className="text-slate-500 hover:text-rose-400"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {questionForm.type === 'true_false' && (
              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-300">
                  Gabarito Correto
                </label>
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { id: 'true', label: 'Verdadeiro' },
                    { id: 'false', label: 'Falso' },
                  ].map((item) => (
                    <label
                      key={item.id}
                      className={`flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-xs font-semibold ${
                        questionForm.correctOption === item.id
                          ? 'border-emerald-500 bg-emerald-500/10 text-emerald-300'
                          : 'border-slate-800 bg-slate-950 text-slate-400'
                      }`}
                    >
                      <input
                        type="radio"
                        checked={questionForm.correctOption === item.id}
                        onChange={() =>
                          setQuestionForm({ ...questionForm, correctOption: item.id })
                        }
                        className="accent-emerald-400"
                      />
                      {item.label}
                    </label>
                  ))}
                </div>
              </div>
            )}

            {questionForm.type === 'essay' ? (
              <label className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950 p-3.5 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={questionForm.allowFileUpload}
                  onChange={(e) =>
                    setQuestionForm({ ...questionForm, allowFileUpload: e.target.checked })
                  }
                  className="accent-cyan-400"
                />
                Permitir que o funcionário envie arquivo anexo (PDF, planilha, print) nesta
                atividade
              </label>
            ) : (
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Explicação exibida após o funcionário acertar (opcional)
                </label>
                <textarea
                  rows={2}
                  value={questionForm.explanation}
                  onChange={(e) =>
                    setQuestionForm({ ...questionForm, explanation: e.target.value })
                  }
                  placeholder="Explique por que esta alternativa é a correta..."
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs text-white focus:border-cyan-500 focus:outline-none"
                />
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setQuestionModalOpen(false)}
                className="rounded-xl px-4 py-2 text-xs text-slate-400 hover:text-white"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500 px-5 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
              >
                <Save className="h-3.5 w-3.5" />
                Salvar Questão
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
