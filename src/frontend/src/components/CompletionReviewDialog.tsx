import { useCallback, useEffect, useState } from "react"
import { api, type CompletionReview, type Enrollment, type NextCurriculum } from "@/lib/api"
import { toDateString } from "@/lib/dates"
import { formatMinutes } from "@/lib/format"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { AddCurriculumDialog } from "@/components/AddCurriculumDialog"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog"

interface CompletionReviewDialogProps {
  enrollment: Enrollment
  familyId: string
  onChanged: () => void
  onClose: () => void
}

// The review of a curriculum that is finished or being finished early: whether it is
// complete, whether it fulfils a course, a note, and what follows it. Each is answered
// on its own, and nothing is recorded without being asked for.
export function CompletionReviewDialog({
  enrollment,
  familyId,
  onChanged,
  onClose,
}: CompletionReviewDialogProps) {
  const [review, setReview] = useState<CompletionReview | null>(null)
  const [completedDate, setCompletedDate] = useState(toDateString(new Date()))
  const [title, setTitle] = useState("")
  const [declined, setDeclined] = useState(false)
  const [note, setNote] = useState("")
  const [creating, setCreating] = useState<Awaited<ReturnType<typeof loadLibrary>> | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loadLibrary = useCallback(async () => {
    const [subjects, library] = await Promise.all([
      api.subjects.list(familyId),
      api.curricula.list(familyId),
    ])
    return { subjects, library }
  }, [familyId])

  const reload = useCallback(
    () =>
      api.completionReview.get(enrollment.id).then((loaded) => {
        setReview(loaded)
        // A name already typed is kept when something else in the review is saved.
        setTitle((typed) => typed || loaded.suggested_title)
      }),
    [enrollment.id],
  )

  useEffect(() => {
    reload().catch((err) => setError(err instanceof Error ? err.message : "Failed to load"))
  }, [reload])

  async function run(action: () => Promise<unknown>) {
    setSaving(true)
    setError(null)
    try {
      await action()
      await reload()
      onChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save")
    } finally {
      setSaving(false)
    }
  }

  function start(next: NextCurriculum) {
    run(async () => {
      await api.enrollments.create({
        student_id: enrollment.student_id,
        curriculum_id: next.curriculum_id,
        predecessor_id: enrollment.id,
      })
      onClose()
    })
  }

  if (creating) {
    return (
      <AddCurriculumDialog
        familyId={familyId}
        studentId={enrollment.student_id}
        subjects={creating.subjects}
        library={creating.library}
        onAdded={() => {
          loadLibrary().then((loaded) => setCreating((open) => open && loaded))
          onChanged()
        }}
        follows={enrollment}
        onStarted={onClose}
        onClose={() => setCreating(null)}
      />
    )
  }

  const completed = review?.completed_date != null
  const evidence = review?.evidence
  const next = review ? [...review.next_from_history, ...review.next_from_library] : []

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md"
        aria-describedby={undefined}
      >
        <DialogHeader>
          <DialogTitle className="pr-8 leading-snug break-words">
            Completion review: {enrollment.name}
          </DialogTitle>
        </DialogHeader>

        {review && evidence && (
          <div className="flex min-w-0 flex-col gap-5">
            <section aria-label="Is it complete?" className="flex flex-col gap-2">
              <h3 className="text-xs font-semibold tracking-[0.05em] text-muted-foreground uppercase">Is it complete?</h3>
              <ul className="text-muted-foreground">
                {enrollment.tracking === "lessons" && (
                  <li>
                    {evidence.lessons_completed} of {evidence.lessons_total}{" "}
                    {evidence.lessons_total === 1 ? "lesson" : "lessons"} done
                    {evidence.lessons_mastered > 0 && `, ${evidence.lessons_mastered} mastered`}
                    {evidence.lessons_excused > 0 && `, ${evidence.lessons_excused} excused`}
                  </li>
                )}
                {enrollment.tracking === "goal" && enrollment.goal_hours != null && (
                  <li>Goal: {enrollment.goal_hours} hours</li>
                )}
                <li>
                  {evidence.scored_assignments === 0
                    ? "No scored work"
                    : `${evidence.scored_assignments} scored assignment${
                        evidence.scored_assignments === 1 ? "" : "s"
                      }`}
                  {evidence.grade_percentage != null &&
                    ` · grade ${evidence.grade_percentage}%${
                      evidence.grade_letter ? ` (${evidence.grade_letter})` : ""
                    }`}
                </li>
                <li>{formatMinutes(evidence.minutes_logged)} logged</li>
              </ul>

              {review.outstanding.length > 0 && (
                <div className="flex flex-col gap-2 rounded-lg border p-3">
                  <p>
                    {review.outstanding.length} lesson
                    {review.outstanding.length === 1 ? "" : "s"} outstanding
                    {evidence.lessons_skipped > 0 && ` (${evidence.lessons_skipped} skipped)`}
                  </p>
                  <ul className="max-h-28 overflow-y-auto text-muted-foreground">
                    {review.outstanding.map((lesson) => (
                      <li key={lesson.number} className="break-words">
                        {lesson.number}. {lesson.name}
                      </li>
                    ))}
                  </ul>
                  <Button
                    variant="outline"
                    className="self-start"
                    disabled={saving}
                    onClick={() => run(() => api.completionReview.excuseRest(enrollment.id))}
                  >
                    Excuse the rest
                  </Button>
                </div>
              )}

              {completed ? (
                <p className="font-medium">Completed {review.completed_date}</p>
              ) : (
                <div className="flex flex-wrap items-center gap-2 pointer-coarse:gap-3">
                  <Input
                    type="date"
                    aria-label="Completion date"
                    className="w-auto"
                    value={completedDate}
                    onChange={(e) => setCompletedDate(e.target.value)}
                  />
                  <Button
                    disabled={saving || !completedDate}
                    onClick={() =>
                      run(() => api.completionReview.complete(enrollment.id, completedDate))
                    }
                  >
                    Mark complete
                  </Button>
                </div>
              )}
            </section>

            <section aria-label="Does it fulfil a course?" className="flex flex-col gap-2">
              <h3 className="text-xs font-semibold tracking-[0.05em] text-muted-foreground uppercase">Does it fulfil a course?</h3>
              {review.course_record ? (
                <p className="break-words">Recorded as {review.course_record.title}</p>
              ) : !completed ? (
                <p className="text-muted-foreground">
                  A course can be recorded once the curriculum is complete.
                </p>
              ) : declined ? (
                <p className="text-muted-foreground">
                  No course recorded. One can be added later under Records.
                </p>
              ) : (
                <>
                  <Input
                    aria-label="Course name"
                    maxLength={200}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                  <div className="flex flex-wrap gap-2 pointer-coarse:gap-3">
                    <Button
                      disabled={saving || !title.trim()}
                      onClick={() => run(() => api.courseRecords.create(enrollment.id, title))}
                    >
                      Record course
                    </Button>
                    <Button variant="outline" onClick={() => setDeclined(true)}>
                      No
                    </Button>
                  </div>
                </>
              )}
            </section>

            <section aria-label="Add a note" className="flex flex-col gap-2">
              <h3 className="text-xs font-semibold tracking-[0.05em] text-muted-foreground uppercase">Add a note (optional)</h3>
              {review.notes.map((saved) => (
                <p key={saved.id} className="break-words text-muted-foreground">
                  {saved.date}: {saved.text}
                </p>
              ))}
              <Textarea
                aria-label="Note"
                maxLength={2000}
                placeholder="What the student can do now"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
              <Button
                variant="outline"
                className="self-start"
                disabled={saving || !note.trim()}
                onClick={() =>
                  run(async () => {
                    await api.subjectNotes.create({ enrollment_id: enrollment.id, text: note })
                    setNote("")
                  })
                }
              >
                Save note
              </Button>
            </section>

            {completed && (
              <section aria-label="What comes next?" className="flex flex-col gap-2">
                <h3 className="text-xs font-semibold tracking-[0.05em] text-muted-foreground uppercase">What comes next?</h3>
                {next.length > 0 && (
                  <ul className="flex flex-col divide-y">
                    {next.map((entry, index) => (
                      <li
                        key={entry.curriculum_id}
                        className="flex items-center justify-between gap-2 py-2"
                      >
                        <span className="min-w-0 break-words">
                          {entry.name}
                          <span className="block text-xs text-muted-foreground">
                            {[
                              index < review.next_from_history.length
                                ? "Started after this one before"
                                : null,
                              entry.publisher,
                              entry.grade_level,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        </span>
                        <Button
                          variant="outline"
                          aria-label={`Start ${entry.name}`}
                          disabled={saving}
                          onClick={() => start(entry)}
                        >
                          Start
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
                <Button
                  variant="outline"
                  className="self-start"
                  onClick={() => loadLibrary().then(setCreating)}
                >
                  Create a new curriculum
                </Button>
              </section>
            )}
          </div>
        )}

        {error && <p className="text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {completed ? "Done" : "Not now"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
