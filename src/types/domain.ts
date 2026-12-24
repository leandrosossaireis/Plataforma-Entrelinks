export type UserRole = 'admin' | 'employee';

export type QuestionType = 'multiple_choice' | 'true_false' | 'essay';

export type LessonStatus =
  | 'not_started'
  | 'in_progress'
  | 'pending_review'
  | 'revision_requested'
  | 'completed';

export type ReviewStatus =
  | 'auto_graded'
  | 'pending_review'
  | 'approved'
  | 'revision_requested';

export interface Department {
  id: string;
  name: string;
  description: string;
  color: string;
  createdAt: string;
}

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  departmentId: string | null;
  jobTitle: string;
  active: boolean;
  createdAt: string;
}

export interface Invite {
  id: string;
  code: string;
  email?: string | null;
  fullName?: string | null;
  role: UserRole;
  departmentId: string | null;
  jobTitle: string;
  maxUses: number;
  usesCount: number;
  active: boolean;
  createdAt: string;
}

export interface LessonAttachment {
  id: string;
  lessonId: string;
  title: string;
  fileUrl: string;
  fileSize: string;
}

export interface QuestionOption {
  id: string;
  text: string;
}

export interface Question {
  id: string;
  lessonId: string;
  type: QuestionType;
  prompt: string;
  options: QuestionOption[];
  correctOption?: string;
  explanation: string;
  allowFileUpload: boolean;
  position: number;
}

export interface Lesson {
  id: string;
  moduleId: string;
  title: string;
  summary: string;
  contentMarkdown: string;
  videoUrl: string;
  minPassingScore: number;
  position: number;
  attachments: LessonAttachment[];
  questions: Question[];
}

export interface CourseModule {
  id: string;
  courseId: string;
  title: string;
  description: string;
  position: number;
  lessons: Lesson[];
}

export interface Course {
  id: string;
  title: string;
  description: string;
  category: string;
  isGeneral: boolean;
  departmentIds: string[];
  published: boolean;
  estimatedMinutes: number;
  createdAt: string;
  modules: CourseModule[];
}

export interface LessonProgressRecord {
  id: string;
  userId: string;
  lessonId: string;
  contentCompleted: boolean;
  objectiveScore: number | null;
  objectivePassed: boolean;
  attemptsCount: number;
  status: Exclude<LessonStatus, 'not_started'>;
  submittedAt: string | null;
  completedAt: string | null;
  updatedAt: string;
}

export interface QuestionSubmissionRecord {
  id: string;
  userId: string;
  lessonId: string;
  questionId: string;
  selectedOption?: string | null;
  essayText?: string | null;
  fileUrl?: string | null;
  fileName?: string | null;
  isCorrect?: boolean | null;
  reviewStatus: ReviewStatus;
  adminFeedback: string;
  reviewedAt?: string | null;
  submittedAt: string;
}

export interface AnswerDraftItem {
  selectedOption?: string;
  essayText?: string;
  fileUrl?: string;
  fileName?: string;
}

export type LessonDraftAnswers = Record<string, AnswerDraftItem>;

export interface BatchSubmissionResultItem {
  questionId: string;
  type: QuestionType;
  isCorrect?: boolean;
  reviewStatus: ReviewStatus;
  explanation?: string;
  adminFeedback?: string;
}

export interface BatchSubmissionOutcome {
  objectiveTotal: number;
  objectiveCorrect: number;
  objectiveScore: number | null;
  minPassingScore: number;
  objectivePassed: boolean;
  essayTotal: number;
  essayPending: number;
  lessonStatus: Exclude<LessonStatus, 'not_started'>;
  results: BatchSubmissionResultItem[];
}

export interface RegistrationCheckResult {
  canRegister: boolean;
  isFirstAdmin: boolean;
  role?: UserRole;
  departmentId?: string | null;
  departmentName?: string | null;
  jobTitle?: string;
  suggestedName?: string | null;
  suggestedEmail?: string | null;
  message?: string;
}

export interface EmployeeSyncPacket {
  kind: 'entrelinks_employee_progress_v1';
  exportedAt: string;
  profile: UserProfile;
  lessonProgress: LessonProgressRecord[];
  questionSubmissions: QuestionSubmissionRecord[];
}

export interface AppSnapshot {
  vaultRevision: number;
  lastSyncedAt: string | null;
  githubTokenConfigured: boolean;
  departments: Department[];
  profiles: UserProfile[];
  invites: Invite[];
  courses: Course[];
  lessonProgress: LessonProgressRecord[];
  questionSubmissions: QuestionSubmissionRecord[];
}
