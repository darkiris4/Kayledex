import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom"
import { AuthGate } from "@/context/AuthContext"
import { StudentProvider, useStudents } from "@/context/StudentContext"
import { ThemeProvider } from "@/context/ThemeContext"
import { TooltipProvider } from "@/components/ui/tooltip"
import { AppShell } from "@/components/AppShell"
import { RecordsLayout } from "@/components/RecordsLayout"
import { Onboarding } from "@/pages/Onboarding"
import { Today } from "@/pages/Today"
import { Calendar } from "@/pages/Calendar"
import { Academics } from "@/pages/Academics"
import { Curriculum } from "@/pages/Curriculum"
import { Compliance } from "@/pages/Compliance"
import { Reports } from "@/pages/Reports"
import { Courses } from "@/pages/Courses"
import { Graduation } from "@/pages/Graduation"
import { Reading } from "@/pages/Reading"
import { Search } from "@/pages/Search"
import { Library } from "@/pages/Library"
import { Students } from "@/pages/Students"
import { Routine } from "@/pages/Routine"
import { Settings } from "@/pages/Settings"
import { SettingsHome } from "@/pages/SettingsHome"
import { UndoNotices } from "@/components/UndoNotices"
import { LoadError, LoadErrorMessage } from "@/components/LoadError"

function AppContent() {
  const { students, loading, failed, reload } = useStudents()

  // Only blank the screen on the true initial load. Once students have loaded once,
  // a background reloadContext() (e.g. from the Students page) must not unmount/remount
  // the whole app shell just because `loading` flips true again — that caused an actual
  // infinite mount->reload->unmount loop on the Students page.
  if (loading && students.length === 0) return null

  // Setup is only for an installation known to have no students.
  if (failed && students.length === 0) {
    return (
      <div className="mx-auto max-w-md px-4 py-12">
        <LoadErrorMessage onRetry={reload} />
      </div>
    )
  }

  if (students.length === 0) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12">
        <Onboarding onComplete={reload} />
      </div>
    )
  }

  return (
    <AppShell>
      {/* Before the routes, so that a dialog open on arrival is in front of it. */}
      <UndoNotices className="fixed inset-x-4 bottom-24 nav:bottom-6" />
      <LoadError />
      <Routes>
        <Route path="/" element={<Today />} />
        <Route path="/calendar" element={<Calendar />} />
        <Route path="/search" element={<Search />} />
        <Route path="/academics" element={<Academics />} />
        <Route path="/academics/:enrollmentId" element={<Curriculum />} />
        <Route element={<RecordsLayout />}>
          <Route path="/compliance" element={<Compliance />} />
          <Route path="/reports" element={<Reports />} />
          <Route path="/courses" element={<Courses />} />
          <Route path="/graduation" element={<Graduation />} />
          <Route path="/reading" element={<Reading />} />
        </Route>
        <Route path="/students" element={<Navigate to="/settings/students" replace />} />
        <Route path="/settings" element={<SettingsHome />} />
        <Route path="/settings/students" element={<Students />} />
        <Route path="/settings/routine" element={<Routine />} />
        <Route path="/settings/library" element={<Library />} />
        <Route path="/settings/:section" element={<Settings />} />
      </Routes>
    </AppShell>
  )
}

function App() {
  return (
    <ThemeProvider>
      <TooltipProvider>
        <AuthGate>
          <StudentProvider>
            <BrowserRouter>
              <AppContent />
            </BrowserRouter>
          </StudentProvider>
        </AuthGate>
      </TooltipProvider>
    </ThemeProvider>
  )
}

export default App
