import { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  addDays,
  formatDateBR,
  formatDateISO,
  formatMonthYear,
  parseISODate,
} from '../utils/format';

interface DateRangePickerPopoverProps {
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  onApplyRange: (startIso: string, endIso: string) => void;
  countsByDate?: Map<string, number>;
  openSignal?: number; // increment to open popover programmatically
  triggerLabel?: string; // optional override for the closed button label
  highlight?: boolean; // highlight button when a custom range is active
}

const WEEKDAYS = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'];

export function getMonthRange(year: number, monthIndex: number): { start: string; end: string } {
  const first = new Date(year, monthIndex, 1);
  const last = new Date(year, monthIndex + 1, 0);
  return {
    start: formatDateISO(first),
    end: formatDateISO(last),
  };
}

function buildMonthCells(year: number, month: number) {
  const firstDay = new Date(year, month, 1);
  const startOffset = (firstDay.getDay() + 6) % 7;
  const start = new Date(year, month, 1 - startOffset);
  return Array.from({ length: 42 }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    return {
      iso: formatDateISO(d),
      dayNumber: d.getDate(),
      inCurrentMonth: d.getMonth() === month,
    };
  });
}

export function DateRangePickerPopover({
  startDate,
  endDate,
  onApplyRange,
  countsByDate,
  openSignal,
  triggerLabel,
  highlight = false,
}: DateRangePickerPopoverProps) {
  const [open, setOpen] = useState(Boolean(openSignal && openSignal > 0));
  const [draftStart, setDraftStart] = useState(startDate);
  const [draftEnd, setDraftEnd] = useState(endDate);
  const [pickingEnd, setPickingEnd] = useState(false);
  const [hoveredIso, setHoveredIso] = useState<string | null>(null);

  const initialAnchor = parseISODate(endDate || startDate);
  const [rightYear, setRightYear] = useState(initialAnchor.getFullYear());
  const [rightMonth, setRightMonth] = useState(initialAnchor.getMonth());
  const containerRef = useRef<HTMLDivElement>(null);
  const lastSignalRef = useRef<number | undefined>(openSignal);

  const today = new Date();
  const todayIso = formatDateISO(today);

  const syncViewToRange = (start: string, end: string) => {
    const anchor = parseISODate(end || start || todayIso);
    setRightYear(anchor.getFullYear());
    setRightMonth(anchor.getMonth());
  };

  // Open automatically whenever openSignal increments (e.g., clicking "Período" button)
  useEffect(() => {
    if (openSignal !== undefined && openSignal !== lastSignalRef.current) {
      lastSignalRef.current = openSignal;
      setDraftStart(startDate);
      setDraftEnd(endDate);
      setPickingEnd(false);
      setHoveredIso(null);
      syncViewToRange(startDate, endDate);
      setOpen(true);
    }
  }, [openSignal, startDate, endDate]);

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

  const leftMonthDate = useMemo(() => new Date(rightYear, rightMonth - 1, 1), [rightYear, rightMonth]);
  const leftYear = leftMonthDate.getFullYear();
  const leftMonth = leftMonthDate.getMonth();

  const leftCells = useMemo(() => buildMonthCells(leftYear, leftMonth), [leftYear, leftMonth]);
  const rightCells = useMemo(() => buildMonthCells(rightYear, rightMonth), [rightYear, rightMonth]);

  const changeMonth = (dir: -1 | 1) => {
    const next = new Date(rightYear, rightMonth + dir, 1);
    setRightYear(next.getFullYear());
    setRightMonth(next.getMonth());
  };

  const currentMonthRange = useMemo(
    () => getMonthRange(today.getFullYear(), today.getMonth()),
    [todayIso],
  );
  const lastMonthDate = useMemo(
    () => new Date(today.getFullYear(), today.getMonth() - 1, 1),
    [todayIso],
  );
  const lastMonthRange = useMemo(
    () => getMonthRange(lastMonthDate.getFullYear(), lastMonthDate.getMonth()),
    [lastMonthDate],
  );

  const presets = [
    { label: 'Hoje', start: todayIso, end: todayIso },
    { label: 'Últimos 7 dias', start: addDays(todayIso, -6), end: todayIso },
    { label: 'Últimos 14 dias', start: addDays(todayIso, -13), end: todayIso },
    { label: 'Últimos 30 dias', start: addDays(todayIso, -29), end: todayIso },
    { label: 'Este mês', start: currentMonthRange.start, end: currentMonthRange.end },
    { label: 'Mês passado', start: lastMonthRange.start, end: lastMonthRange.end },
  ];

  const handleToggleOpen = () => {
    if (!open) {
      setDraftStart(startDate);
      setDraftEnd(endDate);
      setPickingEnd(false);
      setHoveredIso(null);
      syncViewToRange(startDate, endDate);
      setOpen(true);
    } else {
      setOpen(false);
    }
  };

  const handleDayClick = (iso: string) => {
    if (!pickingEnd) {
      setDraftStart(iso);
      setDraftEnd(iso);
      setPickingEnd(true);
    } else {
      if (iso < draftStart) {
        setDraftEnd(draftStart);
        setDraftStart(iso);
      } else {
        setDraftEnd(iso);
      }
      setPickingEnd(false);
      setHoveredIso(null);
    }
  };

  const handlePresetClick = (start: string, end: string) => {
    setDraftStart(start);
    setDraftEnd(end);
    setPickingEnd(false);
    setHoveredIso(null);
    onApplyRange(start, end);
    setOpen(false);
  };

  const handleApply = () => {
    const start = draftStart <= draftEnd ? draftStart : draftEnd;
    const end = draftStart <= draftEnd ? draftEnd : draftStart;
    onApplyRange(start, end);
    setOpen(false);
  };

  const previewStart =
    pickingEnd && hoveredIso
      ? hoveredIso < draftStart
        ? hoveredIso
        : draftStart
      : draftStart <= draftEnd
        ? draftStart
        : draftEnd;

  const previewEnd =
    pickingEnd && hoveredIso
      ? hoveredIso < draftStart
        ? draftStart
        : hoveredIso
      : draftStart <= draftEnd
        ? draftEnd
        : draftStart;

  const normalizedStart = startDate <= endDate ? startDate : endDate;
  const normalizedEnd = startDate <= endDate ? endDate : startDate;

  const matchedPreset = presets.find(
    (p) => p.start === normalizedStart && p.end === normalizedEnd,
  );

  const renderMonthGrid = (
    year: number,
    month: number,
    cells: ReturnType<typeof buildMonthCells>,
    showPrev: boolean,
    showNext: boolean,
  ) => (
    <div className="space-y-2.5 min-w-[240px]">
      <div className="flex items-center justify-between gap-2 h-7">
        {showPrev ? (
          <button
            type="button"
            onClick={() => changeMonth(-1)}
            aria-label="Mês anterior"
            className="p-1.5 rounded text-[#A6A29A] hover:text-[#D4AF37] hover:bg-[#1D190F] transition-colors"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
        ) : (
          <span className="w-7" aria-hidden="true" />
        )}
        <span className="font-display text-xs font-semibold text-[#F5F3EE] whitespace-nowrap">
          {formatMonthYear(year, month)}
        </span>
        {showNext ? (
          <button
            type="button"
            onClick={() => changeMonth(1)}
            aria-label="Próximo mês"
            className="p-1.5 rounded text-[#A6A29A] hover:text-[#D4AF37] hover:bg-[#1D190F] transition-colors"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        ) : (
          <span className="w-7" aria-hidden="true" />
        )}
      </div>

      <div className="grid grid-cols-7 gap-y-1 text-center">
        {WEEKDAYS.map((w, idx) => (
          <div key={idx} className="py-1 text-[10px] font-medium text-[#78746C]">
            {w}
          </div>
        ))}

        {cells.map((cell) => {
          const isStart = cell.iso === previewStart;
          const isEnd = cell.iso === previewEnd;
          const isEndpoint = isStart || isEnd;
          const isInRange = cell.iso > previewStart && cell.iso < previewEnd;
          const isToday = cell.iso === todayIso;
          const count = countsByDate?.get(cell.iso) || 0;

          return (
            <div
              key={cell.iso}
              className={`relative flex items-center justify-center ${
                isInRange
                  ? 'bg-[#D4AF37]/15'
                  : isStart && previewStart !== previewEnd
                    ? 'bg-gradient-to-r from-transparent to-[#D4AF37]/15'
                    : isEnd && previewStart !== previewEnd
                      ? 'bg-gradient-to-l from-transparent to-[#D4AF37]/15'
                      : ''
              }`}
            >
              <button
                type="button"
                onClick={() => handleDayClick(cell.iso)}
                onMouseEnter={() => {
                  if (pickingEnd) setHoveredIso(cell.iso);
                }}
                title={
                  count > 0
                    ? `${count} ${count === 1 ? 'movimentação' : 'movimentações'}`
                    : undefined
                }
                className={`relative h-8 w-8 rounded flex flex-col items-center justify-center font-mono text-xs tabular-nums transition-colors ${
                  isEndpoint
                    ? 'bg-[#D4AF37] text-[#0B0B0D] font-semibold'
                    : isInRange
                      ? 'text-[#F5F3EE] hover:bg-[#D4AF37]/25'
                      : isToday
                        ? 'border border-[#D4AF37]/60 text-[#D4AF37] font-medium hover:bg-[#1D190F]'
                        : cell.inCurrentMonth
                          ? 'text-[#F5F3EE] hover:bg-[#1E1E24]'
                          : 'text-[#55524C] hover:bg-[#18181D]'
                }`}
              >
                <span>{cell.dayNumber}</span>
                {count > 0 && (
                  <span
                    aria-hidden="true"
                    className={`absolute bottom-0.5 h-1 w-1 rounded-full ${
                      isEndpoint ? 'bg-[#0B0B0D]' : 'bg-[#D4AF37]'
                    }`}
                  />
                )}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleToggleOpen}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={`inline-flex items-center justify-between gap-2 px-3 py-2 rounded-md border transition-colors text-left group whitespace-nowrap ${
          highlight || open
            ? 'border-[#D4AF37]/60 bg-[#1D190F] text-[#D4AF37]'
            : 'border-[#25252C] bg-[#141418] text-[#F5F3EE] hover:border-[#D4AF37]/50'
        }`}
      >
        <span className="flex items-center gap-2">
          <Calendar className="h-3.5 w-3.5 text-[#D4AF37] shrink-0" />
          <span
            className={`text-xs font-medium transition-colors ${
              triggerLabel ? 'font-sans' : 'font-mono tabular-nums'
            } ${
              highlight || open
                ? 'text-[#D4AF37]'
                : 'text-[#F5F3EE] group-hover:text-[#D4AF37]'
            }`}
          >
            {triggerLabel ??
              (matchedPreset
                ? `${matchedPreset.label}: ${
                    normalizedStart === normalizedEnd
                      ? formatDateBR(normalizedStart)
                      : `${formatDateBR(normalizedStart)} – ${formatDateBR(normalizedEnd)}`
                  }`
                : normalizedStart === normalizedEnd
                  ? formatDateBR(normalizedStart)
                  : `${formatDateBR(normalizedStart)} – ${formatDateBR(normalizedEnd)}`)}
          </span>
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 transition-transform ${
            open ? 'rotate-180 text-[#D4AF37]' : highlight ? 'text-[#D4AF37]' : 'text-[#A6A29A]'
          }`}
        />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Selecionar período"
          className="absolute left-0 mt-2 z-40 w-[min(94vw,690px)] rounded-lg border border-[#332D1B] bg-[#141418] shadow-2xl overflow-hidden"
        >
          <div className="flex flex-col md:flex-row">
            {/* Quick presets sidebar (Meta style) */}
            <div className="flex md:flex-col gap-1 p-2.5 border-b md:border-b-0 md:border-r border-[#25252C] bg-[#0F0F12] overflow-x-auto md:w-36 shrink-0">
              {presets.map((p) => {
                const active = p.start === previewStart && p.end === previewEnd && !pickingEnd;
                return (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => handlePresetClick(p.start, p.end)}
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

            {/* Dual month calendar (Meta style) */}
            <div className="flex-1 flex flex-col">
              <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div className="hidden sm:block">
                  {renderMonthGrid(leftYear, leftMonth, leftCells, true, false)}
                </div>
                <div>
                  <div className="sm:hidden">
                    {renderMonthGrid(rightYear, rightMonth, rightCells, true, true)}
                  </div>
                  <div className="hidden sm:block">
                    {renderMonthGrid(rightYear, rightMonth, rightCells, false, true)}
                  </div>
                </div>
              </div>

              <div className="px-4 py-3 border-t border-[#25252C] bg-[#0F0F12] flex flex-wrap items-center justify-between gap-3">
                <div className="font-mono text-xs text-[#A6A29A] tabular-nums">
                  {pickingEnd ? (
                    <span className="text-[#D4AF37]">
                      Início: {formatDateBR(draftStart)} · clique na data final
                    </span>
                  ) : (
                    <span>
                      {previewStart === previewEnd
                        ? formatDateBR(previewStart)
                        : `${formatDateBR(previewStart)} – ${formatDateBR(previewEnd)}`}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="px-3 py-1.5 text-xs text-[#A6A29A] hover:text-[#F5F3EE] border border-[#25252C] rounded-md"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleApply}
                    className="px-3.5 py-1.5 text-xs font-semibold bg-[#D4AF37] text-[#0B0B0D] hover:bg-[#E5C35A] rounded-md"
                  >
                    Aplicar
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
