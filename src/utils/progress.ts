import {
  Course,
  CourseModule,
  Lesson,
  LessonProgressRecord,
  LessonStatus,
  QuestionSubmissionRecord,
} from '../types/domain';

export interface LessonProgressMetrics {
  status: LessonStatus;
  percentage: number;
  totalQuestions: number;
  completedQuestions: number;
  pendingEssays: number;
  revisionEssays: number;
  objectiveScore: number | null;
  objectivePassed: boolean;
  attemptsCount: number;
  /** Liberado como avançado (aula concluída ou aguardando apenas avaliação de dissertativa) */
  unlockedCompleted: boolean;
}

export interface ModuleProgressMetrics {
  percentage: number;
  totalLessons: number;
  completedLessons: number;
  totalQuestions: number;
  completedQuestions: number;
}

export interface CourseProgressMetrics {
  percentage: number;
  totalLessons: number;
  completedLessons: number;
  /** Aulas 100% finalizadas (incluindo aprovação de dissertativas) */
  fullyApprovedLessons: number;
  totalQuestions: number;
  completedQuestions: number;
  pendingReviews: number;
  revisionsRequested: number;
  averageObjectiveScore: number | null;
}

export function computeLessonMetrics(
  lesson: Lesson,
  userId: string,
  progressList: LessonProgressRecord[],
  submissionsList: QuestionSubmissionRecord[]
): LessonProgressMetrics {
  const prog = progressList.find((p) => p.userId === userId && p.lessonId === lesson.id);
  const subs = submissionsList.filter((s) => s.userId === userId && s.lessonId === lesson.id);

  const totalQuestions = lesson.questions.length;

  if (totalQuestions === 0) {
    const done = Boolean(prog?.contentCompleted || prog?.status === 'completed');
    return {
      status: done ? 'completed' : 'not_started',
      percentage: done ? 100 : 0,
      totalQuestions: 0,
      completedQuestions: 0,
      pendingEssays: 0,
      revisionEssays: 0,
      objectiveScore: null,
      objectivePassed: true,
      attemptsCount: prog?.attemptsCount ?? 0,
      unlockedCompleted: done,
    };
  }

  let completedQuestions = 0;
  let pendingEssays = 0;
  let revisionEssays = 0;

  for (const q of lesson.questions) {
    const sub = subs.find((s) => s.questionId === q.id);
    if (!sub) continue;

    if (q.type === 'multiple_choice' || q.type === 'true_false') {
      if (sub.isCorrect) {
        completedQuestions += 1;
      }
    } else {
      // Dissertativa conta progresso de entrega ao enviar ("pending_review" ou "approved");
      // se o Admin pedir ajuste ("revision_requested"), volta a exigir reenvio.
      if (sub.reviewStatus === 'approved') {
        completedQuestions += 1;
      } else if (sub.reviewStatus === 'pending_review') {
        completedQuestions += 1;
        pendingEssays += 1;
      } else if (sub.reviewStatus === 'revision_requested') {
        revisionEssays += 1;
      }
    }
  }

  const objectiveQuestionsCount = lesson.questions.filter(
    (q) => q.type === 'multiple_choice' || q.type === 'true_false'
  ).length;

  const objectivePassed =
    objectiveQuestionsCount === 0 ? true : Boolean(prog?.objectivePassed);

  let rawPercentage = Math.round((completedQuestions / totalQuestions) * 100);

  // Se ainda não atingiu a nota mínima nas objetivas, trava em no máximo 85% para sinalizar pendência
  if (!objectivePassed && subs.length > 0 && rawPercentage === 100) {
    rawPercentage = 85;
  }

  let status: LessonStatus = 'not_started';
  if (prog || subs.length > 0) {
    if (revisionEssays > 0) {
      status = 'revision_requested';
    } else if (!objectivePassed) {
      status = 'in_progress';
    } else if (pendingEssays > 0) {
      status = 'pending_review';
    } else if (completedQuestions === totalQuestions) {
      status = 'completed';
    } else {
      status = 'in_progress';
    }
  }

  const unlockedCompleted = status === 'completed' || status === 'pending_review';

  return {
    status,
    percentage: status === 'completed' || status === 'pending_review' ? 100 : rawPercentage,
    totalQuestions,
    completedQuestions,
    pendingEssays,
    revisionEssays,
    objectiveScore: prog?.objectiveScore ?? null,
    objectivePassed,
    attemptsCount: prog?.attemptsCount ?? 0,
    unlockedCompleted,
  };
}

