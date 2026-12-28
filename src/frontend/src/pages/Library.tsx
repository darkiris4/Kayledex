import { useCallback, useEffect, useState } from "react"
import { useStudents } from "@/context/StudentContext"
import { api, type Curriculum, type Subject } from "@/lib/api"
import { useOnDeleted } from "@/lib/undo"
import { CurriculumLibrary } from "@/components/CurriculumLibrary"
import { PageHeader, Screen } from "@/components/ui/page"
import { BackToSettings } from "@/pages/SettingsHome"

// The family's reusable curricula, which each student takes a copy of.
export function Library() {
  const { activeStudent } = useStudents()
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [library, setLibrary] = useState<Curriculum[]>([])
  const familyId = activeStudent?.family_id

  const reload = useCallback(() => {
    if (!familyId) return
    api.curricula.list(familyId).then(setLibrary)
    api.subjects.list(familyId).then(setSubjects)
  }, [familyId])

  useEffect(() => {
    reload()
  }, [reload])

  useOnDeleted(reload)

  return (
    <Screen>
      <BackToSettings />
      <PageHeader account={false} title="Curriculum library" />
      <CurriculumLibrary library={library} subjects={subjects} onChanged={reload} />
    </Screen>
  )
}
