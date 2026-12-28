import { undo, holdDelete, resumeDelete, useNotices } from "@/lib/undo"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

// The deletions that can still be undone. It is placed once in the page and once in each
// dialog, since a dialog keeps clicks and focus to itself.
export function UndoNotices({ className }: { className?: string }) {
  const notices = useNotices()
  if (notices.length === 0) return null
  return (
    <div className={cn("pointer-events-none z-50 flex flex-col items-center gap-2", className)}>
      {notices.map((notice) => (
        <div
          key={notice.key}
          role="status"
          className="pointer-events-auto flex w-full max-w-sm items-center justify-between gap-3 rounded-full bg-foreground py-1 pr-1 pl-4.5 text-[14.5px] font-semibold text-background shadow-lg"
          onPointerEnter={() => holdDelete(notice.key)}
          onPointerLeave={() => resumeDelete(notice.key)}
          onFocus={() => holdDelete(notice.key)}
          onBlur={() => resumeDelete(notice.key)}
        >
          <span className="min-w-0 break-words">{notice.message}</span>
          <Button
            variant="ghost"
            className="min-h-11 shrink-0 font-bold text-background hover:bg-background/15 hover:text-background dark:hover:bg-background/15"
            onClick={() => undo(notice.key)}
          >
            {notice.failed ? "Dismiss" : "Undo"}
          </Button>
        </div>
      ))}
    </div>
  )
}