export function computeModuleMetrics(
  mod: CourseModule,
  userId: string,
  progressList: LessonProgressRecord[],
  submissionsList: QuestionSubmissionRecord[]
): ModuleProgressMetrics {
  const totalLessons = mod.lessons.length;
  if (totalLessons === 0) {
    return {
      percentage: 0,
      totalLessons: 0,
      completedLessons: 0,
      totalQuestions: 0,
      completedQuestions: 0,
    };
  }

  let sumPct = 0;
  let completedLessons = 0;
  let totalQuestions = 0;
  let completedQuestions = 0;

  for (const lesson of mod.lessons) {
    const m = computeLessonMetrics(lesson, userId, progressList, submissionsList);
    sumPct += m.percentage;
    if (m.unlockedCompleted) completedLessons += 1;
    totalQuestions += m.totalQuestions;
    completedQuestions += m.completedQuestions;
  }

  return {
    percentage: Math.round(sumPct / totalLessons),
    totalLessons,
    completedLessons,
    totalQuestions,
    completedQuestions,
  };
}

export function computeCourseMetrics(
  course: Course,
  userId: string,
  progressList: LessonProgressRecord[],
  submissionsList: QuestionSubmissionRecord[]
): CourseProgressMetrics {
  const allLessons = course.modules.flatMap((m) => m.lessons);
  const totalLessons = allLessons.length;

  if (totalLessons === 0) {
    return {
      percentage: 0,
      totalLessons: 0,
      completedLessons: 0,
      fullyApprovedLessons: 0,
      totalQuestions: 0,
      completedQuestions: 0,
      pendingReviews: 0,
      revisionsRequested: 0,
      averageObjectiveScore: null,
    };
  }

  let totalItems = 0;
  let completedItems = 0;
  let completedLessons = 0;
  let fullyApprovedLessons = 0;
  let totalQuestions = 0;
  let completedQuestions = 0;
  let pendingReviews = 0;
  let revisionsRequested = 0;
  const scores: number[] = [];

  for (const lesson of allLessons) {
    const m = computeLessonMetrics(lesson, userId, progressList, submissionsList);

    if (m.totalQuestions > 0) {
      totalItems += m.totalQuestions;
      // Se não passou na nota mínima da aula, contabiliza os acertos parciais
      completedItems += m.completedQuestions;
    } else {
      totalItems += 1;
      completedItems += m.unlockedCompleted ? 1 : 0;
    }

    if (m.unlockedCompleted) completedLessons += 1;
    if (m.status === 'completed') fullyApprovedLessons += 1;

    totalQuestions += m.totalQuestions;
    completedQuestions += m.completedQuestions;
    pendingReviews += m.pendingEssays;
    revisionsRequested += m.revisionEssays;

    if (m.objectiveScore !== null) {
      scores.push(m.objectiveScore);
    }
  }

  const percentage = totalItems > 0 ? Math.round((completedItems / totalItems) * 100) : 0;
  const averageObjectiveScore =
    scores.length > 0
      ? Math.round((scores.reduce((acc, s) => acc + s, 0) / scores.length) * 10) / 10
      : null;

  return {
    percentage,
    totalLessons,
    completedLessons,
    fullyApprovedLessons,
    totalQuestions,
    completedQuestions,
    pendingReviews,
    revisionsRequested,
    averageObjectiveScore,
  };
}
