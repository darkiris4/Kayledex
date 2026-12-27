import { useCallback, useEffect, useState } from "react"
import { useStudents } from "@/context/StudentContext"
import { api, type Book } from "@/lib/api"
import { fromDateString } from "@/lib/dates"
import { deleteWithUndo, useDeleted, useOnDeleted } from "@/lib/undo"
import { ActionMenu } from "@/components/ActionMenu"
import { BookDialog } from "@/components/BookDialog"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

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
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">Reading log</h2>
        <Button size="sm" variant="outline" onClick={() => setEditing("new")}>
          + Add Book
        </Button>
      </div>

      {groups.length === 0 && (
        <p className="text-sm text-muted-foreground">
          No books yet. List what {activeStudent.name} reads, with dates and notes if wanted.
        </p>
      )}

      {groups.map((group) => (
        <Card key={group.title} role="region" aria-label={group.title}>
          <CardHeader>
            <CardTitle className="text-base">
              {group.title} ({group.books.length})
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col divide-y">
              {group.books.map((book) => (
                <li key={book.id} className="flex items-center justify-between gap-2 py-2">
                  <div className="min-w-0 break-words">
                    <p className="font-medium">{book.title}</p>
                    <p className="text-sm text-muted-foreground">
                      {[book.author, dates(book)].filter(Boolean).join(" · ")}
                    </p>
                    {book.notes && (
                      <p className="whitespace-pre-line text-sm text-muted-foreground">{book.notes}</p>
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
            </ul>
          </CardContent>
        </Card>
      ))}

      {editing && (
        <BookDialog
          studentId={activeStudent.id}
          book={editing === "new" ? undefined : editing}
          onSaved={reload}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}
