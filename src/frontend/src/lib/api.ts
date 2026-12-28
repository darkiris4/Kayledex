import { reportLoadError } from "@/lib/loadErrors"

export type SearchKind =
  | "activities"
  | "days"
  | "assignments"
  | "lessons"
  | "notes"
  | "books"
  | "curricula"
  | "library"

export interface SearchHit {
  id: string
  title: string
  text: string | null
  subject: string | null
  date: string | null
  student_id: string | null
  student_name: string | null
  enrollment_id: string | null
}

export interface SearchGroup {
  kind: SearchKind
  results: SearchHit[]
  more: boolean
}

export interface Book {
  id: string
  student_id: string
  title: string
  author: string | null
  started_date: string | null
  finished_date: string | null
  notes: string | null
}

export type BookFields = Omit<Book, "id" | "student_id">

export interface ImportSummary {
  family_name: string
  family_id: string | null
  student_ids: string[]
  students: string[]
  counts: Record<string, number>
  warnings: string[]
  name_in_use: boolean
}

// The file is sent as the body, as the type the server takes it for.
function upload<T>(path: string, file: File) {
  const type = file.name.toLowerCase().endsWith(".json") ? "application/json" : "application/zip"
  return request<T>(path, { method: "POST", body: file, headers: { "Content-Type": type } })
}

export interface AuthStatus {
  enabled: boolean
  signed_in: boolean
  has_read_token: boolean
}

export interface Family {
  id: string
  name: string
  address: string | null
  contact_info: string | null
}

export interface Student {
  id: string
  family_id: string
  name: string
  date_of_birth: string | null
  grade_level: string | null
  student_identifier: string | null
  start_date: string | null
  active: boolean
  photo_path: string | null
}

export interface SchoolYear {
  id: string
  student_id: string
  name: string
  start_date: string
  end_date: string
  grade: string | null
  active: boolean
  track_instructional_days: boolean
  track_instructional_hours: boolean
  min_instructional_days: number | null
  min_hours_per_day: number | null
  compliance_profile_id: string | null
}

export interface Subject {
  id: string
  family_id: string
  name: string
  description: string | null
  icon: string | null
  color: string | null
  active: boolean
}

export type SchoolDayStatus =
  | "instructional"
  | "partial"
  | "non_instructional"
  | "holiday"
  | "vacation"
  | "sick"
  | "field_trip"
  | "other"

export interface SchoolDay {
  id: string
  student_id: string
  school_year_id: string | null
  date: string
  status: SchoolDayStatus
  notes: string | null
}

export interface SchoolDaySummary extends SchoolDay {
  total_minutes: number
  has_assessment: boolean
  has_lesson_completed: boolean
}

export interface InstructionRecord {
  id: string
  school_day_id: string
  subject_id: string
  enrollment_id: string | null
  lesson_number: number | null
  activity_description: string | null
  duration_minutes: number | null
  start_time: string | null
  end_time: string | null
  completed: boolean
  notes: string | null
}

// An activity logged against a curriculum, on the date of its day.
export interface EnrollmentActivity {
  id: string
  date: string
  lesson_number: number | null
  activity_description: string | null
  duration_minutes: number | null
  // Whether its time is part of the curriculum's total.
  counted: boolean
}

export interface RoutineItemFields {
  subject_id: string
  // Null follows the curriculum in the subject that was used most recently.
  enrollment_id: string | null
  activity_description: string | null
  duration_minutes: number | null
  start_time: string | null
  // 0 is Monday.
  weekdays: number[]
}

export interface RoutineItem extends RoutineItemFields {
  id: string
  student_id: string
  position: number
}

export interface RoutineDayItem {
  item: RoutineItem
  subject_name: string
  // The curriculum a tap logs against.
  enrollment_id: string | null
  enrollment_name: string | null
  // The activity that covers the item, once logged.
  record_id: string | null
  skipped: boolean
}

export interface RoutineDay {
  date: string
  status: SchoolDayStatus | null
  has_routine: boolean
  day_off: boolean
  items: RoutineDayItem[]
  repeat_from: string | null
}

export interface HistoryDay {
  date: string
  status: SchoolDayStatus
  activity_count: number
  total_minutes: number
  subjects: string[]
}

export interface PastLink {
  record_id: string
  date: string
  subject_id: string
  activity_description: string | null
  enrollment_id: string
  enrollment_name: string
}

export interface DashboardTodayRecord {
  id: string
  subject_name: string
  activity_description: string | null
  duration_minutes: number | null
  completed: boolean
}

