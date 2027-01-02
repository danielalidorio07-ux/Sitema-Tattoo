import { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  addDays,
  formatDateISO,
  formatMonthYear,
  formatWeekdayLong,
  parseISODate,
} from '../utils/format';

interface DatePickerPopoverProps {
  selectedDate: string; // YYYY-MM-DD
  onSelectDate: (iso: string) => void;
  countsByDate?: Map<string, number>;
}

const WEEKDAYS = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'];

export function DatePickerPopover({
  selectedDate,
  onSelectDate,
  countsByDate,
}: DatePickerPopoverProps) {
  const [open, setOpen] = useState(false);
  const initialDate = parseISODate(selectedDate);
  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());
  const containerRef = useRef<HTMLDivElement>(null);

  const todayIso = formatDateISO(new Date());

  // Sync popover month when opened
  useEffect(() => {
    if (open) {
      const d = parseISODate(selectedDate);
      setViewYear(d.getFullYear());
      setViewMonth(d.getMonth());
    }
  }, [open, selectedDate]);

  // Close on outside click or Escape
  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const calendarCells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1);
    const startOffset = (firstDay.getDay() + 6) % 7;
    const start = new Date(viewYear, viewMonth, 1 - startOffset);
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return {
        iso: formatDateISO(d),
        dayNumber: d.getDate(),
        inCurrentMonth: d.getMonth() === viewMonth,
      };
    });
  }, [viewYear, viewMonth]);

  const changeMonth = (dir: -1 | 1) => {
    const next = new Date(viewYear, viewMonth + dir, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  const handlePick = (iso: string) => {
    onSelectDate(iso);
    setOpen(false);
  };

  const presets = [
    { label: 'Ontem', iso: addDays(todayIso, -1) },
    { label: 'Hoje', iso: todayIso },
    { label: 'Amanhã', iso: addDays(todayIso, 1) },
    { label: 'Em 7 dias', iso: addDays(todayIso, 7) },
    { label: 'Em 15 dias', iso: addDays(todayIso, 15) },
  ];

  return (
    <div ref={containerRef} className="relative min-w-0 flex-1">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-md border border-[#25252C] bg-[#0B0B0D] hover:border-[#D4AF37]/50 transition-colors text-left group"
      >
        <span className="flex items-center gap-2 min-w-0">
          <Calendar className="h-3.5 w-3.5 text-[#D4AF37] shrink-0" />
          <span className="truncate font-display text-sm font-semibold text-[#F5F3EE] group-hover:text-[#D4AF37] transition-colors">
            {formatWeekdayLong(selectedDate)}
          </span>
        </span>
        <ChevronDown
          className={`h-4 w-4 text-[#A6A29A] shrink-0 transition-transform ${
            open ? 'rotate-180 text-[#D4AF37]' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Selecionar data"
          className="absolute left-0 sm:left-auto sm:right-0 mt-2 z-40 w-[min(92vw,420px)] rounded-lg border border-[#332D1B] bg-[#141418] shadow-2xl overflow-hidden"
        >
          <div className="flex flex-col sm:flex-row">
            {/* Quick presets sidebar (Meta style) */}
            <div className="flex sm:flex-col gap-1 p-2.5 border-b sm:border-b-0 sm:border-r border-[#25252C] bg-[#0F0F12] overflow-x-auto sm:w-28 shrink-0">
              {presets.map((p) => {
                const active = p.iso === selectedDate;
                return (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => handlePick(p.iso)}
                    className={`px-2.5 py-1.5 text-xs text-left rounded transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#1D190F] text-[#D4AF37] font-medium'
                        : 'text-[#A6A29A] hover:text-[#F5F3EE] hover:bg-[#19191E]'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>

            {/* Calendar grid */}
            <div className="flex-1 p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => changeMonth(-1)}
                  aria-label="Mês anterior"
                  className="p-1.5 rounded text-[#A6A29A] hover:text-[#D4AF37] hover:bg-[#1D190F] transition-colors"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="font-display text-xs font-semibold text-[#F5F3EE] whitespace-nowrap">
                  {formatMonthYear(viewYear, viewMonth)}
                </span>
                <button
                  type="button"
                  onClick={() => changeMonth(1)}
                  aria-label="Próximo mês"
                  className="p-1.5 rounded text-[#A6A29A] hover:text-[#D4AF37] hover:bg-[#1D190F] transition-colors"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-7 gap-1 text-center">
                {WEEKDAYS.map((w, idx) => (
                  <div
                    key={idx}
                    className="py-1 text-[10px] font-medium text-[#78746C]"
                  >
                    {w}
                  </div>
                ))}

                {calendarCells.map((cell) => {
                  const isSelected = cell.iso === selectedDate;
                  const isToday = cell.iso === todayIso;
                  const aptCount = countsByDate?.get(cell.iso) || 0;
                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      onClick={() => handlePick(cell.iso)}
                      title={
                        aptCount > 0
                          ? `${aptCount} ${aptCount === 1 ? 'sessão' : 'sessões'} neste dia`
                          : undefined
                      }
                      className={`relative h-8 w-full rounded flex flex-col items-center justify-center font-mono text-xs tabular-nums transition-colors ${
                        isSelected
                          ? 'bg-[#D4AF37] text-[#0B0B0D] font-semibold'
                          : isToday
                            ? 'border border-[#D4AF37]/60 text-[#D4AF37] font-medium hover:bg-[#1D190F]'
                            : cell.inCurrentMonth
                              ? 'text-[#F5F3EE] hover:bg-[#1E1E24]'
                              : 'text-[#55524C] hover:bg-[#18181D]'
                      }`}
                    >
                      <span>{cell.dayNumber}</span>
                      {aptCount > 0 && (
                        <span
                          aria-hidden="true"
                          className={`absolute bottom-0.5 h-1 w-1 rounded-full ${
                            isSelected ? 'bg-[#0B0B0D]' : 'bg-[#D4AF37]'
                          }`}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
