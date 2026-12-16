import { useState } from "react";
import { format, parseISO } from "date-fns";
import { CalendarDays } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { cn, torontoParts } from "@/lib/utils";

export function DateField({
  value,
  onChange,
  min,
  isClosed,
  placeholder = "Pick a date",
  className,
  "aria-label": ariaLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  min?: string;
  /** "YYYY-MM-DD" -> true when that day can't be picked. */
  isClosed?: (date: string) => boolean;
  placeholder?: string;
  className?: string;
  "aria-label"?: string;
}) {
  const [open, setOpen] = useState(false);
  const selected = value ? parseISO(value) : undefined;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={ariaLabel ?? placeholder}
          className={cn("field flex items-center gap-2 text-left", className)}
        >
          <CalendarDays className="h-4 w-4 shrink-0 text-primary" />
          <span className={cn(!selected && "text-muted-foreground")}>
            {selected ? format(selected, "MMM d, yyyy") : placeholder}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={selected}
          {...(selected ? { defaultMonth: selected } : {})}
          onSelect={(d) => {
            if (d) {
              onChange(format(d, "yyyy-MM-dd"));
              setOpen(false);
            }
          }}
          disabled={[
            { before: parseISO(min ?? torontoParts(new Date()).date) },
            ...(isClosed ? [(d: Date) => isClosed(format(d, "yyyy-MM-dd"))] : []),
          ]}
        />
      </PopoverContent>
    </Popover>
  );
}
