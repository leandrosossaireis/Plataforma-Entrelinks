import { AppSnapshot } from '../types/domain';
import { computeCourseMetrics, computeLessonMetrics } from './progress';

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  const cleaned = str.replace(/\r?\n/g, ' ').trim();
  if (cleaned.includes(';') || cleaned.includes('"')) {
    return `"${cleaned.replace(/"/g, '""')}"`;
  }
  return cleaned;
}

function triggerCsvDownload(filename: string, rows: (string | number | null | undefined)[][]): void {
  const csvContent =
    '\uFEFF' + rows.map((row) => row.map((cell) => escapeCsvCell(cell)).join(';')).join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportEmployeeCourseSummaryCsv(snapshot: AppSnapshot): void {
  const headers = [
    'Funcionário',
    'E-mail',
    'Perfil',
    'Setor',
    'Cargo',
    'Status Conta',
    'Curso',
    'Escopo do Curso',
    'Progresso (%)',
    'Aulas Concluídas',
    'Total de Aulas',
    'Questões Realizadas',
    'Total de Questões',
    'Média Objetiva (%)',
    'Dissertativas em Avaliação',
    'Ajustes Solicitados',
  ];

  const rows: (string | number | null)[][] = [headers];

  for (const user of snapshot.profiles) {
    const dept = snapshot.departments.find((d) => d.id === user.departmentId);
    const applicableCourses = snapshot.courses.filter((c) => {
      if (!c.published) return false;
      if (c.isGeneral) return true;
      return user.departmentId ? c.departmentIds.includes(user.departmentId) : false;
    });

    for (const course of applicableCourses) {
      const m = computeCourseMetrics(
        course,
        user.id,
        snapshot.lessonProgress,
        snapshot.questionSubmissions
      );

      rows.push([
        user.fullName,
        user.email,
        user.role === 'admin' ? 'Admin' : 'Funcionário',
        dept?.name || 'Sem setor',
        user.jobTitle || '-',
        user.active ? 'Ativo' : 'Inativo',
        course.title,
        course.isGeneral ? 'Geral' : 'Setorial',
        m.percentage,
        m.completedLessons,
        m.totalLessons,
        m.completedQuestions,
        m.totalQuestions,
        m.averageObjectiveScore !== null ? m.averageObjectiveScore : '-',
        m.pendingReviews,
        m.revisionsRequested,
      ]);
    }
  }

  const dateTag = new Date().toISOString().slice(0, 10);
  triggerCsvDownload(`entrelinks-progresso-resumo-${dateTag}.csv`, rows);
}

export function exportDetailedLessonProgressCsv(snapshot: AppSnapshot): void {
  const headers = [
    'Funcionário',
    'E-mail',
    'Setor',
    'Curso',
    'Módulo',
    'Conteúdo / Aula',
    'Status da Aula',
    'Progresso Aula (%)',
    'Questões Realizadas',
    'Total Questões',
    'Nota Objetiva (%)',
    'Nota Mínima Exigida (%)',
    'Tentativas',
  ];

  const statusLabels: Record<string, string> = {
    not_started: 'Não iniciado',
    in_progress: 'Em andamento',
    pending_review: 'Aguardando avaliação dissertativa',
    revision_requested: 'Ajuste solicitado',
    completed: 'Concluído',
  };

  const rows: (string | number | null)[][] = [headers];

  for (const user of snapshot.profiles) {
    const dept = snapshot.departments.find((d) => d.id === user.departmentId);
    const applicableCourses = snapshot.courses.filter((c) => {
      if (!c.published) return false;
      if (c.isGeneral) return true;
      return user.departmentId ? c.departmentIds.includes(user.departmentId) : false;
    });

    for (const course of applicableCourses) {
      for (const mod of course.modules) {
        for (const lesson of mod.lessons) {
          const lm = computeLessonMetrics(
            lesson,
            user.id,
            snapshot.lessonProgress,
            snapshot.questionSubmissions
          );
          rows.push([
            user.fullName,
            user.email,
            dept?.name || 'Sem setor',
            course.title,
            mod.title,
            lesson.title,
            statusLabels[lm.status] || lm.status,
            lm.percentage,
            lm.completedQuestions,
            lm.totalQuestions,
            lm.objectiveScore !== null ? lm.objectiveScore : '-',
            lesson.minPassingScore,
            lm.attemptsCount,
          ]);
        }
      }
    }
  }

  const dateTag = new Date().toISOString().slice(0, 10);
  triggerCsvDownload(`entrelinks-progresso-detalhado-aulas-${dateTag}.csv`, rows);
}
