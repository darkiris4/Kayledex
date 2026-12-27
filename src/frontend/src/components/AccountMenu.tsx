import { Link } from "react-router-dom"
import { ChevronsUpDown, GraduationCap, LogOut, Moon, Settings, Sun } from "lucide-react"
import { useAuth } from "@/context/AuthContext"
import { useStudents } from "@/context/StudentContext"
import { useTheme } from "@/context/ThemeContext"
import { api, type Student } from "@/lib/api"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

function Avatar({ student }: { student: Student }) {
  return (
    <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full border bg-muted text-sm font-medium">
      {student.photo_path ? (
        <img
          src={`${api.students.photoUrl(student.id)}?v=${student.photo_path}`}
          alt=""
          className="size-full object-cover"
        />
      ) : (
        student.name.charAt(0).toUpperCase()
      )}
    </span>
  )
}

// The student switcher and the way to Settings: an avatar in the phone header, or a
// named row at the foot of the sidebar.
export function AccountMenu({ variant }: { variant: "header" | "sidebar" }) {
  const { students, activeStudent, setActiveStudentId } = useStudents()
  const { theme, toggleTheme } = useTheme()
  const { status, signOut } = useAuth()

  if (!activeStudent) return null

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Account and student: ${activeStudent.name}`}
        className={`flex min-h-11 min-w-0 items-center gap-2 rounded-lg px-1 text-sm font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 ${
          variant === "sidebar" ? "w-full" : ""
        }`}
      >
        <Avatar student={activeStudent} />
        <span className={`truncate ${variant === "sidebar" ? "flex-1 text-left" : "max-w-32"}`}>
          {activeStudent.name}
        </span>
        {variant === "sidebar" && <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" />}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align={variant === "header" ? "end" : "start"}
        side={variant === "header" ? "bottom" : "top"}
        className="w-60"
      >
        <DropdownMenuLabel>Student</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={activeStudent.id} onValueChange={setActiveStudentId}>
          {students.map((student) => (
            <DropdownMenuRadioItem key={student.id} value={student.id}>
              {student.name}
              {student.grade_level ? ` — ${student.grade_level}` : ""}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/settings/students">
            <GraduationCap />
            Manage students
          </Link>
        </DropdownMenuItem>
        {variant === "header" && (
          <DropdownMenuItem asChild>
            <Link to="/settings">
              <Settings />
              Settings
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={toggleTheme}>
          {theme === "dark" ? <Sun /> : <Moon />}
          {theme === "dark" ? "Light mode" : "Dark mode"}
        </DropdownMenuItem>
        {status.enabled && (
          <DropdownMenuItem onSelect={signOut}>
            <LogOut />
            Sign out
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