export interface DashboardSummary {
  student: Student
  active_school_year: SchoolYear | null
  today: {
    date: string
    status: SchoolDayStatus | null
    records: DashboardTodayRecord[]
    total_minutes: number
  }
  this_week: {
    start: string
    end: string
    school_days: number
    total_minutes: number
  }
  this_year: {
    instructional_days: number
  }
}

export type TrackingMethod = "lessons" | "goal" | "open"

export interface AssignmentTemplate {
  name: string
  type: AssessmentType
  points_possible: number | null
}

export interface LessonDefinition {
  number: number | null
  name: string | null
  unit: string | null
  description: string | null
  estimated_minutes: number | null
  assignment_templates: AssignmentTemplate[] | null
  // Tells which lesson this is, whatever its number.
  key?: string | null
}

export interface Curriculum {
  id: string
  family_id: string
  subject_id: string
  name: string
  publisher: string | null
  grade_level: string | null
  description: string | null
  tracking: TrackingMethod
  lesson_count: number | null
  goal_hours: number | null
  archived: boolean
  lessons_total: number
  in_use: boolean
  lessons: LessonDefinition[]
}

export interface CurriculumUpdateResult extends Curriculum {
  out_of_date_enrollments: { id: string; student_id: string; student_name: string }[]
}

export type EnrollmentStatus = "planned" | "active" | "paused" | "completed" | "set_aside"

export interface Enrollment {
  id: string
  student_id: string
  curriculum_id: string
  subject_id: string
  name: string
  publisher: string | null
  tracking: TrackingMethod
  goal_hours: number | null
  status: EnrollmentStatus
  started_date: string | null
  completed_date: string | null
  lessons_total: number
  lessons_completed: number
  lessons_excused: number
  lessons_skipped: number
  completion_percentage: number
  next_lesson: number | null
  minutes_logged: number
  grade_percentage: number | null
  grade_letter: string | null
  review_due: boolean
  // The credit of its official course record, and the hours that stand for it.
  credit: number | null
  credit_hours: number | null
  target_date: string | null
  // False once the family turns pace off.
  pace_shown: boolean
  projected_date: string | null
}

export interface CompletionSummary {
  lessons_total: number
  lessons_completed: number
  lessons_mastered: number
  lessons_excused: number
  lessons_skipped: number
  lessons_outstanding: number
  scored_assignments: number
  grade_percentage: number | null
  grade_letter: string | null
  minutes_logged: number
}

export interface CourseRecord {
  id: string
  student_id: string
  enrollment_id: string
  subject_id: string
  title: string
  grade_level: string | null
  completion_date: string
  curriculum_name: string
  minutes_logged: number
  grade_percentage: number | null
  grade_letter: string | null
  // The version in force, where the record has been finalised.
  official: CourseRecordVersion | null
  changed_since_finalised: boolean
  can_finalise: boolean
  // As chosen; null follows the completion.
  transcript_year: string | null
  default_transcript_year: string
}

export interface GradeBand {
  letter: string
  min_percentage: number
}

// A course record as it was finalised.
export interface CourseRecordVersion {
  number: number
  finalised_at: string
  title: string
  curriculum_name: string
  subject_name: string
  grade_level: string | null
  completion_date: string
  grade_percentage: number | null
  grade_letter: string | null
  grade_text: string | null
  minutes_logged: number
  credit: number | null
  credit_earned: number | null
  passing_percentage: number
  level: CourseLevel | null
  high_school_credit: boolean
}

export type CourseLevel = "honors" | "ap"

export interface FinaliseProposal {
  title: string
  completion_date: string
  grade_percentage: number | null
  grade_letter: string | null
  minutes_logged: number
  passing_percentage: number
  bands: GradeBand[]
  previous: CourseRecordVersion | null
  before_high_school: boolean
}

export interface FinaliseFields {
  credit: number | null
  // Null takes what the passing cutoff proposes.
  award: boolean | null
  grade: string | null
  level: CourseLevel | null
  high_school_credit: boolean
}

export type ReportKind = "report_card" | "transcript" | "progress"

export interface PlanCourse {
  title: string
  year: string
  credit_earned: number
}

export interface CategoryFields {
  name: string
  credits: number
  subject_ids: string[]
}

export interface PlanCategory extends CategoryFields {
  id: string
  earned: number
  remaining: number
  courses: PlanCourse[]
  in_progress: string[]
}

