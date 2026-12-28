import { useCallback, useEffect, useState } from "react"
import { useStudents } from "@/context/StudentContext"
import { api, type Book } from "@/lib/api"
import { fromDateString } from "@/lib/dates"
import { deleteWithUndo, useDeleted, useOnDeleted } from "@/lib/undo"
import { ActionMenu } from "@/components/ActionMenu"
import { BookDialog } from "@/components/BookDialog"
import { Button } from "@/components/ui/button"
import { Plus } from "lucide-react"
import { BackLink, Group, PageHeader, Screen, Section, Tile } from "@/components/ui/page"

function dated(value: string): string {
  return fromDateString(value).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  })
}

function dates(book: Book): string | null {
  if (book.finished_date) {
    const finished = dated(book.finished_date)
    return book.started_date ? `${dated(book.started_date)} to ${finished}` : `Finished ${finished}`
  }
  return book.started_date ? `Started ${dated(book.started_date)}` : null
}

// The books a student is reading and has read.
export function Reading() {
  const { activeStudent } = useStudents()
  const [books, setBooks] = useState<Book[] | null>(null)
  // "new" while adding.
  const [editing, setEditing] = useState<Book | "new" | null>(null)
  const deleted = useDeleted()

  const reload = useCallback(() => {
    if (!activeStudent) return
    api.readingLog.list(activeStudent.id).then(setBooks)
  }, [activeStudent])

  useEffect(() => {
    setBooks(null)
    reload()
  }, [reload])

  useOnDeleted(reload)

  if (!activeStudent || !books) return null

  const shown = books.filter((book) => !deleted(`book:${book.id}`))
  const groups = [
    { title: "Reading", books: shown.filter((book) => !book.finished_date) },
    { title: "Finished", books: shown.filter((book) => book.finished_date) },
  ].filter((group) => group.books.length > 0)

  return (
    <Screen>
      <BackLink to="/compliance">Records</BackLink>
      <PageHeader
        account={false}
        title="Reading log"
        sub={activeStudent.name}
        actions={
          <Button onClick={() => setEditing("new")}>
            <Plus />
            Add book
          </Button>
        }
      />

      {groups.length === 0 && (
        <p className="px-4 text-muted-foreground">
          No books yet. List what {activeStudent.name} reads, with dates and notes if wanted.
        </p>
      )}

      {groups.map((group) => (
        <Section key={group.title} label={group.title} title={group.title} aside={group.books.length}>
          <Group>
            {group.books.map((book) => (
              <li key={book.id} className="flex min-h-14 items-center gap-3 py-2 pr-2 pl-4">
                <Tile color="#f0704e">{book.title.charAt(0).toUpperCase()}</Tile>
                <div className="min-w-0 flex-1 break-words">
                  <p className="font-semibold">{book.title}</p>
                  <p className="text-[13px] text-muted-foreground">
                    {[book.author, dates(book)].filter(Boolean).join(" · ")}
                  </p>
                  {book.notes && (
                    <p className="text-[13px] whitespace-pre-line text-muted-foreground">{book.notes}</p>
                  )}
                </div>
                <ActionMenu
                  label={`Actions for ${book.title}`}
                  actions={[
                    { label: "Edit", onSelect: () => setEditing(book) },
                    {
                      label: "Remove",
                      destructive: true,
                      onSelect: () =>
                        deleteWithUndo({
                          key: `book:${book.id}`,
                          message: `Removed "${book.title}"`,
                          remove: () => api.readingLog.delete(book.id),
                        }),
                    },
                  ]}
                />
              </li>
            ))}
          </Group>
        </Section>
      ))}

      {editing && (
        <BookDialog
          studentId={activeStudent.id}
          book={editing === "new" ? undefined : editing}
          onSaved={reload}
          onClose={() => setEditing(null)}
        />
      )}
    </Screen>
  )
}
