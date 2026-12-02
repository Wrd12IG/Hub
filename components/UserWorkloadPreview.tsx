'use client';

import React, { useMemo } from 'react';
import { isActivityOf } from '@/lib/activity-people';
import { format, isToday, isYesterday, isTomorrow, addDays, subDays, startOfWeek, endOfWeek, startOfMonth, endOfMonth } from 'date-fns';
import { it } from 'date-fns/locale';
import type { Task, CalendarActivity } from '@/lib/data';

interface UserWorkloadPreviewProps {
  userId?: string;
  selectedDate?: Date | string;
  previewHours?: number;
  excludeTaskId?: string;
  excludeActivityId?: string;
  allTasks: Task[];
  calendarActivities?: CalendarActivity[];
}

export function UserWorkloadPreview({
  userId,
  selectedDate,
  previewHours = 0,
  excludeTaskId,
  excludeActivityId,
  allTasks = [],
  calendarActivities = [],
}: UserWorkloadPreviewProps) {
  // Parse reference date
  const baseDate = useMemo(() => {
    if (!selectedDate) return new Date();
    if (selectedDate instanceof Date) {
      return isNaN(selectedDate.getTime()) ? new Date() : selectedDate;
    }
    if (typeof selectedDate === 'string') {
      if (selectedDate.includes('T')) {
        const d = new Date(selectedDate);
        return isNaN(d.getTime()) ? new Date() : d;
      }
      const parts = selectedDate.split('-').map(Number);
      if (parts.length === 3 && parts[0] && parts[1] && parts[2]) {
        return new Date(parts[0], parts[1] - 1, parts[2]);
      }
      const parsed = new Date(selectedDate);
      return isNaN(parsed.getTime()) ? new Date() : parsed;
    }
    return new Date();
  }, [selectedDate]);

  // If no user selected
  if (!userId || userId === 'nessuno') {
    return (
      <div className="mt-3 p-3 rounded-xl border border-dashed bg-muted/20 text-xs text-muted-foreground text-center">
        Seleziona un utente per vedere il carico di lavoro
      </div>
    );
  }

  // ── Shared helpers ──────────────────────────────────────────────
  const WORK_HOURS_DAY = 8;
  const WORK_DAYS_WEEK = 5;
  const now = new Date();

  const activeTasks = allTasks.filter(
    (t) =>
      t.assignedUserId === userId &&
      t.status !== 'Approvato' &&
      t.status !== 'Annullato' &&
      t.id !== excludeTaskId
  );

  const userActivities = (calendarActivities || []).filter(
    (a) =>
      isActivityOf(a, userId) &&
      a.id !== excludeActivityId &&
      (a.startTime || (a as any).start) &&
      (a.endTime || (a as any).end)
  );

  const taskRefDate = (t: Task): Date => {
    if (t.dueDate) return new Date(t.dueDate);
    if (t.updatedAt) return new Date(t.updatedAt as string);
    return now;
  };

  const inRange = (d: Date, start: Date, end: Date) => d >= start && d <= end;

  const activityHoursInRange = (start: Date, end: Date): number =>
    userActivities
      .filter((a) => {
        const s = new Date(a.startTime || (a as any).start);
        return inRange(s, start, end);
      })
      .reduce((acc, a) => {
        const s = new Date(a.startTime || (a as any).start).getTime();
        const e = new Date(a.endTime || (a as any).end).getTime();
        return acc + Math.max(0, (e - s) / (1000 * 3600));
      }, 0);

  const pct = (val: number, max: number) => Math.min((val / max) * 100, 100);
  const color = (p: number) => (p < 60 ? '#22c55e' : p < 85 ? '#f59e0b' : '#ef4444');
  const badge = (p: number) => (p < 60 ? 'Libero' : p < 85 ? 'Quasi pieno' : 'Sovraccarico');

  // ── 3-DAY stats ─────────────────────────────────────────────────
  const threeDays = [
    { key: 'prev' as const, date: subDays(baseDate, 1), isSelected: false },
    { key: 'curr' as const, date: baseDate, isSelected: true },
    { key: 'next' as const, date: addDays(baseDate, 1), isSelected: false },
  ];

  const dayStats = threeDays.map(({ date, isSelected, key }) => {
    const sod = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
    const eod = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);

    const taskH = activeTasks
      .filter((t) => inRange(taskRefDate(t), sod, eod))
      .reduce((acc, t) => acc + (t.estimatedDuration || 0) / 60, 0);

    const actH = activityHoursInRange(sod, eod);
    const baseHours = taskH + actH;
    const preview = isSelected ? Math.max(0, previewHours) : 0;
    const totalHours = baseHours + preview;
    const loadPct = pct(totalHours, WORK_HOURS_DAY);

    const fd = format(date, 'd MMM', { locale: it });
    const dn = format(date, 'EEE', { locale: it });
    const cap = dn.charAt(0).toUpperCase() + dn.slice(1);

    let fullLabel = `${cap} ${fd}`;
    let sphereLabel = `${cap} ${fd}`;

    if (key === 'curr') {
      fullLabel = `Giorno Scelto (${cap} ${fd})`;
      sphereLabel = isToday(date) ? `Oggi (${fd})` : `Scelto (${fd})`;
    } else if (key === 'prev') {
      fullLabel = isYesterday(date) ? `Ieri (${cap} ${fd})` : `Giorno Prima (${cap} ${fd})`;
      sphereLabel = isYesterday(date) ? `Ieri (${fd})` : `Prima (${fd})`;
    } else {
      fullLabel = isTomorrow(date) ? `Domani (${cap} ${fd})` : `Giorno Dopo (${cap} ${fd})`;
      sphereLabel = isTomorrow(date) ? `Domani (${fd})` : `Dopo (${fd})`;
    }

    return { key, date, isSelected, baseHours, preview, totalHours, loadPct, fullLabel, sphereLabel };
  });

  // ── WEEK stats ───────────────────────────────────────────────────
  const sowRef = startOfWeek(baseDate, { weekStartsOn: 1 });
  const eowRef = endOfWeek(baseDate, { weekStartsOn: 1 });
  const weekTasksH = activeTasks
    .filter((t) => (t.dueDate ? inRange(new Date(t.dueDate), sowRef, eowRef) : false))
    .reduce((acc, t) => acc + (t.estimatedDuration || 0) / 60, 0);
  const weekUndatedH = activeTasks
    .filter((t) => !t.dueDate)
    .reduce((acc, t) => acc + (t.estimatedDuration || 0) / 60, 0);
  const weekActH = activityHoursInRange(sowRef, eowRef);
  const weekBaseHours = weekTasksH + weekUndatedH + weekActH;
  const maxWeek = WORK_HOURS_DAY * WORK_DAYS_WEEK;

  const inWeek = inRange(baseDate, sowRef, eowRef);

  // ── MONTH stats ──────────────────────────────────────────────────
  const somRef = startOfMonth(baseDate);
  const eomRef = endOfMonth(baseDate);
  let workDaysMonth = 0;
  for (let d = new Date(somRef); d <= eomRef; d.setDate(d.getDate() + 1)) {
    if (d.getDay() !== 0 && d.getDay() !== 6) workDaysMonth++;
  }
  const maxMonth = WORK_HOURS_DAY * workDaysMonth;

  const monthTasksH = activeTasks
    .filter((t) => (t.dueDate ? inRange(new Date(t.dueDate), somRef, eomRef) : false))
    .reduce((acc, t) => acc + (t.estimatedDuration || 0) / 60, 0);
  const monthUndatedH = activeTasks
    .filter((t) => !t.dueDate)
    .reduce((acc, t) => acc + (t.estimatedDuration || 0) / 60, 0);
  const monthActH = activityHoursInRange(somRef, eomRef);
  const monthBaseHours = monthTasksH + monthUndatedH + monthActH;
  const inMonth = inRange(baseDate, somRef, eomRef);

  const hasPreview = previewHours > 0;
  const totalActiveTasks = activeTasks.length;
  const undatedCount = activeTasks.filter((t) => !t.dueDate).length;

  /* ─── Resa: niente sfere, barre su 8 h con la parte nuova a righe gialle; settimana e mese sotto (mockup del 2 dic). ─── */
  const fmtH = (h: number) => (h % 1 === 0 ? String(h) : h.toFixed(1).replace('.', ','));
  const tone = (hours: number, max: number) => { const r = hours / max; return r >= 1 ? '#C4442A' : r >= 0.75 ? '#F5C518' : '#1F8A5B'; };
  const badgeOf = (hours: number, max: number) => { const r = hours / max; return r >= 1 ? { t: 'oltre', c: 'bg-[#FBEFEC] text-[#C4442A]' } : r >= 0.75 ? { t: 'quasi pieno', c: 'bg-[#FFF6D1] text-[#8A6A00]' } : { t: 'libero', c: 'bg-[#E3F4EA] text-[#1F8A5B]' }; };
  const stripe = { backgroundImage: 'repeating-linear-gradient(135deg, #F5C518 0 5px, #fff 5px 8px)', outline: '1px solid #F5C518', outlineOffset: -1 } as React.CSSProperties;
  const Bar = ({ hours, preview, max, thin }: { hours: number; preview: number; max: number; thin?: boolean }) => (
    <div className={`relative flex w-full overflow-hidden rounded-full bg-[#ECE9E1] ${thin ? 'h-1.5' : 'h-2.5'}`} aria-hidden="true">
      <span style={{ width: `${pct(hours, max)}%`, background: tone(hours + preview, max) }} />
      {preview > 0 && <span style={{ width: `${Math.min(pct(preview, max), 100 - pct(hours, max))}%`, ...stripe }} />}
      {!thin && <span className="absolute inset-y-[-2px] w-px bg-[#DCD8CE]" style={{ left: '50%' }} />}
    </div>
  );
  const dayName = (d: Date, key: 'prev' | 'curr' | 'next') => key === 'curr' ? (isToday(d) ? 'Oggi' : 'Scelto') : key === 'prev' ? (isYesterday(d) ? 'Ieri' : 'Prima') : (isTomorrow(d) ? 'Domani' : 'Dopo');
  const dayDate = (d: Date) => { const s = format(d, 'EEE d MMM', { locale: it }).replace('.', ''); return s; };
  const weekLabel = `${format(sowRef, 'd MMM', { locale: it })} – ${format(eowRef, 'd MMM', { locale: it })}`.replace(/\./g, '');
  const monthLabel = format(baseDate, 'LLLL', { locale: it });

  return (
    <div className="mt-3 rounded-2xl border border-[#DCD8CE] bg-white p-4 text-[#141518]" style={{ fontFamily: 'var(--font-instrument), ui-sans-serif, system-ui' }}>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h3 className="text-[15px] font-semibold">Carico</h3>
        <span className="text-xs text-[#5F626B]">{WORK_HOURS_DAY} h al giorno · {totalActiveTasks} task aperti{undatedCount > 0 ? `, ${undatedCount} senza data` : ''}</span>
      </div>
      {dayStats.map((st) => (
        <div key={st.key} className={`grid grid-cols-[112px_1fr_118px] items-center gap-3 py-[7px] ${st.isSelected ? '-mx-2.5 rounded-xl bg-[#FFF6D1] px-2.5' : 'border-t border-[#ECE9E1]'}`}>
          <div className="text-[13px] font-semibold leading-tight">{dayName(st.date, st.key)}<small className="block text-[11px] font-normal text-[#5F626B]">{dayDate(st.date)}</small></div>
          <Bar hours={st.baseHours} preview={st.preview} max={WORK_HOURS_DAY} />
          <div className="text-right text-[13px] tabular-nums">
            <b className="font-semibold">{fmtH(st.baseHours)} h</b>{st.preview > 0 && <em className="ml-1 not-italic font-semibold text-[#8A6A00]">+{fmtH(st.preview)} h</em>}
            {st.totalHours >= WORK_HOURS_DAY && <span className="ml-1.5 rounded-full bg-[#FBEFEC] px-1.5 text-[11px] font-semibold text-[#C4442A]">oltre le {WORK_HOURS_DAY}</span>}
          </div>
        </div>
      ))}
      <div className="mt-3 grid grid-cols-2 gap-3 border-t border-[#ECE9E1] pt-3">
        {[{ k: `Settimana · ${weekLabel}`, h: weekBaseHours, p: inWeek ? previewHours : 0, max: maxWeek }, { k: `${monthLabel.charAt(0).toUpperCase() + monthLabel.slice(1)} · ${workDaysMonth} giorni`, h: monthBaseHours, p: inMonth ? previewHours : 0, max: maxMonth }].map((x) => {
          const b = badgeOf(x.h + x.p, x.max);
          return (
            <div key={x.k}>
              <div className="text-[11px] text-[#5F626B]">{x.k}</div>
              <div className="my-1 flex items-baseline gap-1.5 text-xl font-semibold tracking-[-0.3px]">{fmtH(Math.round((x.h + x.p) * 10) / 10)} h<small className="text-xs font-normal text-[#5F626B]">su {x.max}</small><span className={`ml-1 rounded-full px-2 text-[11px] font-semibold ${b.c}`}>{b.t}</span></div>
              <Bar hours={x.h} preview={x.p} max={x.max} thin />
            </div>
          );
        })}
      </div>
      {hasPreview && <p className="mt-2 text-[11px] text-[#5F626B]">A righe gialle: quello che stai aggiungendo ({fmtH(previewHours)} h).</p>}
    </div>
  );
}