export interface GraduationPlan {
  categories: PlanCategory[]
  required: number
  earned: number
  years: { name: string; earned: number }[]
  unplanned: PlanCourse[]
}

export interface ReportingPeriodFields {
  name: string
  start_date: string
  end_date: string
  // Null applies to every student.
  student_id: string | null
}

export interface ReportingPeriod extends ReportingPeriodFields {
  id: string
  family_id: string
}

export interface ArchivedReport {
  id: string
  student_id: string
  kind: ReportKind
  title: string
  filename: string
  sha256: string
  created_at: string
}

export interface UnrecordedEnrollment {
  enrollment_id: string
  curriculum_name: string
  subject_id: string
  completion_date: string | null
  suggested_title: string
}

export interface SubjectNote {
  id: string
  student_id: string
  subject_id: string
  enrollment_id: string | null
  date: string
  text: string
}

export interface NextCurriculum {
  curriculum_id: string
  name: string
  publisher: string | null
  grade_level: string | null
}

export interface CompletionReview {
  enrollment_id: string
  completed_date: string | null
  evidence: CompletionSummary
  outstanding: { number: number; name: string }[]
  suggested_title: string
  course_record: CourseRecord | null
  notes: SubjectNote[]
  next_from_history: NextCurriculum[]
  next_from_library: NextCurriculum[]
}

export type LessonStatus =
  | "not_started"
  | "in_progress"
  | "completed"
  | "mastered"
  | "skipped"
  | "excused"

export interface Lesson extends LessonDefinition {
  number: number
  name: string
  notes: string | null
  status: LessonStatus
  completed_date: string | null
  reason: string | null
}

export interface GradeScaleBand {
  id: string
  letter: string
  min_percentage: number
}

export interface GradeCategoryWeight {
  id: string
  category: string
  weight_percent: number
}

export interface GradeScale {
  id: string
  family_id: string
  name: string
  weighted: boolean
  passing_percentage: number
  bands: GradeScaleBand[]
  category_weights: GradeCategoryWeight[]
}

export type AssessmentType = "assignment" | "quiz" | "test" | "project" | "oral" | "other"

export type AssignmentStatus = "todo" | "done"

// Presented as an assignment.
export interface Assessment {
  id: string
  student_id: string
  subject_id: string
  enrollment_id: string
  lesson_number: number | null
  name: string
  status: AssignmentStatus
  date: string | null
  type: AssessmentType
  points_earned: number | null
  points_possible: number | null
  notes: string | null
  percentage: number | null
  letter_grade: string | null
}

export type PartialDayCount = "full" | "half" | "none"

export type TimeTrackingMode = "duration" | "start_end" | "disabled"

export interface Settings {
  id: string
  family_id: string
  time_tracking_mode: TimeTrackingMode
  curriculum_tracking_enabled: boolean
  partial_day_count: PartialDayCount
  active_grade_scale_id: string | null
  hours_per_credit: number
  pace_shown: boolean
  report_branding_logo_path: string | null
  report_branding_enabled: boolean
  report_footer_text: string | null
  parent_educator_name: string | null
  calendar_status_colors: Record<string, string> | null
}

export interface ComplianceProfileSummary {
  id: string
  state_code: string
  name: string
  version: string
  last_verified: string
}

export interface ComplianceRequirement {
  id: string
  type: string
  label: string
  description: string | null
  numeric_value: number | null
  notes: string | null
  mapped_subject_ids: string[]
}

export interface ComplianceProfileDetail extends ComplianceProfileSummary {
  source_urls: string[]
  disclaimer: string
  notes: string | null
  requirements: ComplianceRequirement[]
}

export interface ComplianceRequirementResult {
  requirement_id: string
  type: string
  label: string
  satisfied: boolean | null // null: not evaluated
  detail: string
}

export interface ComplianceReport {
  school_year_id: string
  profile: ComplianceProfileSummary | null
  results: ComplianceRequirementResult[]
  disclaimer: string | null
}

export type AttachmentAssociationType = "instruction_record" | "assessment" | "subject_note"

export interface Attachment {
  id: string
  filename: string
  content_type: string
  associated_type: AttachmentAssociationType
  associated_id: string
}

class ApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

// Every change carries back the token the server set in a cookie at sign-in, which a
// page of another site cannot read.
function csrfToken(): string | null {
  const match = document.cookie.match(/(?:^|; )kayledex_csrf=([^;]*)/)
  return match ? match[1] : null
}

async function signedOut(): Promise<boolean> {
  try {
    const status = await (await fetch("/api/auth/status")).json()
    return status.enabled && !status.signed_in
  } catch {
    return false
  }
}

