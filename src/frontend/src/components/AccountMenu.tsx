import { Link } from "react-router-dom"
import { ChevronDown, GraduationCap, LogOut, Moon, Search, Settings, Sun } from "lucide-react"
import { useAuth } from "@/context/AuthContext"
import { useStudents } from "@/context/StudentContext"
import { useTheme } from "@/context/ThemeContext"
import { api, type Student } from "@/lib/api"
import { gradeName } from "@/lib/gradeLevels"
import { cn } from "@/lib/utils"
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

function Avatar({ student, small }: { student: Student; small?: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-soft font-round font-bold text-primary",
        small ? "size-8 text-sm" : "size-10",
      )}
    >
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
        className={
          variant === "sidebar"
            ? "flex min-h-13 w-full items-center gap-2.5 rounded-lg bg-muted px-2.5 py-2 text-left"
            : "flex size-11 shrink-0 items-center justify-center rounded-full"
        }
      >
        <Avatar student={activeStudent} />
        {variant === "sidebar" && (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{activeStudent.name}</span>
              {activeStudent.grade_level && (
                <span className="block truncate text-xs text-muted-foreground">
                  {gradeName(activeStudent.grade_level)} this year
                </span>
              )}
            </span>
            <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
          </>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align={variant === "header" ? "end" : "start"}
        side="bottom"
        className="w-60"
      >
        <DropdownMenuLabel>Student</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={activeStudent.id} onValueChange={setActiveStudentId}>
          {students.map((student) => (
            <DropdownMenuRadioItem key={student.id} value={student.id}>
              <Avatar student={student} small />
              <span className="min-w-0 break-words">
                {student.name}
                {student.grade_level ? ` · ${gradeName(student.grade_level)}` : ""}
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        {variant === "header" && (
          <DropdownMenuItem asChild>
            <Link to="/search">
              <Search />
              Search
            </Link>
          </DropdownMenuItem>
        )}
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
