import { useCallback, useEffect, useState } from "react"
import { useStudents } from "@/context/StudentContext"
import { api, type GraduationPlan, type PlanCategory, type PlanCourse, type Subject } from "@/lib/api"
import { creditText } from "@/lib/records"
import { ActionMenu } from "@/components/ActionMenu"
import { CategoryDialog } from "@/components/CategoryDialog"
import { Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { BackLink, PageHeader, Screen } from "@/components/ui/page"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"

function CourseList({ courses }: { courses: PlanCourse[] }) {
  return (
    <ul className="text-[13px] text-muted-foreground">
      {courses.map((course, index) => (
        <li key={index} className="break-words">
          {course.title} · {creditText(course.credit_earned)} · {course.year}
        </li>
      ))}
    </ul>
  )
}

// The student's own goal of credits by subject, filled by official course records.
export function Graduation() {
  const { activeStudent } = useStudents()
  const [plan, setPlan] = useState<GraduationPlan | null>(null)
  const [subjects, setSubjects] = useState<Subject[]>([])
  // "new" while adding.
  const [editing, setEditing] = useState<PlanCategory | "new" | null>(null)

  const reload = useCallback(() => {
    if (!activeStudent) return
    api.graduationPlan.get(activeStudent.id).then(setPlan)
    api.subjects.list(activeStudent.family_id).then(setSubjects)
  }, [activeStudent])

  useEffect(() => {
    setPlan(null)
    reload()
  }, [reload])

  if (!activeStudent || !plan) return null

  async function remove(category: PlanCategory) {
    if (!window.confirm(`Remove "${category.name}" from the plan? Course records stay.`)) return
    try {
      await api.graduationPlan.deleteCategory(category.id)
      reload()
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Failed to remove")
    }
  }

  return (
    <Screen>
      <BackLink to="/compliance">Records</BackLink>
      <PageHeader
        title="Graduation plan"
        sub={[
          activeStudent.name,
          plan.categories.length > 0 &&
            `${plan.earned} of ${creditText(plan.required)} earned`,
          plan.categories.length > 0 &&
            `${creditText(Math.round((plan.required - plan.earned) * 100) / 100)} remaining`,
        ]
          .filter(Boolean)
          .join(" · ")}
        actions={
          <Button onClick={() => setEditing("new")}>
            <Plus />
            Add category
          </Button>
        }
      />

      {plan.categories.length === 0 && (
        <p className="px-4 text-muted-foreground">
          Optional. Set how many credits {activeStudent.name} is to earn in each area, such as
          English or mathematics. Finalised course records with a credit count toward it.
        </p>
      )}

      {plan.categories.map((category) => (
        <Card key={category.id} role="region" aria-label={category.name}>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle className="min-w-0 text-base break-words">{category.name}</CardTitle>
            <ActionMenu
              label={`Actions for ${category.name}`}
              actions={[
                { label: "Edit", onSelect: () => setEditing(category) },
                { label: "Remove", onSelect: () => remove(category), destructive: true },
              ]}
            />
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            <Progress
              aria-label={`${category.name} credit earned`}
              value={Math.min(100, (category.earned / category.credits) * 100)}
            />
            <p className="text-sm">
              {category.earned} of {creditText(category.credits)} earned ·{" "}
              {creditText(category.remaining)} remaining
            </p>
            <CourseList courses={category.courses} />
            {category.in_progress.length > 0 && (
              <p className="text-sm break-words text-muted-foreground">
                In progress: {category.in_progress.join(", ")}
              </p>
            )}
            {category.subject_ids.length === 0 && (
              <p className="text-sm text-muted-foreground">
                No subject counts here yet. Edit the category to choose.
              </p>
            )}
          </CardContent>
        </Card>
      ))}

      {plan.categories.length > 0 && plan.years.length > 0 && (
        <Card role="region" aria-label="Credit by year">
          <CardHeader>
            <CardTitle className="text-base">Credit by year</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="text-sm">
              {plan.years.map((year) => (
                <li key={year.name} className="flex justify-between gap-2">
                  <span className="break-words">{year.name}</span>
                  <span className="shrink-0">{creditText(year.earned)}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {plan.categories.length > 0 && plan.unplanned.length > 0 && (
        <Card role="region" aria-label="Not in the plan">
          <CardHeader>
            <CardTitle className="text-base">Not in the plan</CardTitle>
          </CardHeader>
          <CardContent>
            <CourseList courses={plan.unplanned} />
          </CardContent>
        </Card>
      )}

      {editing && (
        <CategoryDialog
          studentId={activeStudent.id}
          subjects={subjects}
          categories={plan.categories}
          category={editing === "new" ? undefined : editing}
          onSaved={reload}
          onClose={() => setEditing(null)}
        />
      )}
    </Screen>
  )
}