async function apiFetch(url: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers)
  const token = csrfToken()
  if (token && init?.method) headers.set("X-Kayledex-CSRF", token)
  const res = await fetch(url, { ...init, headers })
  // A session that has ended is answered by loading the app again, which asks for the
  // password.
  if (res.status === 401 && (await signedOut())) window.location.reload()
  return res
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const reading = !options?.method
  let res: Response
  try {
    res = await apiFetch(`/api${path}`, {
      headers: { "Content-Type": "application/json" },
      // A deletion held for undo is sent as the page closes, and has to outlive it.
      keepalive: options?.method === "DELETE",
      ...options,
    })
  } catch (err) {
    if (reading) reportLoadError()
    throw err
  }
  if (!res.ok) {
    if (reading && res.status >= 500) reportLoadError()
    const body = await res.json().catch(() => ({ detail: res.statusText }))
    throw new ApiError(res.status, body.detail ?? res.statusText)
  }
  if (res.status === 204) return undefined as T
  return res.json() as Promise<T>
}

export const api = {
  families: {
    list: () => request<Family[]>("/families"),
    create: (data: Partial<Family>) =>
      request<Family>("/families", { method: "POST", body: JSON.stringify(data) }),
    update: (id: string, data: Partial<Family>) =>
      request<Family>(`/families/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  },
  students: {
    list: (familyId?: string) =>
      request<Student[]>(`/students${familyId ? `?family_id=${familyId}` : ""}`),
    create: (data: Partial<Student>) =>
      request<Student>("/students", { method: "POST", body: JSON.stringify(data) }),
    update: (id: string, data: Partial<Student>) =>
      request<Student>(`/students/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    uploadPhoto: async (studentId: string, file: File): Promise<Student> => {
      const formData = new FormData()
      formData.append("file", file)
      const res = await apiFetch(`/api/students/${studentId}/photo`, { method: "POST", body: formData })
      if (!res.ok) {
        const body = await res.json().catch(() => ({ detail: res.statusText }))
        throw new ApiError(res.status, body.detail ?? res.statusText)
      }
      return res.json() as Promise<Student>
    },
    deletePhoto: (studentId: string) =>
      request<Student>(`/students/${studentId}/photo`, { method: "DELETE" }),
    photoUrl: (studentId: string) => `/api/students/${studentId}/photo`,
    delete: (id: string) => request<void>(`/students/${id}`, { method: "DELETE" }),
  },
  schoolYears: {
    list: (studentId?: string) =>
      request<SchoolYear[]>(`/school-years${studentId ? `?student_id=${studentId}` : ""}`),
    create: (data: Partial<SchoolYear>) =>
      request<SchoolYear>("/school-years", { method: "POST", body: JSON.stringify(data) }),
    update: (id: string, data: Partial<SchoolYear>) =>
      request<SchoolYear>(`/school-years/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    delete: (id: string) => request<void>(`/school-years/${id}`, { method: "DELETE" }),
  },
  subjects: {
    list: (familyId?: string) =>
      request<Subject[]>(`/subjects${familyId ? `?family_id=${familyId}` : ""}`),
    create: (data: Partial<Subject>) =>
      request<Subject>("/subjects", { method: "POST", body: JSON.stringify(data) }),
    delete: (id: string) => request<void>(`/subjects/${id}`, { method: "DELETE" }),
  },
  quickLog: {
    create: (data: {
      student_id: string
      subject_id: string
      enrollment_id?: string
      lesson_number?: number
      date: string
      activity_description?: string
      duration_minutes?: number
      start_time?: string
      completed?: boolean
      notes?: string
    }) => request<InstructionRecord>("/quick-log", { method: "POST", body: JSON.stringify(data) }),
    bulkCreate: (data: {
      student_id: string
      subject_id: string
      enrollment_id?: string
      start_date: string
      end_date: string
      weekdays: number[]
      activity_description?: string
      duration_minutes?: number
      completed?: boolean
      notes?: string
    }) =>
      request<{ created_count: number; skipped_dates: string[] }>("/quick-log/bulk", {
        method: "POST",
        body: JSON.stringify(data),
      }),
    defaultCurriculum: (studentId: string, subjectId: string) =>
      request<{ enrollment_id: string | null }>(
        `/quick-log/default?student_id=${studentId}&subject_id=${subjectId}`,
      ),
  },
  schoolDays: {
    list: (params: { school_year_id?: string; start?: string; end?: string }) => {
      const qs = new URLSearchParams(
        Object.entries(params).filter(([, v]) => v != null) as [string, string][],
      )
      return request<SchoolDay[]>(`/school-days?${qs.toString()}`)
    },
    create: (data: Partial<SchoolDay>) =>
      request<SchoolDay>("/school-days", { method: "POST", body: JSON.stringify(data) }),
    update: (id: string, data: Partial<SchoolDay>) =>
      request<SchoolDay>(`/school-days/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    markRange: (data: {
      student_id: string
      start: string
      end: string
      status: SchoolDayStatus
    }) =>
      request<{ marked_count: number; outside_count: number }>("/school-days/range", {
        method: "PUT",
        body: JSON.stringify(data),
      }),
    summary: (params: { school_year_id: string; start: string; end: string }) =>
      request<SchoolDaySummary[]>(`/school-days/summary?${new URLSearchParams(params).toString()}`),
  },
  instructionRecords: {
    list: (schoolDayId: string) =>
      request<InstructionRecord[]>(`/instruction-records?school_day_id=${schoolDayId}`),
    // A date moves the activity to that day.
    update: (id: string, data: Partial<InstructionRecord> & { date?: string }) =>
      request<InstructionRecord>(`/instruction-records/${id}`, {
        method: "PATCH",
        body: JSON.stringify(data),
      }),
    delete: (id: string) => request<void>(`/instruction-records/${id}`, { method: "DELETE" }),
    pastLinks: (studentId: string) =>
      request<PastLink[]>(`/instruction-records/past-links?student_id=${studentId}`),
    applyPastLinks: (studentId: string, recordIds: string[]) =>
      request<{ linked_count: number }>("/instruction-records/past-links", {
        method: "POST",
        body: JSON.stringify({ student_id: studentId, record_ids: recordIds }),
      }),
  },
  dashboard: {
    get: (studentId: string) => request<DashboardSummary>(`/dashboard?student_id=${studentId}`),
    history: (studentId: string) =>
      request<HistoryDay[]>(`/dashboard/history?student_id=${studentId}`),
  },
  curricula: {
    list: (familyId: string) =>
      request<Curriculum[]>(`/curricula?family_id=${familyId}&include_archived=true`),
    create: (data: Partial<Curriculum>) =>
      request<Curriculum>("/curricula", { method: "POST", body: JSON.stringify(data) }),
    update: (id: string, data: Partial<Curriculum>) =>
      request<CurriculumUpdateResult>(`/curricula/${id}`, {
        method: "PATCH",
        body: JSON.stringify(data),
      }),
    delete: (id: string) =>
      request<{ archived: boolean }>(`/curricula/${id}`, { method: "DELETE" }),
    apply: (id: string, enrollmentIds: string[]) =>
      request<void>(`/curricula/${id}/apply`, {
        method: "POST",
        body: JSON.stringify({ enrollment_ids: enrollmentIds }),
      }),
    parseLessons: (text: string) =>
      request<LessonDefinition[]>("/curricula/parse-lessons", {
        method: "POST",
        body: JSON.stringify({ text }),
      }),
    csvUrl: (id: string) => `/api/curricula/${id}/csv`,
    csv: async (id: string) => {
      const res = await apiFetch(`/api/curricula/${id}/csv`)
      if (!res.ok) throw new ApiError(res.status, res.statusText)
      return res.text()
    },
  },
  enrollments: {
    list: (studentId: string) => request<Enrollment[]>(`/enrollments?student_id=${studentId}`),
    create: (data: {
      student_id: string
      curriculum_id: string
      status?: EnrollmentStatus
      start_at_lesson?: number
      predecessor_id?: string
    }) => request<Enrollment>("/enrollments", { method: "POST", body: JSON.stringify(data) }),
    update: (id: string, data: { status?: EnrollmentStatus; target_date?: string | null }) =>
      request<Enrollment>(`/enrollments/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    delete: (id: string) => request<void>(`/enrollments/${id}`, { method: "DELETE" }),
    activities: (id: string) => request<EnrollmentActivity[]>(`/enrollments/${id}/activities`),
    lessons: (id: string) => request<Lesson[]>(`/enrollments/${id}/lessons`),
    addLesson: (id: string, data: Partial<Lesson>) =>
      request<Lesson>(`/enrollments/${id}/lessons`, {
        method: "POST",
        body: JSON.stringify(data),
      }),
    updateLesson: (id: string, number: number, data: Partial<Lesson>) =>
      request<Lesson>(`/enrollments/${id}/lessons/${number}`, {
        method: "PATCH",
        body: JSON.stringify(data),
      }),
    // The key keeps to the lesson meant, if the numbers change before the request.
    deleteLesson: (id: string, { number, key }: Lesson) =>
      request<void>(`/enrollments/${id}/lessons/${number}${key ? `?key=${key}` : ""}`, {
        method: "DELETE",
      }),
    // Takes the current lesson numbers in the order the lessons are to have.
    orderLessons: (id: string, numbers: number[]) =>
      request<Lesson[]>(`/enrollments/${id}/lessons/order`, {
        method: "PUT",
        body: JSON.stringify({ numbers }),
      }),
    completeThrough: (id: string, number: number) =>
      request<Enrollment>(`/enrollments/${id}/lessons/complete-through`, {
        method: "POST",
        body: JSON.stringify({ number }),
      }),
    excuse: (id: string, fromNumber: number, toNumber: number, reason?: string) =>
      request<Enrollment>(`/enrollments/${id}/lessons/excuse`, {
        method: "POST",
        body: JSON.stringify({ from_number: fromNumber, to_number: toNumber, reason }),
      }),
  },
  completionReview: {
    get: (enrollmentId: string) =>
      request<CompletionReview>(`/enrollments/${enrollmentId}/review`),
    complete: (enrollmentId: string, completedDate: string) =>
      request<CompletionReview>(`/enrollments/${enrollmentId}/review/complete`, {
        method: "POST",
        body: JSON.stringify({ completed_date: completedDate }),
      }),
    excuseRest: (enrollmentId: string) =>
      request<Enrollment>(`/enrollments/${enrollmentId}/lessons/excuse-rest`, { method: "POST" }),
    dismiss: (enrollmentId: string) =>
      request<void>(`/enrollments/${enrollmentId}/review/dismiss`, { method: "POST" }),
  },
  courseRecords: {
    list: (studentId: string) =>
      request<CourseRecord[]>(`/course-records?student_id=${studentId}`),
    unrecorded: (studentId: string) =>
      request<UnrecordedEnrollment[]>(`/course-records/unrecorded?student_id=${studentId}`),
    create: (enrollmentId: string, title?: string) =>
      request<CourseRecord>("/course-records", {
        method: "POST",
        body: JSON.stringify({ enrollment_id: enrollmentId, title }),
      }),
    update: (id: string, data: { title?: string; transcript_year?: string | null }) =>
      request<CourseRecord>(`/course-records/${id}`, {
        method: "PATCH",
        body: JSON.stringify(data),
      }),
    delete: (id: string) => request<void>(`/course-records/${id}`, { method: "DELETE" }),
    proposal: (id: string) => request<FinaliseProposal>(`/course-records/${id}/finalise`),
    finalise: (id: string, data: FinaliseFields) =>
      request<CourseRecord>(`/course-records/${id}/finalise`, {
        method: "POST",
        body: JSON.stringify(data),
      }),
    versions: (id: string) => request<CourseRecordVersion[]>(`/course-records/${id}/versions`),
  },
  archivedReports: {
    list: (studentId: string) =>
      request<ArchivedReport[]>(`/archived-reports?student_id=${studentId}`),
    create: (data: {
      student_id: string
      kind: ReportKind
      school_year_id?: string
      reporting_period_id?: string
      signature?: boolean
      descriptions?: boolean
    }) =>
      request<ArchivedReport>("/archived-reports", {
        method: "POST",
        body: JSON.stringify(data),
      }),
    delete: (id: string) => request<void>(`/archived-reports/${id}`, { method: "DELETE" }),
    downloadUrl: (id: string) => `/api/archived-reports/${id}/download`,
  },
  subjectNotes: {
    list: (studentId: string) => request<SubjectNote[]>(`/subject-notes?student_id=${studentId}`),
    create: (data: Partial<SubjectNote>) =>
      request<SubjectNote>("/subject-notes", { method: "POST", body: JSON.stringify(data) }),
    update: (id: string, data: Partial<SubjectNote>) =>
      request<SubjectNote>(`/subject-notes/${id}`, {
        method: "PATCH",
        body: JSON.stringify(data),
      }),
    delete: (id: string) => request<void>(`/subject-notes/${id}`, { method: "DELETE" }),
  },
  gradeScales: {
    list: (familyId: string) => request<GradeScale[]>(`/grade-scales?family_id=${familyId}`),
    create: (data: {
      family_id: string
      name: string
      weighted?: boolean
      passing_percentage?: number
      bands?: Omit<GradeScaleBand, "id">[]
      category_weights?: Omit<GradeCategoryWeight, "id">[]
    }) => request<GradeScale>("/grade-scales", { method: "POST", body: JSON.stringify(data) }),
    update: (
      id: string,
      data: {
        name?: string
        weighted?: boolean
        passing_percentage?: number
        bands?: Omit<GradeScaleBand, "id">[]
        category_weights?: Omit<GradeCategoryWeight, "id">[]
      },
    ) => request<GradeScale>(`/grade-scales/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    delete: (id: string) => request<void>(`/grade-scales/${id}`, { method: "DELETE" }),
  },
  assessments: {
    list: (studentId: string, date?: string) =>
      request<Assessment[]>(
        `/assessments?student_id=${studentId}${date ? `&date=${date}` : ""}`,
      ),
    create: (data: Partial<Assessment>) =>
      request<Assessment>("/assessments", { method: "POST", body: JSON.stringify(data) }),
    update: (id: string, data: Partial<Assessment>) =>
      request<Assessment>(`/assessments/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    delete: (id: string) => request<void>(`/assessments/${id}`, { method: "DELETE" }),
  },
  compliance: {
    listProfiles: () => request<ComplianceProfileSummary[]>("/compliance/profiles"),
    getProfile: (profileId: string) =>
      request<ComplianceProfileDetail>(`/compliance/profiles/${profileId}`),
    getReport: (schoolYearId: string) =>
      request<ComplianceReport>(`/compliance/report?school_year_id=${schoolYearId}`),
    mapSubject: (requirementId: string, subjectId: string) =>
      request<void>(`/compliance/requirements/${requirementId}/subjects`, {
        method: "POST",
        body: JSON.stringify({ subject_id: subjectId }),
      }),
    unmapSubject: (requirementId: string, subjectId: string) =>
      request<void>(`/compliance/requirements/${requirementId}/subjects/${subjectId}`, {
        method: "DELETE",
      }),
  },
  attachments: {
    list: (associatedType: AttachmentAssociationType, associatedId: string) =>
      request<Attachment[]>(
        `/attachments?associated_type=${associatedType}&associated_id=${associatedId}`,
      ),
    upload: async (
      associatedType: AttachmentAssociationType,
      associatedId: string,
      file: File,
    ): Promise<Attachment> => {
      const formData = new FormData()
      formData.append("associated_type", associatedType)
      formData.append("associated_id", associatedId)
      formData.append("file", file)
      const res = await apiFetch("/api/attachments", { method: "POST", body: formData })
      if (!res.ok) {
        const body = await res.json().catch(() => ({ detail: res.statusText }))
        throw new ApiError(res.status, body.detail ?? res.statusText)
      }
      return res.json() as Promise<Attachment>
    },
    delete: (id: string) => request<void>(`/attachments/${id}`, { method: "DELETE" }),
    downloadUrl: (id: string) => `/api/attachments/${id}/download`,
    previewUrl: (id: string) => `/api/attachments/${id}/preview`,
  },
  settings: {
    get: (familyId: string) => request<Settings>(`/settings?family_id=${familyId}`),
    update: (familyId: string, data: Partial<Settings>) =>
      request<Settings>(`/settings?family_id=${familyId}`, {
        method: "PATCH",
        body: JSON.stringify(data),
      }),
    uploadReportLogo: async (familyId: string, file: File): Promise<Settings> => {
      const formData = new FormData()
      formData.append("file", file)
      const res = await apiFetch(`/api/settings/report-logo?family_id=${familyId}`, {
        method: "POST",
        body: formData,
      })
      if (!res.ok) {
        const body = await res.json().catch(() => ({ detail: res.statusText }))
        throw new ApiError(res.status, body.detail ?? res.statusText)
      }
      return res.json() as Promise<Settings>
    },
    deleteReportLogo: (familyId: string) =>
      request<Settings>(`/settings/report-logo?family_id=${familyId}`, { method: "DELETE" }),
  },
  graduationPlan: {
    get: (studentId: string) =>
      request<GraduationPlan>(`/graduation-plan?student_id=${studentId}`),
    addCategory: (studentId: string, data: CategoryFields) =>
      request<GraduationPlan>("/graduation-plan/categories", {
        method: "POST",
        body: JSON.stringify({ student_id: studentId, ...data }),
      }),
    updateCategory: (id: string, data: CategoryFields) =>
      request<GraduationPlan>(`/graduation-plan/categories/${id}`, {
        method: "PUT",
        body: JSON.stringify(data),
      }),
    deleteCategory: (id: string) =>
      request<void>(`/graduation-plan/categories/${id}`, { method: "DELETE" }),
  },
  reportingPeriods: {
    list: (familyId: string) =>
      request<ReportingPeriod[]>(`/reporting-periods?family_id=${familyId}`),
    create: (familyId: string, data: ReportingPeriodFields) =>
      request<ReportingPeriod>("/reporting-periods", {
        method: "POST",
        body: JSON.stringify({ family_id: familyId, ...data }),
      }),
    update: (id: string, data: ReportingPeriodFields) =>
      request<ReportingPeriod>(`/reporting-periods/${id}`, {
        method: "PUT",
        body: JSON.stringify(data),
      }),
    delete: (id: string) => request<void>(`/reporting-periods/${id}`, { method: "DELETE" }),
  },
  search: (params: Record<string, string>) =>
    request<{ groups: SearchGroup[] }>(`/search?${new URLSearchParams(params)}`),
  readingLog: {
    list: (studentId: string) => request<Book[]>(`/reading-log?student_id=${studentId}`),
    add: (studentId: string, data: BookFields) =>
      request<Book>("/reading-log", {
        method: "POST",
        body: JSON.stringify({ student_id: studentId, ...data }),
      }),
    update: (id: string, data: BookFields) =>
      request<Book>(`/reading-log/${id}`, { method: "PUT", body: JSON.stringify(data) }),
    delete: (id: string) => request<void>(`/reading-log/${id}`, { method: "DELETE" }),
  },
  imports: {
    preview: (file: File) => upload<ImportSummary>("/import/preview", file),
    create: (file: File) => upload<ImportSummary>("/import", file),
  },
  auth: {
    status: () => request<AuthStatus>("/auth/status"),
    login: (password: string) =>
      request<void>("/auth/login", { method: "POST", body: JSON.stringify({ password }) }),
    logout: () => request<void>("/auth/logout", { method: "POST" }),
    setPassword: (password: string, currentPassword?: string) =>
      request<void>("/auth/password", {
        method: "POST",
        body: JSON.stringify({ password, current_password: currentPassword }),
      }),
    disable: (currentPassword: string) =>
      request<void>("/auth/disable", {
        method: "POST",
        body: JSON.stringify({ current_password: currentPassword }),
      }),
    createReadToken: () => request<{ token: string }>("/auth/read-token", { method: "POST" }),
    deleteReadToken: () => request<void>("/auth/read-token", { method: "DELETE" }),
  },
  version: {
    get: () => request<{ version: string }>("/version"),
  },
  routine: {
    items: (studentId: string) =>
      request<RoutineItem[]>(`/routine/items?student_id=${studentId}`),
    create: (studentId: string, data: RoutineItemFields) =>
      request<RoutineItem>("/routine/items", {
        method: "POST",
        body: JSON.stringify({ student_id: studentId, ...data }),
      }),
    update: (id: string, data: RoutineItemFields) =>
      request<RoutineItem>(`/routine/items/${id}`, { method: "PUT", body: JSON.stringify(data) }),
    delete: (id: string) => request<void>(`/routine/items/${id}`, { method: "DELETE" }),
    reorder: (studentId: string, itemIds: string[]) =>
      request<RoutineItem[]>("/routine/order", {
        method: "PUT",
        body: JSON.stringify({ student_id: studentId, item_ids: itemIds }),
      }),
    day: (studentId: string, date: string) =>
      request<RoutineDay>(`/routine/day?student_id=${studentId}&date=${date}`),
    skip: (id: string, date: string) =>
      request<void>(`/routine/items/${id}/skips/${date}`, { method: "PUT" }),
    unskip: (id: string, date: string) =>
      request<void>(`/routine/items/${id}/skips/${date}`, { method: "DELETE" }),
    repeat: (studentId: string, date: string) =>
      request<{ created_count: number; source_date: string | null }>("/routine/repeat", {
        method: "POST",
        body: JSON.stringify({ student_id: studentId, date }),
      }),
  },
  admin: {
    factoryResetStatus: () => request<{ enabled: boolean }>("/admin/factory-reset"),
    // Call only after the user has confirmed: the server erases everything on this value.
    factoryReset: (confirm: string) =>
      request<{ backup: string }>("/admin/factory-reset", {
        method: "POST",
        body: JSON.stringify({ confirm }),
      }),
  },
}

export { ApiError }
