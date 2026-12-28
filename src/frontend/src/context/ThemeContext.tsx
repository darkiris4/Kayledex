import { createContext, useContext, useEffect, useState, type ReactNode } from "react"

type Theme = "light" | "dark"
export type ThemeChoice = Theme | "auto"
export type Accent = "default" | "blue" | "green" | "purple" | "rose"
export type Background = "none" | "warm" | "cool" | "pink" | "sky" | "purple" | "orange"

const THEME_KEY = "homeschool.theme"
const ACCENT_KEY = "homeschool.accent"
const BACKGROUND_KEY = "homeschool.background"

const DARK_QUERY = "(prefers-color-scheme: dark)"

function getInitialChoice(): ThemeChoice {
  const stored = localStorage.getItem(THEME_KEY)
  return stored === "light" || stored === "dark" ? stored : "auto"
}

function getInitialAccent(): Accent {
  const stored = localStorage.getItem(ACCENT_KEY)
  return stored === "blue" || stored === "green" || stored === "purple" || stored === "rose"
    ? stored
    : "default"
}

const BACKGROUND_VALUES: Background[] = ["warm", "cool", "pink", "sky", "purple", "orange"]

function getInitialBackground(): Background {
  const stored = localStorage.getItem(BACKGROUND_KEY)
  return (BACKGROUND_VALUES as string[]).includes(stored ?? "") ? (stored as Background) : "none"
}

interface ThemeContextValue {
  // The colours in use, and what was chosen: "auto" follows the device.
  theme: Theme
  themeChoice: ThemeChoice
  setThemeChoice: (choice: ThemeChoice) => void
  toggleTheme: () => void
  accent: Accent
  setAccent: (accent: Accent) => void
  background: Background
  setBackground: (background: Background) => void
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [themeChoice, setThemeChoice] = useState<ThemeChoice>(getInitialChoice)
  const [deviceDark, setDeviceDark] = useState(() => window.matchMedia(DARK_QUERY).matches)
  const theme: Theme = themeChoice === "auto" ? (deviceDark ? "dark" : "light") : themeChoice
  const [accent, setAccent] = useState<Accent>(getInitialAccent)
  const [background, setBackground] = useState<Background>(getInitialBackground)

  useEffect(() => {
    const query = window.matchMedia(DARK_QUERY)
    const follow = () => setDeviceDark(query.matches)
    query.addEventListener("change", follow)
    return () => query.removeEventListener("change", follow)
  }, [])

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark")
  }, [theme])

  useEffect(() => {
    localStorage.setItem(THEME_KEY, themeChoice)
  }, [themeChoice])

  useEffect(() => {
    if (accent === "default") {
      document.documentElement.removeAttribute("data-accent")
    } else {
      document.documentElement.setAttribute("data-accent", accent)
    }
    localStorage.setItem(ACCENT_KEY, accent)
  }, [accent])

  useEffect(() => {
    if (background === "none") {
      document.body.removeAttribute("data-bg")
    } else {
      document.body.setAttribute("data-bg", background)
    }
    localStorage.setItem(BACKGROUND_KEY, background)
  }, [background])

  return (
    <ThemeContext.Provider
      value={{
        theme,
        themeChoice,
        setThemeChoice,
        toggleTheme: () => setThemeChoice(theme === "dark" ? "light" : "dark"),
        accent,
        setAccent,
        background,
        setBackground,
      }}
    >
      {children}
    </ThemeContext.Provider>
  )
}

export function useTheme() {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error("useTheme must be used within a ThemeProvider")
  return ctx
}
