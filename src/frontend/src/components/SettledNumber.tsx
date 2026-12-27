import { useSettled } from "@/lib/useSettled"

interface SettledNumberProps {
  value: number
  // Applied to the value on its way, rounded to the decimals of the final one.
  format?: (value: number) => string
}

export function SettledNumber({ value, format = String }: SettledNumberProps) {
  const places = Number.isInteger(value) ? 0 : 1
  return format(Number(useSettled(value).toFixed(places)))
}
