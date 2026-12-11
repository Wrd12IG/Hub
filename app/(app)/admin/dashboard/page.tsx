'use client';

import {
    Card,
    CardContent,
    CardHeader,
    CardTitle,
    CardDescription,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
} from '@/components/ui/collapsible';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import { Checkbox } from '@/components/ui/checkbox';
import {
    Users,
    Clock,
    CheckCircle,
    TrendingUp,
    TrendingDown,
    Filter,
    Target,
    BarChart as BarChartIcon,
    PieChart as PieChartIcon,
    Briefcase,
    UserX,
    ClipboardList,
    AlertCircle,
    CalendarClock,
    AlertTriangle,
    FilePieChart,
    DollarSign,
    Hourglass,
    GanttChart,
    Eraser,
    Activity,
    LineChart as LineChartIcon,
    Euro,
    Building2,
    ChevronDown,
    ChevronUp,
    Download,
    RefreshCw,
    Bell,
    Eye,
    EyeOff,
} from 'lucide-react';
import type {
    Task,
    Project,
    Client,
    User,
    ActivityType,
    Absence,
    CalendarActivity,
    CalendarActivityPreset
} from '@/lib/data';
import { allTaskStatuses } from '@/lib/data';
import { toast } from 'sonner';
import { updateUser } from '@/lib/actions';
import { isDueWithin48h, isProjectDone, isProjectOverdue, overdueDays, deliveryRisk } from '@/lib/dashboard-rules';
import { formatEuro } from '@/lib/format';
import { findDataIssues, isPlausibleYear } from '@/lib/data-quality';
import { DataQualityPanel } from '@/components/DataQualityPanel';
import { DEFAULT_HOURLY_RATE, parseRate, rateOf, taskCost, activityCost, taskHours, activityHours, activityClientIds } from '@/lib/cost-model';
import { useEffect, useState, useMemo, useCallback } from 'react';
import {
    differenceInDays,
    parseISO,
    endOfWeek,
    startOfWeek,
    subWeeks,
    format,
    startOfMonth,
    endOfMonth,
    startOfQuarter,
    endOfQuarter,
    startOfYear,
    endOfYear,
    subMonths,
    isToday,
    isWithinInterval,
    addDays,
    startOfToday,
    isBefore,
    isAfter,
    differenceInSeconds,
} from 'date-fns';
import { it } from 'date-fns/locale';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, Cell, PieChart, Pie, Sector, LabelList, LineChart, Line, Area, ReferenceLine, RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis } from 'recharts';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import dynamic from 'next/dynamic';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn, getInitials, getUserAvatar } from '@/lib/utils';
import DatePickerDialog from '@/components/ui/date-picker-dialog';
import type { TooltipProps } from 'recharts';
import { NameType, ValueType } from 'recharts/types/component/DefaultTooltipContent';
import { useLayoutData, useTaskHistory } from '@/app/(app)/layout-context';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { Settings2, Trophy, Flame } from 'lucide-react';
import { Leaderboard, LevelBadge, StreakDisplay } from '@/components/gamification';
import { getLevelFromXp } from '@/lib/gamification';
import { DeadlineCountdownWidget } from '@/components/dashboard/deadline-countdown';
import { WeatherWidget } from '@/components/dashboard/weather-widget';
import { ApprovalQueueWidget } from '@/components/dashboard/approval-queue-widget';
import { UpcomingBirthdaysWidget } from '@/components/birthday-celebration';
import { AnimatedGrid, AnimatedGridItem } from '@/components/AnimatedGrid';
import { AnimatedCounter, AnimatedHours } from '@/components/ui/animated-counter';

// Vista "Operativa": quello che serve oggi. Tutto il resto sta in "Analisi e Costi".
const OPERATIONAL_WIDGETS = new Set([
    'widgets_top', 'alerts_smart', 'active_timers', 'quick_feed', 'list_main_projects',
    'list_overdue_tasks', 'list_upcoming_activities', 'table_absences', 'chart_workload',
]);
type DashboardView = 'operativa' | 'analisi';

const ADMIN_WIDGETS = [
    { id: 'widgets_top', label: 'Widget Superiori (Meteo/Compleanni/Scadenze)' },
    { id: 'alerts_smart', label: 'Avvisi Intelligenti (Smart Alerts)' },
    { id: 'active_timers', label: 'Task in Corso (Timer Attivi)' },
    { id: 'quick_feed', label: 'Azioni, Disponibilità e Attività Recenti' },
    { id: 'chart_performance', label: 'Performance Utenti (Card)' },
    { id: 'table_time_summary', label: 'Riepilogo Tempi e Task (Tabella)' },
    { id: 'list_main_projects', label: 'Progetti Principali' },
    { id: 'table_data_quality', label: 'Dati Incompleti (ore non attribuite)' },
    { id: 'chart_monthly_costs', label: 'Andamento Costi Mensili' },
    { id: 'chart_client_costs', label: 'Analisi Costi per Cliente' },
    { id: 'chart_activity_costs', label: 'Analisi Costi per Attività' },
    { id: 'chart_workload', label: 'Conteggio Attività per Utente' },
    { id: 'chart_status_distribution', label: 'Task per Stato (Grafico)' },
    { id: 'chart_priority_distribution', label: 'Task per Priorità (Grafico)' },
    { id: 'list_overdue_tasks', label: 'Task Scaduti' },
    { id: 'chart_calendar_user', label: 'Attività Calendario per Utente' },
    { id: 'chart_calendar_client', label: 'Attività Calendario per Cliente' },
    { id: 'table_future_workload', label: 'Ore Stimate vs. Ore Effettive per Utente' },
    { id: 'chart_predictive_delivery', label: 'Previsione Carico di Lavoro' },
    { id: 'chart_client_profitability', label: 'Redditività Clienti' },
    { id: 'chart_efficiency_trends', label: 'Trend Efficienza' },
    { id: 'gamification_leaderboard', label: 'Classifica Team' },
    { id: 'table_absences', label: 'Assenze di Oggi' },
    { id: 'list_upcoming_activities', label: 'Prossime Attività' },
    { id: 'weekly_activity', label: 'Attività Settimanale (Grafico)' },
    { id: 'radar_performance', label: 'Confronto Performance (Radar)' },
];


const TASK_STATUS_COLORS: { [key: string]: string } = {
    'Da Fare': '#9CA3AF',
    'In Lavorazione': '#3B82F6',
    'In Approvazione': '#F97316',
    'In Approvazione Cliente': '#A855F7',
    'Approvato': '#10B981',
    'Annullato': '#6B7280',
};

const CHART_COLORS = ['hsl(var(--chart-1))', 'hsl(var(--chart-2))', 'hsl(var(--chart-3))', 'hsl(var(--chart-4))', 'hsl(var(--chart-5))'];

const DynamicBarChart = dynamic(() => Promise.resolve(BarChart), {
    ssr: false,
    loading: () => <Skeleton className="h-[300px] w-full" />,
});

const DynamicPieChart = dynamic(() => Promise.resolve(PieChart), {
    ssr: false,
    loading: () => <Skeleton className="h-[300px] w-full" />,
});

const DynamicLineChart = dynamic(() => Promise.resolve(LineChart), {
    ssr: false,
    loading: () => <Skeleton className="h-[300px] w-full" />,
});


const ActiveShape = (props: any) => {
    const RADIAN = Math.PI / 180;
    const { cx, cy, midAngle, innerRadius, outerRadius, startAngle, endAngle, fill, payload, percent, value } = props;
    const sin = Math.sin(-RADIAN * midAngle);
    const cos = Math.cos(-RADIAN * midAngle);
    const sx = cx + (outerRadius + 10) * cos;
    const sy = cy + (outerRadius + 10) * sin;
    const mx = cx + (outerRadius + 30) * cos;
    const my = cy + (outerRadius + 30) * sin;
    const ex = mx + (cos >= 0 ? 1 : -1) * 22;
    const ey = my;
    const textAnchor = cos >= 0 ? 'start' : 'end';

    return (
        <g>
            <Sector
                cx={cx}
                cy={cy}
                innerRadius={innerRadius}
                outerRadius={outerRadius}
                startAngle={startAngle}
                endAngle={endAngle}
                fill={fill}
            />
            <Sector
                cx={cx}
                cy={cy}
                startAngle={startAngle}
                endAngle={endAngle}
                innerRadius={outerRadius + 6}
                outerRadius={outerRadius + 10}
                fill={fill}
            />
            <path d={`M${sx},${sy}L${mx},${my}L${ex},${ey}`} stroke={fill} fill="none" />
            <circle cx={ex} cy={ey} r={2} fill={fill} stroke="none" />
            <text x={ex + (cos >= 0 ? 1 : -1) * 12} y={ey} textAnchor={textAnchor} fill="hsl(var(--foreground))" className="text-sm font-bold">
                {payload.name}
            </text>
            <text x={ex + (cos >= 0 ? 1 : -1) * 12} y={ey} dy={18} textAnchor={textAnchor} fill="hsl(var(--muted-foreground))">
                {`€${(value || 0).toLocaleString('it-IT')} (${((percent || 0) * 100).toFixed(2)}%)`}
            </text>
        </g>
    );
};

interface CustomTooltipPayload {
    ore?: number;
}

const CustomTooltip = ({ active, payload, label, unit }: any) => {
    if (active && payload && payload.length) {
        const data = payload[0]?.payload || {};

        return (
            <div className="bg-card border border-border p-2.5 rounded-xl shadow-xl space-y-1 text-xs">
                {label && <p className="font-semibold text-foreground border-b border-border/40 pb-1">{label}</p>}
                {payload.map((entry: any, index: number) => {
                    const val = Number(entry.value || 0);
                    const formattedVal = unit === 'h' 
                        ? `${val.toFixed(1)}h` 
                        : `€${val.toLocaleString('it-IT', { maximumFractionDigits: 0 })}`;
                    return (
                        <div key={index} className="flex items-center justify-between gap-4">
                            <span style={{ color: entry.color || 'currentColor' }} className="font-medium">
                                {entry.name || 'Valore'}:
                            </span>
                            <span className="font-mono font-bold text-foreground">
                                {formattedVal}
                            </span>
                        </div>
                    );
                })}
                {typeof data.ore === 'number' && (
                    <p className="text-xs text-muted-foreground pt-0.5">
                        Ore registrate: {data.ore.toFixed(1)}h
                    </p>
                )}
            </div>
        );
    }
    return null;
};


// Function to interpolate between two colors.
const interpolateColor = (color1: [number, number, number], color2: [number, number, number], factor: number) => {
    const result = color1.slice() as [number, number, number];
    for (let i = 0; i < 3; i++) {
        result[i] = Math.round(result[i] + factor * (color2[i] - result[i]));
    }
    return `rgb(${result.join(',')})`;
};

const hexToRgb = (hex: string): [number, number, number] | null => {
    const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    return result ? [
        parseInt(result[1], 16),
        parseInt(result[2], 16),
        parseInt(result[3], 16)
    ] : null;
};

// Formattazione numeri in formato italiano (punto per migliaia, virgola per decimali)
// Implementazione manuale per garantire il formato corretto
const formatNumber = (value: number, decimals: number = 1): string => {
    const fixed = value.toFixed(decimals);
    const [intPart, decPart] = fixed.split('.');
    // Aggiungi il punto come separatore delle migliaia
    const intWithThousands = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    // Restituisci con virgola come separatore decimale
    return decPart ? `${intWithThousands},${decPart}` : intWithThousands;
};

const formatCurrency = formatEuro;



export default function Dashboard() {
    const { users, usersById, clients, clientsById, allTasks, allProjects, activityTypes, absences, calendarActivities, calendarActivityPresets, isLoadingLayout, isLoadingWorkData, currentUser, canViewFinancials } = useLayoutData();
    useTaskHistory(); // servono anche i task chiusi da più di 90 giorni

    // Protezione accesso: solo Amministratore può vedere la dashboard
    // NOTA: non usare early return qui — violerebbe le Rules of Hooks.
    // Il check viene applicato nel JSX sottostante.
    const isAccessDenied = !isLoadingLayout && currentUser && currentUser.role !== 'Amministratore';

    const [filters, setFilters] = useState({
        startDate: null as Date | null,
        endDate: null as Date | null,
        clientId: 'all',
        userId: 'all'
    });

    const [isFiltersOpen, setIsFiltersOpen] = useState(false);
    const [isKpisOpen, setIsKpisOpen] = useState(false);
    const [activeIndex, setActiveIndex] = useState(0);
    const [isWidgetsPanelOpen, setIsWidgetsPanelOpen] = useState(false);

    const [visibleWidgets, setVisibleWidgets] = useState<string[]>(ADMIN_WIDGETS.map(w => w.id));
    const [isLoaded, setIsLoaded] = useState(false);

    // Load visibility settings from local storage
    useEffect(() => {
        const saved = localStorage.getItem('admin_dashboard_widgets');
        if (saved) {
            try {
                const savedWidgets = JSON.parse(saved) as string[];
                // Add any new widgets that aren't in the saved list
                const allWidgetIds = ADMIN_WIDGETS.map(w => w.id);
                const newWidgets = allWidgetIds.filter(id => !savedWidgets.includes(id));
                if (newWidgets.length > 0) {
                    // Include new widgets by default
                    setVisibleWidgets([...savedWidgets, ...newWidgets]);
                } else {
                    setVisibleWidgets(savedWidgets);
                }
            } catch (e) {
                console.error("Failed to parse admin dashboard settings", e);
            }
        }
        setIsLoaded(true);
    }, []);

    const toggleWidget = (widgetId: string) => {
        setVisibleWidgets(prev => {
            const newWidgets = prev.includes(widgetId)
                ? prev.filter(id => id !== widgetId)
                : [...prev, widgetId];
            localStorage.setItem('admin_dashboard_widgets', JSON.stringify(newWidgets));
            return newWidgets;
        });
    };

    // Vista corrente: /dashboard (operativa) o /dashboard?view=analisi
    const [view, setView] = useState<DashboardView>('operativa');
    useEffect(() => {
        setView(new URLSearchParams(window.location.search).get('view') === 'analisi' ? 'analisi' : 'operativa');
    }, []);
    const changeView = (next: DashboardView) => {
        setView(next);
        window.history.replaceState(null, '', next === 'analisi' ? '/dashboard?view=analisi' : '/dashboard');
    };

    const isWidgetVisible = (id: string) =>
        visibleWidgets.includes(id) && OPERATIONAL_WIDGETS.has(id) === (view === 'operativa');

    const onPieEnter = useCallback(
        (_: any, index: number) => {
            setActiveIndex(index);
        },
        [setActiveIndex]
    );

    const filteredData = useMemo(() => {
        let tasks = [...allTasks];
        let projects = [...allProjects];
        let activities = [...(calendarActivities || [])];

        if (filters.clientId !== 'all') {
            tasks = tasks.filter(t => t.clientId === filters.clientId);
            projects = projects.filter(p => p.clientId === filters.clientId);
            activities = activities.filter(a => a.clientIds?.includes(filters.clientId));
        }

        if (filters.userId !== 'all') {
            tasks = tasks.filter(t => t.assignedUserId === filters.userId);
            projects = projects.filter(p => p.teamLeaderId === filters.userId);
            activities = activities.filter(a => a.userId === filters.userId);
        }

        if (filters.startDate && filters.endDate) {
            const { startDate, endDate } = filters;

            // Funzione helper per ottenere la data di riferimento del task
            // Priorità: data approvazione > data annullamento > updatedAt
            const getTaskReferenceDate = (t: Task): Date | null => {
                // Per task Approvati: usa la data dell'ultima approvazione
                if (t.status === 'Approvato' && t.approvals && t.approvals.length > 0) {
                    // Prendi la data dell'ultima approvazione
                    const lastApproval = t.approvals[t.approvals.length - 1];
                    if (lastApproval.timestamp) {
                        return parseISO(lastApproval.timestamp);
                    }
                }

                // Per task Annullati: usa cancelledAt o fallback su updatedAt
                if (t.status === 'Annullato') {
                    if (t.cancelledAt) {
                        return parseISO(t.cancelledAt);
                    }
                    // Fallback su updatedAt per task annullati senza cancelledAt
                    if (t.updatedAt) {
                        return parseISO(t.updatedAt);
                    }
                }

                // Per altri stati: nessuna data di riferimento (esclusi dal filtro date)
                return null;
            };

            tasks = tasks.filter(t => {
                const taskDate = getTaskReferenceDate(t);
                // Se il task non ha una data di riferimento (non approvato/annullato), escludilo dal filtro date
                if (!taskDate) return false;
                return taskDate >= startDate && taskDate <= endDate;
            });

            projects = projects.filter(p => {
                if (!p.startDate || !p.endDate) return false;
                const projectStartDate = parseISO(p.startDate);
                const projectEndDate = parseISO(p.endDate);
                return (projectStartDate <= endDate && projectEndDate >= startDate);
            });
            activities = activities.filter(a => {
                if (!a.startTime) return false;
                const activityDate = parseISO(a.startTime);
                return activityDate >= startDate && activityDate <= endDate;
            });
        }

        return { tasks, projects, activities };

    }, [filters, allTasks, allProjects, calendarActivities]);

    const absencesTodayData = useMemo(() => {
        const today = new Date();
        return absences
            .filter((a: any) =>
                isWithinInterval(today, {
                    start: parseISO(a.startDate),
                    end: parseISO(a.endDate),
                }) && a.status === 'Approvata'
            )
            .map((a: any) => ({
                user: users.find((u: any) => u.id === a.userId),
                absence: a
            }))
            .filter((item: any) => item.user);
    }, [absences, users]);


    const handleFilterChange = (filterName: keyof typeof filters, value: any) => {
        setFilters(prev => ({ ...prev, [filterName]: value }));
    };

    const setDateShortcut = (type: 'week' | 'month' | 'quarter' | 'year' | 'last3months') => {
        const now = new Date();
        let start: Date;
        let end: Date;
        if (type === 'week') {
            start = startOfWeek(now, { weekStartsOn: 1 });
            end = endOfWeek(now, { weekStartsOn: 1 });
        } else if (type === 'month') {
            start = startOfMonth(now);
            end = endOfMonth(now);
        } else if (type === 'quarter') {
            start = startOfQuarter(now);
            end = endOfQuarter(now);
        } else if (type === 'year') {
            start = startOfYear(now);
            end = endOfYear(now);
        } else if (type === 'last3months') {
            start = subMonths(startOfMonth(now), 2);
            end = endOfMonth(now);
        }
        setFilters(prev => ({ ...prev, startDate: start, endDate: end }));
    }

    const resetFilters = () => {
        setFilters({
            startDate: null,
            endDate: null,
            clientId: 'all',
            userId: 'all'
        });
    }

    // Task di ogni progetto (tutti, non solo quelli nel periodo): serve a capire se un progetto è davvero concluso
    const tasksByProject = useMemo(() => {
        const map: Record<string, any[]> = {};
        allTasks.forEach(t => { if (t.projectId) (map[t.projectId] ||= []).push(t); });
        return map;
    }, [allTasks]);

    // --- KPI Calculations with Trend ---
    const globalKpis = useMemo(() => {
        const { projects: relevantProjects, tasks: relevantTasks, activities: relevantActivities } = filteredData;

        // Current period values
        const current = {
            activeProjects: relevantProjects.filter(p => p.status === 'In Corso').length,
            totalProjects: relevantProjects.length,
            atRiskProjects: relevantProjects.filter(p => isProjectOverdue(p, tasksByProject[p.id], startOfToday())).length,
            inProgressTasks: relevantTasks.filter((t) => t.status === 'In Lavorazione').length,
            upcomingDeadlines: relevantTasks.filter(
                (t) =>
                    t.dueDate &&
                    differenceInDays(parseISO(t.dueDate), new Date()) >= 0 &&
                    differenceInDays(parseISO(t.dueDate), new Date()) <= 7 &&
                    t.status !== 'Approvato' &&
                    t.status !== 'Annullato'
            ).length,
            completedTasks: relevantTasks.filter(t => t.status === 'Approvato').length,
            // Task + attività calendario, come nella tabella per utente
            totalHours: relevantTasks.reduce((sum, t) => sum + taskHours(t), 0)
                + relevantActivities.reduce((sum, a) => sum + activityHours(a), 0),
        };

        // Previous period (last 30 days for comparison)
        const thirtyDaysAgo = new Date();
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
        const sixtyDaysAgo = new Date();
        sixtyDaysAgo.setDate(sixtyDaysAgo.getDate() - 60);

        const previousTasks = allTasks.filter(t => {
            if (!t.dueDate) return false;
            const taskDate = parseISO(t.dueDate);
            return taskDate >= sixtyDaysAgo && taskDate < thirtyDaysAgo;
        });

        const previous = {
            completedTasks: previousTasks.filter(t => t.status === 'Approvato').length,
            totalHours: previousTasks.reduce((sum, t) => sum + taskHours(t), 0)
                + (calendarActivities || [])
                    .filter((a: any) => {
                        if (!a.startTime) return false;
                        const d = parseISO(a.startTime);
                        return d >= sixtyDaysAgo && d < thirtyDaysAgo;
                    })
                    .reduce((sum: number, a: any) => sum + activityHours(a), 0),
        };

        // Calculate trends (positive = improvement)
        const completedTrend = previous.completedTasks > 0
            ? ((current.completedTasks - previous.completedTasks) / previous.completedTasks) * 100
            : current.completedTasks > 0 ? 100 : 0;
        const hoursTrend = previous.totalHours > 0
            ? ((current.totalHours - previous.totalHours) / previous.totalHours) * 100
            : current.totalHours > 0 ? 100 : 0;

        return {
            ...current,
            trends: {
                completedTasks: completedTrend,
                totalHours: hoursTrend,
            }
        };
    }, [filteredData, allTasks, calendarActivities, tasksByProject]);

    // --- Smart Alerts ---
    const smartAlerts = useMemo(() => {
        const alerts: Array<{ type: 'critical' | 'warning' | 'info', message: string, count: number }> = [];
        const { projects, tasks } = filteredData;

        // Critical: Overdue projects
        const overdueProjects = projects.filter(p => isProjectOverdue(p, tasksByProject[p.id]));
        if (overdueProjects.length > 0) {
            alerts.push({
                type: 'critical',
                message: `${overdueProjects.length} progett${overdueProjects.length === 1 ? 'o' : 'i'} scadut${overdueProjects.length === 1 ? 'o' : 'i'}`,
                count: overdueProjects.length
            });
        }

        // Warning: Tasks stuck for > 7 days
        const stuckTasks = tasks.filter(t => {
            if (t.status !== 'In Lavorazione' || !t.updatedAt) return false;
            const lastUpdate = typeof t.updatedAt === 'string' ? parseISO(t.updatedAt) : t.updatedAt;
            return differenceInDays(new Date(), lastUpdate) > 7;
        });
        if (stuckTasks.length > 0) {
            alerts.push({
                type: 'warning',
                message: `${stuckTasks.length} task blocc${stuckTasks.length === 1 ? 'o' : 'hi'} da più di 7 giorni`,
                count: stuckTasks.length
            });
        }

        // Warning: Tasks due in 48h
        const urgentTasks = tasks.filter(t => isDueWithin48h(t));
        if (urgentTasks.length > 0) {
            alerts.push({
                type: 'warning',
                message: `${urgentTasks.length} task in scadenza entro 48h`,
                count: urgentTasks.length
            });
        }

        // Info: Unassigned tasks
        const unassignedTasks = tasks.filter(t => !t.assignedUserId && t.status !== 'Approvato' && t.status !== 'Annullato');
        if (unassignedTasks.length > 0) {
            alerts.push({
                type: 'info',
                message: `${unassignedTasks.length} task non assegnat${unassignedTasks.length === 1 ? 'o' : 'i'}`,
                count: unassignedTasks.length
            });
        }

        return alerts;
    }, [filteredData, tasksByProject]);


    // --- Chart Data Calculations ---
    const userWorkload = useMemo(() => {
        const { tasks: relevantTasks } = filteredData;

        let tasksForWorkload = relevantTasks;
        if (filters.userId !== 'all') {
            tasksForWorkload = tasksForWorkload.filter(t => t.assignedUserId === filters.userId);
        }
        tasksForWorkload = tasksForWorkload.filter(t => t.status !== 'Approvato' && t.status !== 'Annullato');

        const workload = users
            .filter(user => user.role !== 'Amministratore')
            .map(user => {
                const taskCount = tasksForWorkload.filter(t => t.assignedUserId === user.id).length;
                return { name: user.name, tasks: taskCount };
            });
        return workload.filter(u => u.tasks > 0).sort((a, b) => b.tasks - a.tasks);
    }, [users, filteredData, filters.userId]);


    const userPerformanceData = useMemo(() => {
        const { tasks: relevantTasks, activities: relevantActivities } = filteredData;

        return [...users]
            .sort((a, b) => (a.name || '').localeCompare(b.name || ''))
            .filter(user => user.role !== 'Amministratore')
            .map(user => {
                const assignedTasks = relevantTasks.filter(t => t.assignedUserId === user.id);
                const assignedActivities = relevantActivities.filter(a => a.userId === user.id);

                const completedTasks = assignedTasks.filter(t => t.status === 'Approvato');

                const userTaskHours = assignedTasks.reduce((sum, t) => sum + taskHours(t), 0);
                const userActivityHours = assignedActivities.reduce((sum, a) => sum + activityHours(a), 0);
                const taskCostTotal = assignedTasks.reduce((sum, t) => sum + taskCost(t, usersById).cost, 0);
                const activityCostTotal = assignedActivities.reduce((sum, a) => sum + activityCost(a, usersById).cost, 0);

                const totalHours = userTaskHours + userActivityHours;
                // Stime ed effettivo si confrontano solo sui task che hanno entrambi: un task con stima ma senza ore
                // registrate non è "risparmio", è tempo non tracciato (189 task di Lorenzo, 174 approvati)
                const comparedTasks = assignedTasks.filter(t => (t.estimatedDuration || 0) > 0 && (t.timeSpent || 0) > 0);
                const estimatedHours = comparedTasks.reduce((sum, t) => sum + (t.estimatedDuration || 0), 0) / 60;
                const comparedHours = comparedTasks.reduce((sum, t) => sum + taskHours(t), 0);
                const completionRate = assignedTasks.length > 0 ? (completedTasks.length / assignedTasks.length) * 100 : 0;

                // Trova gli estremi dei task assegnati (sforamento e risparmio)
                let maxOverrunTask: any = null;
                let maxOverrunValue = -Infinity;

                let maxUnderrunTask: any = null;
                let maxUnderrunValue = -Infinity;

                comparedTasks.forEach(task => {
                    const est = (task.estimatedDuration || 0) / 60;
                    const act = (task.timeSpent || 0) / 3600;
                    
                    const overrun = act - est;
                    const underrun = est - act;

                    if (overrun > maxOverrunValue) {
                        maxOverrunValue = overrun;
                        maxOverrunTask = task;
                    }
                    
                    if (underrun > maxUnderrunValue) {
                        maxUnderrunValue = underrun;
                        maxUnderrunTask = task;
                    }
                });

                const overrunDetails = maxOverrunTask && maxOverrunValue > 0 ? {
                    title: maxOverrunTask.title,
                    estimatedHours: parseFloat(((maxOverrunTask.estimatedDuration || 0) / 60).toFixed(1)),
                    actualHours: parseFloat(((maxOverrunTask.timeSpent || 0) / 3600).toFixed(1)),
                    creatorName: maxOverrunTask.createdBy ? (usersById[maxOverrunTask.createdBy]?.name || 'Non trovato') : 'Nessuno',
                } : null;

                const underrunDetails = maxUnderrunTask && maxUnderrunValue > 0 ? {
                    title: maxUnderrunTask.title,
                    estimatedHours: parseFloat(((maxUnderrunTask.estimatedDuration || 0) / 60).toFixed(1)),
                    actualHours: parseFloat(((maxUnderrunTask.timeSpent || 0) / 3600).toFixed(1)),
                    creatorName: maxUnderrunTask.createdBy ? (usersById[maxUnderrunTask.createdBy]?.name || 'Non trovato') : 'Nessuno',
                } : null;

                // Task con tempo non registrato (timeSpent <= 0 o non valorizzato)
                const openTasksNoTime = assignedTasks.filter(t => t.status !== 'Approvato' && t.status !== 'Annullato' && (!t.timeSpent || t.timeSpent <= 0)).length;
                const approvedTasksNoTime = assignedTasks.filter(t => t.status === 'Approvato' && (!t.timeSpent || t.timeSpent <= 0)).length;
                const totalNoTimeCount = openTasksNoTime + approvedTasksNoTime;

                // Tasso di rilavorazione: usa reworkCount se presente, altrimenti rejectionReason come fallback storico
                const totalReworks = assignedTasks.reduce((sum, t) => {
                    if ((t.reworkCount || 0) > 0) return sum + (t.reworkCount || 0);
                    if (t.rejectionReason) return sum + 1; // fallback storico
                    return sum;
                }, 0);
                const reworkedTasksCount = assignedTasks.filter(t =>
                    (t.reworkCount || 0) > 0 || !!t.rejectionReason
                ).length;
                const reworkRate = assignedTasks.length > 0 ? (reworkedTasksCount / assignedTasks.length) * 100 : 0;

                return {
                    id: user.id,
                    name: user.name,
                    color: user.color,
                    assignedCount: assignedTasks.length,
                    completedCount: completedTasks.length,
                    hours: parseFloat(totalHours.toFixed(1)),
                    taskHours: parseFloat(userTaskHours.toFixed(1)),
                    activityHours: parseFloat(userActivityHours.toFixed(1)),
                    taskCost: parseFloat(taskCostTotal.toFixed(2)),
                    activityCost: parseFloat(activityCostTotal.toFixed(2)),
                    totalCost: parseFloat((taskCostTotal + activityCostTotal).toFixed(2)),
                    hourlyRate: rateOf(user),
                    estimatedHours: parseFloat(estimatedHours.toFixed(1)),
                    comparedHours: parseFloat(comparedHours.toFixed(1)),
                    comparedCount: comparedTasks.length,
                    rate: parseFloat(completionRate.toFixed(1)),
                    overrunDetails,
                    underrunDetails,
                    openTasksNoTime,
                    approvedTasksNoTime,
                    totalNoTimeCount,
                    totalReworks,
                    reworkedTasksCount,
                    reworkRate: parseFloat(reworkRate.toFixed(1)),
                };
            })
            .filter(u => u.assignedCount > 0 || u.hours > 0)
            .sort((a, b) => b.completedCount - a.completedCount);
    }, [users, usersById, filteredData]);

    const userCreatedTasksData = useMemo(() => {
        const { tasks: relevantTasks, activities: relevantActivities } = filteredData;

        return [...users]
            .sort((a, b) => (a.name || '').localeCompare(b.name || ''))
            .filter(user => user.role !== 'Amministratore')
            .map(user => {
                const createdTasks = relevantTasks.filter(t => t.createdBy === user.id);

                // Solo task con stima e ore registrate: niente attività calendario (non hanno stima) e niente task non tracciati
                const comparedTasks = createdTasks.filter(t => (t.estimatedDuration || 0) > 0 && (t.timeSpent || 0) > 0);
                const totalHours = comparedTasks.reduce((sum, t) => sum + taskHours(t), 0);
                const estimatedHours = comparedTasks.reduce((sum, t) => sum + (t.estimatedDuration || 0), 0) / 60;

                const activityCounts: { [activity: string]: number } = {};
                createdTasks.forEach(task => {
                    if (task.activityType) {
                        activityCounts[task.activityType] = (activityCounts[task.activityType] || 0) + 1;
                    }
                });

                // Trova gli estremi dei task (sforamento e risparmio)
                let maxOverrunTask: any = null;
                let maxOverrunValue = -Infinity;

                let maxUnderrunTask: any = null;
                let maxUnderrunValue = -Infinity;

                comparedTasks.forEach(task => {
                    const est = (task.estimatedDuration || 0) / 60;
                    const act = (task.timeSpent || 0) / 3600;
                    
                    const overrun = act - est;
                    const underrun = est - act;

                    if (overrun > maxOverrunValue) {
                        maxOverrunValue = overrun;
                        maxOverrunTask = task;
                    }
                    
                    if (underrun > maxUnderrunValue) {
                        maxUnderrunValue = underrun;
                        maxUnderrunTask = task;
                    }
                });

                const overrunDetails = maxOverrunTask && maxOverrunValue > 0 ? {
                    title: maxOverrunTask.title,
                    estimatedHours: parseFloat(((maxOverrunTask.estimatedDuration || 0) / 60).toFixed(1)),
                    actualHours: parseFloat(((maxOverrunTask.timeSpent || 0) / 3600).toFixed(1)),
                    assigneeName: maxOverrunTask.assignedUserId ? (usersById[maxOverrunTask.assignedUserId]?.name || 'Non trovato') : 'Nessuno',
                } : null;

                const underrunDetails = maxUnderrunTask && maxUnderrunValue > 0 ? {
                    title: maxUnderrunTask.title,
                    estimatedHours: parseFloat(((maxUnderrunTask.estimatedDuration || 0) / 60).toFixed(1)),
                    actualHours: parseFloat(((maxUnderrunTask.timeSpent || 0) / 3600).toFixed(1)),
                    assigneeName: maxUnderrunTask.assignedUserId ? (usersById[maxUnderrunTask.assignedUserId]?.name || 'Non trovato') : 'Nessuno',
                } : null;

                // Task con tempo non registrato (creati dall'utente)
                const openTasksNoTime = createdTasks.filter(t => t.status !== 'Approvato' && t.status !== 'Annullato' && (!t.timeSpent || t.timeSpent <= 0)).length;
                const approvedTasksNoTime = createdTasks.filter(t => t.status === 'Approvato' && (!t.timeSpent || t.timeSpent <= 0)).length;

                return {
                    id: user.id,
                    name: user.name,
                    color: user.color,
                    createdCount: createdTasks.length,
                    hours: parseFloat(totalHours.toFixed(1)),
                    estimatedHours: parseFloat(estimatedHours.toFixed(1)),
                    comparedCount: comparedTasks.length,
                    activityCounts,
                    overrunDetails,
                    underrunDetails,
                    openTasksNoTime,
                    approvedTasksNoTime,
                };
            })
            .filter(u => u.createdCount > 0 || u.hours > 0)
            .sort((a, b) => b.createdCount - a.createdCount);
    }, [users, usersById, filteredData]);

    const { futureWorkloadData, sevenDayHeaders } = useMemo(() => {
        const { tasks: activeTasks } = filteredData;
        const relevantTasks = activeTasks.filter(t => t.status !== 'Approvato' && t.status !== 'Annullato' && t.assignedUserId);

        const workload: { [userId: string]: { [date: string]: number } } = {};

        relevantTasks.forEach(task => {
            if (task.assignedUserId && task.dueDate) {
                const dateKey = format(parseISO(task.dueDate), 'yyyy-MM-dd');
                if (!workload[task.assignedUserId]) {
                    workload[task.assignedUserId] = {};
                }
                if (!workload[task.assignedUserId][dateKey]) {
                    workload[task.assignedUserId][dateKey] = 0;
                }
                workload[task.assignedUserId][dateKey] += (task.estimatedDuration || 0) / 60; // convert to hours
            }
        });

        const today = startOfToday();
        const sevenDays = Array.from({ length: 7 }, (_, i) => addDays(today, i));
        const sevenDayKeys = sevenDays.map(d => format(d, 'yyyy-MM-dd'));
        const sevenDayHeaders = sevenDays.map(d => format(d, 'EEE d', { locale: it }));

        const tableData = [...users]
            .sort((a, b) => (a.name || '').localeCompare(b.name || ''))
            .filter(u => u.role !== 'Amministratore' && workload[u.id])
            .map(user => {
                const userWorkload = sevenDayKeys.map(dateKey => workload[user.id]?.[dateKey] || 0);
                return {
                    user,
                    workload: userWorkload
                };
            });

        return { futureWorkloadData: tableData, sevenDayHeaders };
    }, [filteredData, users]);

    const taskStatusDistribution = useMemo(() => {
        const { tasks } = filteredData;
        const statusCounts = tasks.reduce((acc, task) => {
            acc[task.status] = (acc[task.status] || 0) + 1;
            return acc;
        }, {} as Record<string, number>);

        return allTaskStatuses.map(status => ({
            name: status,
            'Task': statusCounts[status] || 0,
        }));
    }, [filteredData]);

    const tasksByPriority = useMemo(() => {
        const { tasks } = filteredData;
        const priorityOrder: Task['priority'][] = ['Critica', 'Alta', 'Media', 'Bassa'];
        const priorityCounts = tasks.reduce((acc, task) => {
            if (task.status !== 'Approvato' && task.status !== 'Annullato') {
                acc[task.priority] = (acc[task.priority] || 0) + 1;
            }
            return acc;
        }, {} as Record<Task['priority'], number>);

        return priorityOrder.map(priority => ({
            name: priority,
            'Task Attivi': priorityCounts[priority] || 0,
        }));
    }, [filteredData]);

    const overdueTasks = useMemo(() => {
        const { tasks } = filteredData;
        return tasks.filter(task => task.dueDate && isBefore(parseISO(task.dueDate), startOfToday()) && task.status !== 'Approvato' && task.status !== 'Annullato')
            .sort((a, b) => {
                if (!a.dueDate || !b.dueDate) return 0;
                return differenceInDays(new Date(), parseISO(b.dueDate)) - differenceInDays(new Date(), parseISO(a.dueDate))
            });
    }, [filteredData]);

    // Gamification leaderboard data
    const gamificationLeaderboard = useMemo(() => {
        const { tasks } = filteredData;

        return users
            .filter(u => u.role !== 'Amministratore' && u.status !== 'Inattivo')
            .map(user => {
                const userTasks = tasks.filter(t => t.assignedUserId === user.id);
                const completedTasks = userTasks.filter(t => t.status === 'Approvato');
                const totalHours = userTasks.reduce((sum, t) => sum + (t.timeSpent || 0), 0) / 3600;

                // Calculate XP based on completed tasks and performance
                const baseXp = completedTasks.length * 25; // 25 XP per task
                const hoursBonus = Math.floor(totalHours / 10) * 10; // 10 XP per 10 hours
                const onTimeBonus = completedTasks.filter(t => {
                    if (!t.dueDate || !t.updatedAt) return false;
                    return new Date(t.updatedAt) <= new Date(t.dueDate);
                }).length * 15; // 15 XP bonus per on-time completion

                const totalXp = baseXp + hoursBonus + onTimeBonus;

                // Calculate streak (simplified - consecutive days with task completion)
                const streak = Math.floor(completedTasks.length / 5); // Simplified streak

                return {
                    id: user.id,
                    name: user.name,
                    xp: totalXp,
                    level: getLevelFromXp(totalXp).level,
                    streak: Math.min(streak, 30), // Cap at 30
                };
            })
            .sort((a, b) => b.xp - a.xp)
            .slice(0, 10);
    }, [users, usersById, filteredData]);

    // Costo orario: ogni utente deve avere 30 €/h salvati nel profilo, da lì parte il calcolo dei costi
    const usersToFix = useMemo(() => users.filter(u => parseRate(u.hourlyRate) !== DEFAULT_HOURLY_RATE), [users]);
    const setAllUserRates = async () => {
        try {
            await Promise.all(usersToFix.map(u => updateUser(u.id, { hourlyRate: DEFAULT_HOURLY_RATE })));
            toast.success(`Costo orario impostato a ${DEFAULT_HOURLY_RATE} € per ${usersToFix.length} utenti`);
        } catch (error) {
            console.error('Errore impostazione costo orario:', error);
            toast.error('Impossibile aggiornare tutti gli utenti', { description: 'Riprova o modifica il costo orario dal profilo utente.' });
        }
    };

    const dataQuality = useMemo(
        () => findDataIssues({ tasks: filteredData.tasks, activities: filteredData.activities, usersById, clientsById }),
        [filteredData, usersById, clientsById]
    );

    const activityData = useMemo(() => {
        const { tasks, activities } = filteredData;
        const presetsById = calendarActivityPresets.reduce((acc, preset) => ({ ...acc, [preset.id]: preset }), {} as Record<string, CalendarActivityPreset>);

        const timeByActivity: Record<string, number> = {};
        const costByActivity: Record<string, number> = {};

        // Task: ore sempre contate; costo = tariffa utente assegnato + overhead (0 se non assegnato)
        tasks.forEach(task => {
            if (task.activityType && task.timeSpent > 0) {
                const { hours, cost } = taskCost(task, usersById);
                timeByActivity[task.activityType] = (timeByActivity[task.activityType] || 0) + hours;
                costByActivity[task.activityType] = (costByActivity[task.activityType] || 0) + cost;
            }
        });

        // Attività calendario: stessa formula, utente = chi ha registrato l'attività
        activities.forEach(activity => {
            const preset = activity.presetId ? presetsById[activity.presetId] : null;
            const activityTypeName = preset ? preset.name : "Attività Manuale";
            const { hours, cost } = activityCost(activity, usersById);
            if (hours > 0) {
                timeByActivity[activityTypeName] = (timeByActivity[activityTypeName] || 0) + hours;
                costByActivity[activityTypeName] = (costByActivity[activityTypeName] || 0) + cost;
            }
        });

        return Object.entries(costByActivity).map(([name, cost]) => ({
            name,
            cost,
            hours: timeByActivity[name] || 0,
            // Tariffa media effettiva ponderata sulle ore (non media semplice delle righe)
            rate: (timeByActivity[name] || 0) > 0 ? cost / timeByActivity[name] : 0,
        })).sort((a, b) => b.cost - a.cost);

    }, [filteredData, calendarActivityPresets, usersById]);

    const clientData = useMemo(() => {
        const { tasks, activities } = filteredData;
        const timeByClient: Record<string, number> = {};
        const costByClient: Record<string, number> = {};

        tasks.forEach(task => {
            if (task.clientId && task.timeSpent > 0) {
                const { hours, cost } = taskCost(task, usersById);
                timeByClient[task.clientId] = (timeByClient[task.clientId] || 0) + hours;
                costByClient[task.clientId] = (costByClient[task.clientId] || 0) + cost;
            }
        });

        // Attività calendario: ore e costo divisi in parti uguali fra i clienti collegati
        activities.forEach(activity => {
            const clientIds = activityClientIds(activity);
            const { hours, cost } = activityCost(activity, usersById);
            if (clientIds.length === 0 || hours <= 0) return;
            clientIds.forEach(clientId => {
                timeByClient[clientId] = (timeByClient[clientId] || 0) + hours / clientIds.length;
                costByClient[clientId] = (costByClient[clientId] || 0) + cost / clientIds.length;
            });
        });

        const clientCosts = Object.entries(costByClient).map(([clientId, cost]) => {
            const client = clientsById[clientId];
            const totalHours = timeByClient[clientId] || 0;
            const averageRate = totalHours > 0 ? cost / totalHours : 0;
            return {
                id: clientId,
                name: client?.name || 'N/D',
                cost,
                hours: totalHours,
                averageRate,
            };
        }).sort((a, b) => b.cost - a.cost);

        const totalCost = clientCosts.reduce((sum, client) => sum + client.cost, 0);
        const maxCost = Math.max(...clientCosts.map(c => c.cost), 0);

        return { clientCosts, totalCost, maxCost };

    }, [filteredData, clientsById, usersById]);

    const monthlyCostTrend = useMemo(() => {
        const costsByMonth: { [month: string]: number } = {};
        const { tasks, activities } = filteredData;

        // Mese di competenza = data di riferimento del task (stessa usata dal filtro date)
        tasks.forEach(task => {
            if (task.timeSpent > 0 && task.dueDate && isPlausibleYear(task.dueDate)) {
                const month = format(parseISO(task.dueDate), 'yyyy-MM');
                costsByMonth[month] = (costsByMonth[month] || 0) + taskCost(task, usersById).cost;
            }
        });

        activities.forEach(activity => {
            const start = activity.startTime || activity.start;
            if (!start) return;
            const month = format(parseISO(start), 'yyyy-MM');
            costsByMonth[month] = (costsByMonth[month] || 0) + activityCost(activity, usersById).cost;
        });

        // Ordina sulla chiave yyyy-MM: ordinare sul nome ("apr 26" < "gen 26") sballava la linea del tempo
        return Object.entries(costsByMonth)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([month, cost]) => ({
                name: format(parseISO(month), 'MMM yy', { locale: it }),
                'Costo Totale': parseFloat(cost.toFixed(2))
            }));

    }, [filteredData, usersById]);

    const avgMonthlyCost = useMemo(() => {
        if (!monthlyCostTrend || monthlyCostTrend.length === 0) return 0;
        const sum = monthlyCostTrend.reduce((acc: number, curr: any) => acc + (curr['Costo Totale'] || 0), 0);
        return sum / monthlyCostTrend.length;
    }, [monthlyCostTrend]);

    const calendarActivityByUser = useMemo(() => {
        const { activities } = filteredData;
        const activityByUser: Record<string, { hours: number, count: number }> = {};

        activities.forEach(activity => {
            if (!activity.userId || !activity.startTime || !activity.endTime) return;

            const durationSeconds = differenceInSeconds(parseISO(activity.endTime), parseISO(activity.startTime));
            const durationHours = durationSeconds / 3600;

            // Guard: skip activities with invalid/negative duration (endTime before startTime)
            if (durationHours <= 0) return;

            if (!activityByUser[activity.userId]) {
                activityByUser[activity.userId] = { hours: 0, count: 0 };
            }
            activityByUser[activity.userId].hours += durationHours;
            activityByUser[activity.userId].count += 1;
        });

        return Object.entries(activityByUser)
            .map(([userId, data]) => ({
                user: usersById[userId],
                hours: parseFloat(data.hours.toFixed(1)),
                count: data.count,
            }))
            .filter(item => item.user)
            .sort((a, b) => b.hours - a.hours);
    }, [filteredData, usersById]);

    // Nuovo: Attività calendario per cliente
    const calendarActivityByClient = useMemo(() => {
        const { activities } = filteredData;
        const activityByClient: Record<string, { hours: number, count: number, cost: number }> = {};

        activities.forEach((activity: any) => {
            const { hours: durationHours, cost } = activityCost(activity, usersById);
            if (durationHours <= 0) return;

            // Se l'attività ha più clienti, dividi proporzionalmente
            const clientIds = activity.clientIds && activity.clientIds.length > 0
                ? activity.clientIds
                : (activity.clientId ? [activity.clientId] : []);

            if (clientIds.length === 0) {
                // Attività senza cliente - raggruppala come "Senza Cliente"
                const noClientKey = '__no_client__';
                if (!activityByClient[noClientKey]) {
                    activityByClient[noClientKey] = { hours: 0, count: 0, cost: 0 };
                }
                activityByClient[noClientKey].hours += durationHours;
                activityByClient[noClientKey].count += 1;
                activityByClient[noClientKey].cost += cost;
            } else {
                const perClientHours = durationHours / clientIds.length;
                const perClientCost = cost / clientIds.length;

                clientIds.forEach((clientId: string) => {
                    if (!activityByClient[clientId]) {
                        activityByClient[clientId] = { hours: 0, count: 0, cost: 0 };
                    }
                    activityByClient[clientId].hours += perClientHours;
                    activityByClient[clientId].count += 1; // Conta ogni attività per ogni cliente
                    activityByClient[clientId].cost += perClientCost;
                });
            }
        });

        return Object.entries(activityByClient)
            .map(([clientId, data]) => ({
                clientId,
                client: clientId === '__no_client__' ? { name: 'Senza Cliente', id: '__no_client__' } : clientsById[clientId],
                hours: parseFloat(data.hours.toFixed(1)),
                count: data.count,
                cost: parseFloat(data.cost.toFixed(2)),
            }))
            .filter(item => item.client)
            .sort((a, b) => b.hours - a.hours);
    }, [filteredData, clientsById, usersById]);

    // Task con scadenza nelle prossime 48h (Alert)
    const upcomingDeadlines48h = useMemo(() => {
        return filteredData.tasks
            .filter((t: any) => isDueWithin48h(t))
            .sort((a: any, b: any) => parseISO(a.dueDate).getTime() - parseISO(b.dueDate).getTime());
    }, [filteredData.tasks]);

    // Prossime attività calendario della settimana
    const upcomingCalendarActivities = useMemo(() => {
        const now = new Date();
        const endOfWeekDate = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
        return filteredData.activities
            ?.filter((a: any) => {
                if (!a.startTime) return false;
                const activityDate = parseISO(a.startTime);
                return activityDate >= now && activityDate <= endOfWeekDate;
            })
            .sort((a: any, b: any) => parseISO(a.startTime).getTime() - parseISO(b.startTime).getTime())
            .slice(0, 5) || [];
    }, [filteredData.activities]);

    // Weekly Activity Heatmap Data
    const weeklyHeatmapData = useMemo(() => {
        const days = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];
        const hours: Record<string, Record<string, number>> = {};

        // Initialize
        days.forEach(day => {
            hours[day] = {};
            users.forEach(user => {
                hours[day][user.id] = 0;
            });
        });

        // Calculate hours worked per day per user from activities
        filteredData.activities.forEach(activity => {
            if (!activity.startTime || !activity.endTime || !activity.userId) return;
            const startDate = parseISO(activity.startTime);
            const dayIndex = startDate.getDay();
            // Convert Sunday = 0 to our index (Mon = 0)
            const adjustedIndex = dayIndex === 0 ? 6 : dayIndex - 1;
            const dayName = days[adjustedIndex];
            const durationHours = differenceInSeconds(parseISO(activity.endTime), startDate) / 3600;

            if (hours[dayName] && hours[dayName][activity.userId] !== undefined) {
                hours[dayName][activity.userId] += durationHours;
            }
        });

        // Also count task time spent
        filteredData.tasks.forEach(task => {
            if (!task.dueDate || !task.assignedUserId || !task.timeSpent) return;
            const taskDate = parseISO(task.dueDate);
            const dayIndex = taskDate.getDay();
            const adjustedIndex = dayIndex === 0 ? 6 : dayIndex - 1;
            const dayName = days[adjustedIndex];
            const taskHours = task.timeSpent / 3600;

            if (hours[dayName] && hours[dayName][task.assignedUserId] !== undefined) {
                hours[dayName][task.assignedUserId] += taskHours;
            }
        });

        // Transform for display
        return days.map(day => ({
            day,
            ...Object.fromEntries(
                users.map(user => [
                    user.name?.split(' ')[0] || user.id,
                    parseFloat((hours[day][user.id] || 0).toFixed(1))
                ])
            ),
            total: parseFloat(Object.values(hours[day]).reduce((sum, h) => sum + h, 0).toFixed(1))
        }));
    }, [filteredData, users]);

    // Radar Chart Data for User Performance Comparison - Only active users
    const userRadarData = useMemo(() => {
        // First, calculate activity for all users
        const usersWithActivity = users.map(user => {
            const userTasks = filteredData.tasks.filter(t => t.assignedUserId === user.id);
            const userActivities = filteredData.activities.filter(a => a.userId === user.id);
            const totalTasks = userTasks.length;
            const completedTasks = userTasks.filter(t => t.status === 'Approvato').length;
            const completionRate = totalTasks > 0 ? (completedTasks / totalTasks) * 100 : 0;

            const totalHours = userActivities.reduce((sum, a) => {
                if (!a.startTime || !a.endTime) return sum;
                return sum + differenceInSeconds(parseISO(a.endTime), parseISO(a.startTime)) / 3600;
            }, 0) + userTasks.reduce((sum, t) => sum + (t.timeSpent || 0) / 3600, 0);

            const onTimeDeliveries = userTasks.filter(t => {
                if (!t.dueDate || t.status !== 'Approvato') return false;
                return true;
            }).length;
            const onTimeRate = completedTasks > 0 ? (onTimeDeliveries / completedTasks) * 100 : 0;

            return {
                user,
                totalTasks,
                completedTasks,
                totalHours,
                completionRate,
                onTimeRate,
                hasActivity: totalTasks > 0 || totalHours > 0,
            };
        })
            // Filter only users with actual activity
            .filter(u => u.hasActivity)
            // Sort by activity (tasks + hours)
            .sort((a, b) => (b.totalTasks + b.totalHours) - (a.totalTasks + a.totalHours))
            // Take top 5
            .slice(0, 5);

        // Transform for radar chart
        return usersWithActivity.map(({ user, completionRate, totalHours, onTimeRate, totalTasks, completedTasks }) => ({
            name: user.name?.split(' ')[0] || 'User',
            fullName: user.name || 'User',
            color: user.color || '#6366f1',
            'Completamento': Math.round(completionRate),
            'Ore Lavorate': Math.min(Math.round(totalHours / 2), 100), // Normalized to 0-100
            'Puntualità': Math.round(onTimeRate),
            'Task Totali': Math.min(totalTasks * 5, 100), // Normalized
            'Produttività': Math.round((completedTasks / Math.max(totalHours, 1)) * 20), // Tasks per hour normalized
        }));
    }, [filteredData, users]);

    // Team Availability Today
    const teamAvailability = useMemo(() => {
        const today = format(new Date(), 'yyyy-MM-dd');
        const absentToday = absences.filter(a => {
            if (!a.startDate || !a.endDate) return false;
            const start = a.startDate;
            const end = a.endDate;
            return today >= start && today <= end && a.status === 'Approvato';
        });

        const absentUserIds = new Set(absentToday.map(a => a.userId));
        const availableUsers = users.filter(u => !absentUserIds.has(u.id));
        const absentUsers = users.filter(u => absentUserIds.has(u.id));

        return {
            available: availableUsers,
            absent: absentUsers,
            total: users.length,
            absenceReasons: absentToday.reduce((acc, a) => {
                acc[a.userId] = a.type || 'Assente';
                return acc;
            }, {} as Record<string, string>),
        };
    }, [users, absences]);

    // Recent Activity Feed (last 10 activities/tasks updated)
    const recentActivityFeed = useMemo(() => {
        const activities: Array<{
            type: 'task' | 'activity' | 'project',
            title: string,
            user: User | undefined,
            timestamp: Date,
            status?: string,
            icon: 'check' | 'clock' | 'file' | 'user',
        }> = [];

        // Recent completed tasks
        filteredData.tasks
            .filter(t => t.status === 'Approvato' && t.updatedAt)
            .slice(0, 5)
            .forEach(t => {
                activities.push({
                    type: 'task',
                    title: t.title,
                    user: t.assignedUserId ? usersById[t.assignedUserId] : undefined,
                    timestamp: t.updatedAt ? (typeof t.updatedAt === 'string' ? parseISO(t.updatedAt) : new Date(t.updatedAt)) : new Date(),
                    status: 'Completato',
                    icon: 'check',
                });
            });

        // Recent activities registered
        filteredData.activities
            .filter(a => a.endTime)
            .slice(0, 5)
            .forEach(a => {
                const preset = a.presetId ? calendarActivityPresets.find(p => p.id === a.presetId) : null;
                activities.push({
                    type: 'activity',
                    title: preset?.name || 'Attività',
                    user: a.userId ? usersById[a.userId] : undefined,
                    timestamp: parseISO(a.endTime!),
                    icon: 'clock',
                });
            });

        // Sort by timestamp descending and take top 8
        return activities
            .sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime())
            .slice(0, 8);
    }, [filteredData, usersById, calendarActivityPresets]);

    // Top Clients by Revenue
    const topClientsByRevenue = useMemo(() => {
        return clientData.clientCosts
            .filter((c: any) => c.cost > 0)
            .sort((a: any, b: any) => b.cost - a.cost)
            .slice(0, 5);
    }, [clientData]);

    // ===== NEW: Client Profitability Analysis =====
    const clientProfitability = useMemo(() => {
        const profitByClient: Record<string, {
            clientId: string;
            name: string;
            budget: number;
            costs: number;
            profit: number;
            profitMargin: number;
            tasksCompleted: number;
            hoursLogged: number;
        }> = {};

        // Calculate costs and hours per client from tasks
        filteredData.tasks.forEach(task => {
            if (!task.clientId) return;
            const clientId = task.clientId;
            const client = clientsById[clientId];
            if (!client) return;

            if (!profitByClient[clientId]) {
                profitByClient[clientId] = {
                    clientId,
                    name: client.name,
                    budget: client.budget || 0,
                    costs: 0,
                    profit: 0,
                    profitMargin: 0,
                    tasksCompleted: 0,
                    hoursLogged: 0,
                };
            }

            const { hours, cost } = taskCost(task, usersById);

            profitByClient[clientId].costs += cost;
            profitByClient[clientId].hoursLogged += hours;
            if (task.status === 'Approvato') {
                profitByClient[clientId].tasksCompleted += 1;
            }
        });

        // Attività calendario: stesso modello di costo dei widget "Costi per cliente"
        filteredData.activities.forEach(activity => {
            const clientIds = activityClientIds(activity);
            const { hours, cost } = activityCost(activity, usersById);
            if (clientIds.length === 0 || hours <= 0) return;
            clientIds.forEach(clientId => {
                const client = clientsById[clientId];
                if (!client) return;
                if (!profitByClient[clientId]) {
                    profitByClient[clientId] = {
                        clientId, name: client.name, budget: client.budget || 0,
                        costs: 0, profit: 0, profitMargin: 0, tasksCompleted: 0, hoursLogged: 0,
                    };
                }
                profitByClient[clientId].costs += cost / clientIds.length;
                profitByClient[clientId].hoursLogged += hours / clientIds.length;
            });
        });

        // Calculate profit and margin
        Object.values(profitByClient).forEach(client => {
            client.profit = client.budget - client.costs;
            client.profitMargin = client.budget > 0
                ? ((client.budget - client.costs) / client.budget) * 100
                : 0;
        });

        // Solo clienti con un budget: senza budget il margine è sempre 0% e l'ordinamento per utile
        // mostrava i clienti con meno costi (i 7 micro-clienti da 25-46 €), che non dicono nulla
        return Object.values(profitByClient)
            .filter(c => c.budget > 0)
            .sort((a, b) => a.profit - b.profit); // prima chi è più in perdita
    }, [filteredData.tasks, filteredData.activities, clientsById, usersById]);

    const clientsWithoutBudget = useMemo(
        () => clients.filter((c: any) => !(c.budget > 0)).length,
        [clients]
    );

    // ===== NEW: Predictive Delivery Analytics =====
    const predictiveDelivery = useMemo(() => {
        // Analyze completed tasks to predict future delivery times
        const completedWithEstimates = filteredData.tasks.filter(t =>
            t.status === 'Approvato' &&
            t.estimatedDuration > 0 &&
            t.timeSpent && t.timeSpent > 0
        );

        // Calculate average deviation by activity type
        const deviationByType: Record<string, {
            type: string;
            avgDeviation: number;
            samples: number;
            accuracyRate: number;
        }> = {};

        completedWithEstimates.forEach(task => {
            const type = task.activityType || 'Altro';
            const estimatedSeconds = task.estimatedDuration * 60;
            const actualSeconds = task.timeSpent || 0;
            const deviation = ((actualSeconds - estimatedSeconds) / estimatedSeconds) * 100;

            if (!deviationByType[type]) {
                deviationByType[type] = {
                    type,
                    avgDeviation: 0,
                    samples: 0,
                    accuracyRate: 0
                };
            }
            deviationByType[type].samples += 1;
            deviationByType[type].avgDeviation += deviation;
        });

        // Finalize averages
        Object.values(deviationByType).forEach(item => {
            if (item.samples > 0) {
                item.avgDeviation = item.avgDeviation / item.samples;
                // Accuracy: 100% if perfectly estimated, decreasing with deviation
                item.accuracyRate = Math.max(0, 100 - Math.abs(item.avgDeviation));
            }
        });

        // Predict active tasks
        const activeTasks = filteredData.tasks.filter(t =>
            t.status !== 'Approvato' && t.status !== 'Annullato' && t.dueDate
        );

        // Le più urgenti per prime: prima si prendevano i primi 10 in ordine di caricamento
        const byDue = [...activeTasks].sort((a, b) => new Date(a.dueDate!).getTime() - new Date(b.dueDate!).getTime());
        const predictions = byDue.slice(0, 10).map(task => {
            const type = task.activityType || 'Altro';
            const deviation = deviationByType[type]?.avgDeviation || 0;
            const predictedDelay = deviation > 0 ? Math.ceil(deviation / 10) : 0; // days of delay

            const originalDue = new Date(task.dueDate!);
            const lateDays = overdueDays(originalDue);
            const predictedDue = new Date(originalDue);
            predictedDue.setDate(predictedDue.getDate() + predictedDelay);

            return {
                task,
                originalDue,
                predictedDue,
                predictedDelay,
                overdueDays: lateDays,
                risk: deliveryRisk(predictedDelay, lateDays),
            };
        });

        return {
            deviationByType: Object.values(deviationByType).sort((a, b) => b.samples - a.samples),
            predictions,
            overallAccuracy: Object.values(deviationByType).reduce((sum, d) => sum + d.accuracyRate, 0) /
                (Object.keys(deviationByType).length || 1),
        };
    }, [filteredData.tasks]);

    // ===== NEW: Efficiency Trends =====
    const efficiencyTrends = useMemo(() => {
        const monthlyData: Record<string, {
            month: string;
            estimated: number;
            actual: number;
            efficiency: number;
            tasksCompleted: number;
        }> = {};

        filteredData.tasks
            .filter(t => t.status === 'Approvato' && t.updatedAt)
            .forEach(task => {
                const month = typeof task.updatedAt === 'string'
                    ? format(parseISO(task.updatedAt), 'yyyy-MM')
                    : format(new Date(task.updatedAt as unknown as string | number | Date), 'yyyy-MM');

                if (!monthlyData[month]) {
                    monthlyData[month] = {
                        month,
                        estimated: 0,
                        actual: 0,
                        efficiency: 0,
                        tasksCompleted: 0
                    };
                }

                monthlyData[month].estimated += task.estimatedDuration || 0;
                monthlyData[month].actual += (task.timeSpent || 0) / 60; // convert to minutes
                monthlyData[month].tasksCompleted += 1;
            });

        // Calculate efficiency percentage
        Object.values(monthlyData).forEach(data => {
            data.efficiency = data.actual > 0
                ? Math.round((data.estimated / data.actual) * 100)
                : 100;
        });

        return Object.values(monthlyData)
            .sort((a, b) => (a.month || '').localeCompare(b.month || ''))
            .slice(-6) // Last 6 months
            .map(d => ({
                ...d,
                name: format(parseISO(d.month + '-01'), 'MMM', { locale: it }),
            }));
    }, [filteredData.tasks]);

    if (isLoadingLayout) {
        return <div className="space-y-8">
            <Skeleton className="h-10 w-1/3" />
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
                <Skeleton className="h-28" />
                <Skeleton className="h-28" />
                <Skeleton className="h-28" />
                <Skeleton className="h-28" />
            </div>
            <Skeleton className="h-72" />
            <Skeleton className="h-96" />
        </div>;
    }

    // CSV Export function
    const handleExportCSV = () => {
        const { tasks, projects } = filteredData;

        // Create CSV content
        let csvContent = "data:text/csv;charset=utf-8,";

        // Tasks section
        csvContent += "=== REPORT TASK ===\n";
        csvContent += "Titolo,Stato,Scadenza,Assegnatario,Ore Registrate,Cliente\n";
        tasks.forEach(task => {
            const assignee = task.assignedUserId ? usersById[task.assignedUserId]?.name || 'Utente eliminato' : 'Non assegnato';
            const client = task.clientId ? clientsById[task.clientId]?.name || 'Cliente eliminato' : 'Senza cliente';
            const hours = ((task.timeSpent || 0) / 3600).toFixed(1);
            csvContent += `"${task.title}","${task.status}","${task.dueDate || 'N/D'}","${assignee}","${hours}h","${client}"\n`;
        });

        csvContent += "\n=== REPORT PROGETTI ===\n";
        csvContent += "Nome,Stato,Priorità,Data Inizio,Data Fine,Team Leader,Cliente\n";
        projects.forEach(project => {
            const teamLeader = project.teamLeaderId ? usersById[project.teamLeaderId]?.name || 'Utente eliminato' : 'Non assegnato';
            const client = project.clientId ? clientsById[project.clientId]?.name || 'Cliente eliminato' : 'Senza cliente';
            csvContent += `"${project.name}","${project.status}","${project.priority}","${project.startDate || 'N/D'}","${project.endDate || 'N/D'}","${teamLeader}","${client}"\n`;
        });

        // Download
        const encodedUri = encodeURI(csvContent);
        const link = document.createElement("a");
        link.setAttribute("href", encodedUri);
        link.setAttribute("download", `dashboard_report_${format(new Date(), 'yyyy-MM-dd')}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    return (
        <div className="space-y-6">
            {/* Protezione accesso */}
            {isAccessDenied ? (
                <div className="flex items-center justify-center min-h-screen">
                    <Card className="w-full max-w-md">
                        <CardHeader>
                            <CardTitle className="text-destructive">Accesso Negato</CardTitle>
                            <CardDescription>
                                Non hai i permessi per accedere a questa pagina.
                                Solo gli Amministratori possono visualizzare la dashboard.
                            </CardDescription>
                        </CardHeader>
                    </Card>
                </div>
            ) : (<>
            <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
                <div className="flex flex-col gap-2">
                    <h1 className="text-2xl font-bold">Dashboard Admin</h1>
                    <p className="text-sm text-muted-foreground">
                        {view === 'operativa'
                            ? 'Quello che serve oggi: scadenze, task in corso, team.'
                            : 'Performance del team, costi, redditività e qualità dei dati.'}
                    </p>
                    <div role="tablist" aria-label="Vista della dashboard" className="inline-flex w-fit rounded-full border border-border/60 p-1 mt-1">
                        {([['operativa', 'Operativa'], ['analisi', 'Analisi e Costi']] as const).map(([id, label]) => (
                            <button
                                key={id}
                                role="tab"
                                aria-selected={view === id}
                                onClick={() => changeView(id)}
                                className={cn(
                                    'px-4 py-1.5 rounded-full text-sm font-medium transition-colors',
                                    view === id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
                                )}
                            >
                                {label}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
                    {isLoadingWorkData ? (
                    // Contatori in caricamento: niente «0», che sembra un dato vero
                    <div className="flex flex-wrap items-center gap-2" aria-busy="true" aria-label="Caricamento contatori">
                        {[112, 80, 72, 96, 64].map((w, i) => (
                            <div key={i} className="h-[22px] rounded-full bg-muted animate-pulse" style={{ width: w }} />
                        ))}
                    </div>
                    ) : (
                    <div className="flex flex-wrap items-center gap-2">
                        <Badge className="bg-primary/20 text-primary border-primary/30">
                             In corso: <AnimatedCounter value={globalKpis.activeProjects} duration={800} />/{globalKpis.totalProjects} progetti
                        </Badge>
                        <Badge className="bg-destructive/20 text-destructive border-destructive/30">
                             Scaduti: <AnimatedCounter value={globalKpis.atRiskProjects} duration={800} />
                        </Badge>
                        <Badge className="bg-primary/20 text-primary border-primary/30">
                             Attivi: <AnimatedCounter value={globalKpis.inProgressTasks} duration={800} />
                        </Badge>
                        <Badge className="bg-amber-500/20 text-amber-600 dark:text-amber-400 border-amber-500/30">
                            ⏰ Scadenze: <AnimatedCounter value={globalKpis.upcomingDeadlines} duration={800} />
                        </Badge>
                        {/* Trend indicators */}
                        <Badge className={`${globalKpis.trends.completedTasks >= 0 ? 'bg-emerald-500/20 text-emerald-600' : 'bg-red-500/20 text-red-600'} border-transparent`}>
                            {globalKpis.trends.completedTasks >= 0 ? '↑' : '↓'} {Math.abs(globalKpis.trends.completedTasks).toFixed(0)}% task
                        </Badge>
                    </div>
                    )}
                    <div className="flex items-center gap-2">
                        <Button variant="outline" size="sm" className="hidden sm:flex gap-2" onClick={handleExportCSV}>
                            <Download className="h-4 w-4" />
                            Esporta CSV
                        </Button>
                        <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => window.location.reload()}>
                            <RefreshCw className="h-4 w-4" />
                        </Button>
                    </div>
                </div>
            </div>

            {/* Nuovi Widget Dashboard */}
            {isWidgetVisible('widgets_top') && (
                <AnimatedGrid className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                    {isLoadingLayout ? (
                        <>
                            <Skeleton className="h-[200px] w-full rounded-lg" />
                            <Skeleton className="h-[200px] w-full rounded-lg" />
                            <Skeleton className="h-[200px] w-full rounded-lg" />
                        </>
                    ) : (
                        <>
                            <AnimatedGridItem>
                                <DeadlineCountdownWidget
                                    tasks={allTasks}
                                    onTaskClick={(taskId) => window.location.href = `/tasks?taskId=${taskId}`}
                                />
                            </AnimatedGridItem>

                            <AnimatedGridItem>
                                <UpcomingBirthdaysWidget users={users} />
                            </AnimatedGridItem>

                            {/* In alto ciò che richiede un'azione; il meteo è sceso in fondo alla pagina */}
                            <AnimatedGridItem>
                                <ApprovalQueueWidget tasks={allTasks} clientsById={clientsById} usersById={usersById} />
                            </AnimatedGridItem>
                        </>
                    )}
                </AnimatedGrid>
            )}

            {/* Smart Alerts Section */}
            {isWidgetVisible('alerts_smart') && smartAlerts.length > 0 && (
                <AnimatedGrid className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {smartAlerts.map((alert, index) => (
                        <AnimatedGridItem key={index}>
                            <Card className={`glass-card border-l-4 ${alert.type === 'critical' ? 'border-l-red-500 bg-red-500/5' :
                                alert.type === 'warning' ? 'border-l-amber-500 bg-amber-500/5' :
                                    'border-l-primary bg-primary/5'
                                }`}>
                                <CardContent className="p-3 flex items-center gap-3">
                                    <div className={`p-2 rounded-full ${alert.type === 'critical' ? 'bg-red-500/20' :
                                        alert.type === 'warning' ? 'bg-amber-500/20' :
                                            'bg-primary/20'
                                        }`}>
                                        {alert.type === 'critical' ? <AlertTriangle className="h-4 w-4 text-red-500" /> :
                                            alert.type === 'warning' ? <Clock className="h-4 w-4 text-amber-500" /> :
                                                <Bell className="h-4 w-4 text-primary" />}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <p className="text-sm font-medium truncate">{alert.message}</p>
                                        <p className="text-xs text-muted-foreground">Richiede attenzione</p>
                                    </div>
                                    <Badge variant={alert.type === 'critical' ? 'destructive' : 'secondary'} className="shrink-0">
                                        {alert.count}
                                    </Badge>
                                </CardContent>
                            </Card>
                        </AnimatedGridItem>
                    ))}
                </AnimatedGrid>
            )}

            {/* Active Tasks - Chi sta lavorando su cosa */}
            {isWidgetVisible('active_timers') && (
                <Card className="glass-card bg-transparent">
                    <CardHeader className="pb-3">
                        <CardTitle className="flex items-center gap-2">
                            <Clock className="h-5 w-5 text-emerald-500" />
                            Task in Lavorazione
                        </CardTitle>
                        <CardDescription>Task attualmente in corso con registrazione tempo</CardDescription>
                    </CardHeader>
                    <CardContent>
                        {isLoadingWorkData ? (
                            <div className="space-y-3" aria-busy="true">
                                {[0, 1, 2].map(i => <div key={i} className="h-12 rounded-lg bg-muted animate-pulse" />)}
                            </div>
                        ) : allTasks.filter(t => t.timerStartedAt && t.status !== 'Approvato' && t.status !== 'Annullato').length === 0 ? (
                            <p className="text-muted-foreground text-sm text-center py-4">
                                {allTasks.filter(t => t.status === 'In Lavorazione').length > 0
                                    ? `Nessun timer attivo, ma ${allTasks.filter(t => t.status === 'In Lavorazione').length} task sono In Lavorazione senza timer avviato`
                                    : 'Nessun task con timer attivo al momento'}
                            </p>
                        ) : (
                            <div className="space-y-3">
                                {allTasks.filter(t => t.timerStartedAt && t.status !== 'Approvato' && t.status !== 'Annullato').map(task => {
                                    const client = clients.find(c => c.id === task.clientId);
                                    const workingUser = users.find(u => u.id === task.timerUserId);
                                    return (
                                        <div key={task.id} className="flex items-center justify-between p-3 rounded-lg bg-muted/50 hover:bg-muted transition-colors">
                                            <div className="flex items-center gap-3">
                                                <div className="h-10 w-10 rounded-full flex items-center justify-center text-white text-sm font-medium" style={{ backgroundColor: workingUser?.color || '#6b7280' }}>
                                                    {(workingUser?.name || "").split(' ').map(n => n[0]).join('').slice(0, 2) || '?'}
                                                </div>
                                                <div>
                                                    <p className="font-medium text-sm">{task.title}</p>
                                                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                                        <span className="flex items-center gap-1">
                                                            <Briefcase className="h-3 w-3" />
                                                            {client?.name || 'Cliente non assegnato'}
                                                        </span>
                                                        <span>•</span>
                                                        <span>{workingUser?.name || 'Utente sconosciuto'}</span>
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-2">
                                                <Badge variant="outline" className="text-emerald-600 border-emerald-200 bg-emerald-50">
                                                    <Clock className="h-3 w-3 mr-1 animate-breathing-custom" />
                                                    In corso
                                                </Badge>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </CardContent>
                </Card>
            )}

            {/* NEW: Quick Actions, Team Availability & Recent Activity */}
            {isWidgetVisible('quick_feed') && (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    {/* Quick Actions */}
                    <Card className="lg:col-span-1 glass-card bg-transparent">
                        <CardHeader className="pb-3">
                            <CardTitle className="flex items-center gap-2 text-base">
                                <Target className="h-4 w-4" /> Azioni Rapide
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-2">
                            <Button variant="outline" className="w-full justify-start gap-2" size="sm">
                                <ClipboardList className="h-4 w-4" /> Nuovo Task
                            </Button>
                            <Button variant="outline" className="w-full justify-start gap-2" size="sm">
                                <Briefcase className="h-4 w-4" /> Nuovo Progetto
                            </Button>
                            <Button variant="outline" className="w-full justify-start gap-2" size="sm">
                                <Building2 className="h-4 w-4" /> Nuovo Cliente
                            </Button>
                            <Button variant="outline" className="w-full justify-start gap-2" size="sm">
                                <Clock className="h-4 w-4" /> Registra Attività
                            </Button>
                        </CardContent>
                    </Card>

                    {/* Team Availability */}
                    <Card className="lg:col-span-1 glass-card bg-transparent">
                        <CardHeader className="pb-3">
                            <CardTitle className="flex items-center gap-2 text-base">
                                <Users className="h-4 w-4" /> Team Oggi
                            </CardTitle>
                            <CardDescription>
                                {teamAvailability.available.length}/{teamAvailability.total} disponibili
                                {absences.length === 0 && ' · nessuna assenza registrata nel sistema'}
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            <div className="space-y-3">
                                {teamAvailability.absent.length > 0 && (
                                    <div className="space-y-2">
                                        <p className="text-xs font-medium text-muted-foreground uppercase">Assenti</p>
                                        <div className="flex flex-wrap gap-2">
                                            {(teamAvailability?.absent || []).slice(0, 4).map(user => (
                                                <div key={user.id} className="flex items-center gap-1.5 bg-red-500/10 rounded-full px-2 py-1">
                                                    <Avatar className="h-5 w-5">
                                                        <AvatarFallback className="text-xs" style={{ backgroundColor: user.color || '#ef4444', color: 'white' }}>
                                                            {user.name ? getInitials(user.name) : '?'}
                                                        </AvatarFallback>
                                                    </Avatar>
                                                    <span className="text-xs text-red-600">{user.name?.split(' ')[0]}</span>
                                                </div>
                                            ))}
                                            {teamAvailability.absent.length > 4 && (
                                                <Badge variant="secondary" className="text-xs">+{teamAvailability.absent.length - 4}</Badge>
                                            )}
                                        </div>
                                    </div>
                                )}
                                <div className="space-y-2">
                                    <p className="text-xs font-medium text-muted-foreground uppercase">Disponibili</p>
                                    <div className="flex -space-x-2">
                                        {(teamAvailability?.available || []).slice(0, 8).map(user => (
                                            <Avatar key={user.id} className="h-8 w-8 border-2 border-background" title={user.name}>
                                                <AvatarFallback className="text-xs" style={{ backgroundColor: user.color || '#10b981', color: 'white' }}>
                                                    {user.name ? getInitials(user.name) : '?'}
                                                </AvatarFallback>
                                            </Avatar>
                                        ))}
                                        {teamAvailability.available.length > 8 && (
                                            <div className="h-8 w-8 rounded-full bg-muted border-2 border-background flex items-center justify-center text-xs font-medium">
                                                +{teamAvailability.available.length - 8}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </CardContent>
                    </Card>

                    {/* Recent Activity Feed */}
                    <Card className="lg:col-span-1 glass-card">
                        <CardHeader className="pb-3">
                            <CardTitle className="flex items-center gap-2 text-base">
                                <Activity className="h-4 w-4" /> Attività Recenti
                            </CardTitle>
                        </CardHeader>
                        <CardContent>
                            {recentActivityFeed.length > 0 ? (
                                <div className="space-y-3 max-h-[200px] overflow-y-auto">
                                    {recentActivityFeed.map((activity, index) => (
                                        <div key={index} className="flex items-start gap-3">
                                            <div className={`p-1.5 rounded-full shrink-0 ${activity.icon === 'check' ? 'bg-emerald-500/20' : 'bg-primary/20'
                                                }`}>
                                                {activity.icon === 'check' ? (
                                                    <CheckCircle className="h-3 w-3 text-emerald-500" />
                                                ) : (
                                                    <Clock className="h-3 w-3 text-primary" />
                                                )}
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <p className="text-sm font-medium truncate">{activity.title}</p>
                                                <p className="text-xs text-muted-foreground">
                                                    {activity.user?.name?.split(' ')[0] || 'Sistema'} · {format(activity.timestamp, 'dd/MM HH:mm')}
                                                </p>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <p className="text-sm text-muted-foreground text-center py-4">Nessuna attività recente.</p>
                            )}
                        </CardContent>
                    </Card>
                </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <Collapsible open={isFiltersOpen} onOpenChange={setIsFiltersOpen}>
                    <Card className="rounded-xl glass-card bg-transparent h-full">
                        <CollapsibleTrigger asChild>
                            <CardHeader className="cursor-pointer hover:bg-muted/50 transition-colors rounded-t-xl">
                                <CardTitle className="flex items-center gap-2 text-lg justify-between">
                                    <span className="flex items-center gap-2">
                                        <Filter className="h-5 w-5" />
                                        Filtri
                                        {isFiltersOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                                    </span>
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        className="h-8"
                                        onClick={(e: React.MouseEvent) => { e.stopPropagation(); resetFilters(); }}
                                    >
                                        <Eraser className="mr-2 h-4 w-4" />
                                        Reset
                                    </Button>
                                </CardTitle>
                            </CardHeader>
                        </CollapsibleTrigger>
                        <CollapsibleContent>
                            <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4 pb-4">
                                <div className="flex flex-col gap-1.5 col-span-1 sm:col-span-2">
                                    <Label>Periodo</Label>
                                    <div className="flex flex-col sm:flex-row items-center gap-2">
                                        <DatePickerDialog
                                            value={filters.startDate || undefined}
                                            onChange={(date) => handleFilterChange('startDate', date || null)}
                                            label="Inizio"
                                        />
                                        <DatePickerDialog
                                            value={filters.endDate || undefined}
                                            onChange={(date) => handleFilterChange('endDate', date || null)}
                                            label="Fine"
                                        />
                                    </div>
                                    <div className="flex flex-wrap gap-2 mt-1">
                                        <Button variant="outline" size="sm" onClick={() => setDateShortcut('week')}>Settimana</Button>
                                        <Button variant="outline" size="sm" onClick={() => setDateShortcut('month')}>Mese</Button>
                                        <Button variant="outline" size="sm" onClick={() => setDateShortcut('quarter')}>Trimestre</Button>
                                        <Button variant="outline" size="sm" onClick={() => setDateShortcut('last3months')}>Ultimi 3 Mesi</Button>
                                        <Button variant="outline" size="sm" onClick={() => setDateShortcut('year')}>Anno</Button>
                                    </div>
                                </div>
                                <div className="flex flex-col gap-1.5">
                                    <Label htmlFor="client-filter">Cliente</Label>
                                    <Select value={filters.clientId} onValueChange={(value: string) => handleFilterChange('clientId', value)}>
                                        <SelectTrigger id="client-filter"><SelectValue placeholder="Tutti i Clienti" /></SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="all">Tutti i Clienti</SelectItem>
                                            {[...clients].sort((a: any, b: any) => (a.name || '').localeCompare(b.name || '')).map((c: any) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="flex flex-col gap-1.5">
                                    <Label htmlFor="user-filter">Collaboratore</Label>
                                    <Select value={filters.userId} onValueChange={(value: string) => handleFilterChange('userId', value)}>
                                        <SelectTrigger id="user-filter"><SelectValue placeholder="Tutti i Collaboratori" /></SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="all">Tutti i Collaboratori</SelectItem>
                                            {[...users].sort((a: any, b: any) => (a.name || '').localeCompare(b.name || '')).map((u: any) => <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>)}
                                        </SelectContent>
                                    </Select>
                                </div>
                            </CardContent>
                        </CollapsibleContent>
                    </Card>
                </Collapsible>

                <Collapsible open={isWidgetsPanelOpen} onOpenChange={setIsWidgetsPanelOpen}>
                    <Card className="rounded-xl glass-card bg-transparent h-full">
                        <CollapsibleTrigger asChild>
                            <CardHeader className="cursor-pointer hover:bg-muted/50 transition-colors rounded-t-xl">
                                <CardTitle className="flex items-center gap-2 text-lg justify-between">
                                    <span className="flex items-center gap-2">
                                        <Eye className="h-5 w-5" />
                                        Personalizza Vista
                                        {isWidgetsPanelOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                                    </span>
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        className="h-8"
                                        onClick={(e: React.MouseEvent) => {
                                            e.stopPropagation();
                                            setVisibleWidgets(ADMIN_WIDGETS.map(w => w.id));
                                            localStorage.setItem('admin_dashboard_widgets', JSON.stringify(ADMIN_WIDGETS.map(w => w.id)));
                                        }}
                                    >
                                        Mostra Tutto
                                    </Button>
                                </CardTitle>
                            </CardHeader>
                        </CollapsibleTrigger>
                        <CollapsibleContent>
                            <CardContent className="p-4">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 max-h-[220px] overflow-y-auto pr-2">
                                    {ADMIN_WIDGETS.map((widget) => (
                                        <div key={widget.id} className="flex items-center space-x-2 py-1">
                                            <Checkbox
                                                id={`widget-toggle-${widget.id}`}
                                                checked={visibleWidgets.includes(widget.id)}
                                                onCheckedChange={() => toggleWidget(widget.id)}
                                            />
                                            <label
                                                htmlFor={`widget-toggle-${widget.id}`}
                                                className="text-sm font-medium leading-none cursor-pointer select-none truncate"
                                                title={widget.label}
                                            >
                                                {widget.label}
                                            </label>
                                        </div>
                                    ))}
                                </div>
                            </CardContent>
                        </CollapsibleContent>
                    </Card>
                </Collapsible>
            </div>


            {/* Alert Scadenze Imminenti (entro 48h) */}
            {view === 'operativa' && upcomingDeadlines48h.length > 0 && (
                <div className="bg-destructive/10 border border-destructive/20 rounded-xl p-4 flex flex-col md:flex-row items-start md:items-center gap-4 animate-in fade-in slide-in-from-top-2">
                    <div className="p-2 bg-destructive/20 rounded-full shrink-0">
                        <AlertTriangle className="h-6 w-6 text-destructive" />
                    </div>
                    <div className="flex-1">
                        <h3 className="font-semibold text-destructive flex items-center gap-2">
                            Attenzione: {upcomingDeadlines48h.length} Task in scadenza nelle prossime 48h
                        </h3>
                        <p className="text-sm text-destructive/80">
                            È richiesto un intervento immediato per evitare ritardi.
                        </p>
                    </div>
                    <div className="flex gap-2 w-full md:w-auto overflow-x-auto pb-2 md:pb-0">
                        {upcomingDeadlines48h.slice(0, 3).map((task: any) => (
                            <div key={task.id} className="bg-background/50 border border-destructive/20 rounded-lg p-2 min-w-[200px] flex items-center gap-3 shadow-sm">
                                <div className={`w-1 h-8 rounded-full ${task.priority === 'Critica' ? 'bg-destructive' : 'bg-amber-500'
                                    }`} />
                                <div className="flex-1 min-w-0">
                                    <p className="text-sm font-medium truncate">{task.title}</p>
                                    <p className="text-xs text-muted-foreground truncate">
                                        {usersById[task.assignedUserId]?.name || 'Non assegnato'} • {format(parseISO(task.dueDate), 'dd/MM HH:mm')}
                                    </p>
                                </div>
                            </div>
                        ))}
                        {upcomingDeadlines48h.length > 3 && (
                            <div className="flex items-center justify-center bg-background/50 border border-destructive/20 rounded-lg p-2 min-w-[50px] shadow-sm">
                                <span className="text-sm font-bold text-destructive">+{upcomingDeadlines48h.length - 3}</span>
                            </div>
                        )}
                    </div>
                </div>
            )}

            <div className="grid grid-cols-1 gap-8">
                {/* Performance Utenti - Layout a Card */}
                {isWidgetVisible('chart_performance') && (
                    <Card className="glass-card bg-transparent">
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2"><Users className="h-5 w-5" /> Performance Utenti</CardTitle>
                            <CardDescription>Riepilogo delle attività e delle performance per utente nel periodo selezionato.</CardDescription>
                        </CardHeader>
                        <CardContent>
                            {userPerformanceData.length > 0 ? (
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                                    {userPerformanceData.map((user, index) => {
                                        const efficiency = user.estimatedHours > 0
                                            ? ((user.comparedHours / user.estimatedHours) * 100)
                                            : 0;
                                        const efficiencyStatus = efficiency === 0 ? 'neutral' :
                                            efficiency <= 90 ? 'excellent' :
                                                efficiency <= 110 ? 'good' : 'over';
                                        const efficiencyColor = efficiencyStatus === 'excellent' ? '#10b981' :
                                            efficiencyStatus === 'good' ? '#3b82f6' :
                                                efficiencyStatus === 'over' ? '#f59e0b' : '#9ca3af';
                                        const isTopPerformer = index < 3 && user.completedCount > 0;
                                        const rankEmoji = index === 0 ? '' : index === 1 ? '' : index === 2 ? '' : '';

                                        return (
                                            <Card key={user.id} className={`relative overflow-hidden transition-all hover:shadow-lg ${isTopPerformer ? 'ring-2 ring-primary/20' : ''}`}>
                                                {isTopPerformer && (
                                                    <div className="absolute top-2 right-2 text-xl">{rankEmoji}</div>
                                                )}
                                                <CardHeader className="pb-2 text-center">
                                                    <Avatar className="h-16 w-16 mx-auto border-4" style={{ borderColor: user.color || '#6366f1' }}>
                                                        <AvatarImage src={getUserAvatar(user)} alt={user.name} />
                                                        <AvatarFallback className="text-xl" style={{ backgroundColor: user.color || '#6366f1', color: 'white' }}>
                                                            {user.name ? getInitials(user.name) : '?'}
                                                        </AvatarFallback>
                                                    </Avatar>
                                                    <CardTitle className="text-lg mt-2">{user.name}</CardTitle>
                                                    <CardDescription className="text-xs">
                                                        {user.assignedCount > 0
                                                            ? `${user.rate.toFixed(0)}% completamento`
                                                            : 'Nessun task assegnato'}
                                                    </CardDescription>
                                                </CardHeader>
                                                <CardContent className="space-y-4">
                                                    {/* Stats Grid */}
                                                    <div className="grid grid-cols-3 gap-2 text-center">
                                                        <div className="bg-muted/50 rounded-lg p-2">
                                                            <div className="text-lg font-bold text-primary">{user.assignedCount}</div>
                                                            <div className="text-xs text-muted-foreground uppercase">Assegnati</div>
                                                        </div>
                                                        <div className="bg-muted/50 rounded-lg p-2">
                                                            <div className="text-lg font-bold text-emerald-600">{user.completedCount}</div>
                                                            <div className="text-xs text-muted-foreground uppercase">Completati</div>
                                                        </div>
                                                        <div className="bg-muted/50 rounded-lg p-2">
                                                            <div className="text-lg font-bold">{user.hours}h</div>
                                                            <div className="text-xs text-muted-foreground uppercase">Ore</div>
                                                        </div>
                                                    </div>

                                                    {/* Ore e costi separati: task vs attività calendario */}
                                                    <div className="grid grid-cols-3 gap-x-2 gap-y-1 text-xs font-mono">
                                                        <span />
                                                        <span className="text-muted-foreground text-right">Ore</span>
                                                        <span className="text-muted-foreground text-right">Costo</span>
                                                        <span className="text-muted-foreground">Task</span>
                                                        <span className="text-right">{user.taskHours}h</span>
                                                        <span className="text-right">{formatCurrency(user.taskCost)}</span>
                                                        <span className="text-muted-foreground">Attività</span>
                                                        <span className="text-right">{user.activityHours}h</span>
                                                        <span className="text-right">{formatCurrency(user.activityCost)}</span>
                                                        <span className="font-semibold">Totale</span>
                                                        <span className="text-right font-semibold">{user.hours}h</span>
                                                        <span className="text-right font-semibold">{formatCurrency(user.totalCost)}</span>
                                                    </div>

                                                    {/* Efficiency Indicator */}
                                                    {user.estimatedHours > 0 && (
                                                        <div className="space-y-1">
                                                            <div className="flex justify-between text-xs">
                                                                <span className="text-muted-foreground">Efficienza</span>
                                                                <span className="font-semibold" style={{ color: efficiencyColor }}>
                                                                    {efficiency.toFixed(0)}%
                                                                </span>
                                                            </div>
                                                            <div className="h-2 bg-muted rounded-full overflow-hidden">
                                                                <div
                                                                    className="h-full rounded-full transition-all"
                                                                    style={{
                                                                        width: `${Math.min(efficiency, 150) / 1.5}%`,
                                                                        backgroundColor: efficiencyColor
                                                                    }}
                                                                />
                                                            </div>
                                                            <div className="flex justify-between text-xs text-muted-foreground">
                                                                <span>{user.comparedHours}h effettive</span>
                                                                <span>{user.estimatedHours}h stimate</span>
                                                            </div>
                                                            <div className="text-xs text-muted-foreground">su {user.comparedCount} task con stima e ore registrate</div>
                                                        </div>
                                                    )}

                                                    {/* Completion Progress */}
                                                    {user.assignedCount > 0 && (
                                                        <div className="pt-2 border-t">
                                                            <div className="flex items-center justify-between">
                                                                <span className="text-xs text-muted-foreground">Progresso Task</span>
                                                                <Badge variant={user.rate >= 80 ? 'default' : user.rate >= 50 ? 'secondary' : 'outline'} className="text-xs h-5">
                                                                    {user.completedCount}/{user.assignedCount}
                                                                </Badge>
                                                            </div>
                                                            <Progress value={user.rate} className="h-1.5 mt-1" />
                                                        </div>
                                                    )}

                                                    {/* Estremi stime (Sforamento / Risparmio) */}
                                                    {(user.overrunDetails || user.underrunDetails) && (
                                                        <div className="pt-3 border-t space-y-2">
                                                            <div className="text-xs font-bold uppercase text-muted-foreground tracking-wider text-center">
                                                                Estremi stime
                                                            </div>
                                                            {user.overrunDetails && (
                                                                <div className="p-2 rounded-lg bg-red-500/5 border border-red-500/10 text-xs">
                                                                    <div className="flex justify-between font-semibold text-xs text-red-500 uppercase">
                                                                        <span> Sforamento Maggiore</span>
                                                                        <span className="font-mono">
                                                                            +{(user.overrunDetails.actualHours - user.overrunDetails.estimatedHours).toFixed(1)}h
                                                                        </span>
                                                                    </div>
                                                                    <div className="font-medium text-foreground truncate mt-1" title={user.overrunDetails.title}>
                                                                        {user.overrunDetails.title}
                                                                    </div>
                                                                    <div className="text-xs text-muted-foreground mt-1">
                                                                        {user.overrunDetails.estimatedHours}h stimate vs {user.overrunDetails.actualHours}h effettive
                                                                    </div>
                                                                </div>
                                                            )}
                                                            {user.underrunDetails && (
                                                                <div className="p-2 rounded-lg bg-emerald-500/5 border border-emerald-500/10 text-xs">
                                                                    <div className="flex justify-between font-semibold text-xs text-emerald-600 uppercase">
                                                                        <span> Risparmio Maggiore</span>
                                                                        <span className="font-mono">
                                                                            {(user.underrunDetails.actualHours - user.underrunDetails.estimatedHours).toFixed(1)}h
                                                                        </span>
                                                                    </div>
                                                                    <div className="font-medium text-foreground truncate mt-1" title={user.underrunDetails.title}>
                                                                        {user.underrunDetails.title}
                                                                    </div>
                                                                    <div className="text-xs text-muted-foreground mt-1">
                                                                        {user.underrunDetails.estimatedHours}h stimate vs {user.underrunDetails.actualHours}h effettive
                                                                    </div>
                                                                </div>
                                                            )}
                                                        </div>
                                                    )}

                                                    {/* Task senza tempo registrato */}
                                                    {(user.totalNoTimeCount ?? 0) > 0 && (
                                                        <div className="pt-2 border-t">
                                                            <div className="text-xs font-bold uppercase text-muted-foreground tracking-wider text-center mb-2">
                                                                ⏱ Tempo non registrato
                                                            </div>
                                                            <div className="bg-amber-500/10 border border-amber-500/20 rounded-lg p-3 text-center">
                                                                <div className="text-2xl font-bold text-amber-500">
                                                                    <AnimatedCounter value={user.totalNoTimeCount} duration={1200} />
                                                                </div>
                                                                <div className="text-xs text-muted-foreground uppercase mt-0.5">task senza ore</div>
                                                                {(user.openTasksNoTime > 0 || user.approvedTasksNoTime > 0) && (
                                                                    <div className="flex justify-center gap-3 mt-2 text-xs text-muted-foreground">
                                                                        {user.openTasksNoTime > 0 && (
                                                                            <span className="text-amber-600 font-medium">{user.openTasksNoTime} aperti</span>
                                                                        )}
                                                                        {user.approvedTasksNoTime > 0 && (
                                                                            <span className="text-red-500 font-medium">{user.approvedTasksNoTime} approvati</span>
                                                                        )}
                                                                    </div>
                                                                )}
                                                            </div>
                                                        </div>
                                                    )}

                                                    {/* Tasso di rilavorazione */}
                                                    {(user.reworkedTasksCount ?? 0) > 0 && (
                                                        <div className="pt-2 border-t">
                                                            <div className="text-xs font-bold uppercase text-muted-foreground tracking-wider text-center mb-2">
                                                                 Rilavorazione
                                                            </div>
                                                            <div className="grid grid-cols-3 gap-1.5 text-center">
                                                                <div className="bg-orange-500/10 border border-orange-500/20 rounded-lg p-2">
                                                                    <div className="text-lg font-bold text-orange-500">{user.reworkRate}%</div>
                                                                    <div className="text-xs text-muted-foreground uppercase">Tasso</div>
                                                                </div>
                                                                <div className="bg-orange-500/10 border border-orange-500/20 rounded-lg p-2">
                                                                    <div className="text-lg font-bold text-orange-500">{user.reworkedTasksCount}</div>
                                                                    <div className="text-xs text-muted-foreground uppercase">Task</div>
                                                                </div>
                                                                <div className="bg-orange-500/10 border border-orange-500/20 rounded-lg p-2">
                                                                    <div className="text-lg font-bold text-orange-500">{user.totalReworks}</div>
                                                                    <div className="text-xs text-muted-foreground uppercase">Rifiuti</div>
                                                                </div>
                                                            </div>
                                                            <div className="mt-2 h-1.5 bg-muted rounded-full overflow-hidden">
                                                                <div
                                                                    className="h-full rounded-full bg-orange-500 transition-all"
                                                                    style={{ width: `${Math.min(user.reworkRate, 100)}%` }}
                                                                />
                                                            </div>
                                                        </div>
                                                    )}
                                                </CardContent>
                                            </Card>
                                        );
                                    })}
                                </div>
                            ) : (
                                <div className="flex flex-col items-center justify-center py-12 text-center text-muted-foreground gap-2">
                                    <div className="p-3 bg-muted rounded-full">
                                        <Users className="h-6 w-6 opacity-50" />
                                    </div>
                                    <p className="text-sm">Nessun dato utente da mostrare per i filtri selezionati.</p>
                                </div>
                            )}
                        </CardContent>
                    </Card>
                )}

                {/* Nuova Tabella/Card Riepilogativa dei Tempi per Utente */}
                {isWidgetVisible('table_time_summary') && (
                    <Card className="glass-card bg-transparent">
                        <CardHeader>
                            <Clock className="h-5 w-5 text-primary" />
                            <CardTitle className="flex items-center gap-2">
                                Riepilogo Tempi e Task Creati
                            </CardTitle>
                            <CardDescription>
                                Task creati dall'utente. Stimate ed effettive si confrontano solo sui task che hanno sia la stima sia le ore registrate.
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            {userCreatedTasksData.length > 0 ? (
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                                    {userCreatedTasksData.map((user) => {
                                        const activityList = Object.entries(user.activityCounts || {})
                                            .map(([name, count]) => `${name} ${count}`)
                                            .join(', ');

                                        const isRed = user.estimatedHours > user.hours;
                                        const statusColor = isRed ? 'text-red-500 dark:text-red-400' : 'text-emerald-500 dark:text-emerald-400';
                                        const progressIndicatorColor = isRed ? 'bg-red-500' : 'bg-emerald-500';
                                        const efficiency = user.estimatedHours > 0
                                            ? ((user.hours / user.estimatedHours) * 100)
                                            : 0;

                                        return (
                                            <Card key={user.id} className="relative overflow-hidden transition-all hover:shadow-lg">
                                                <CardHeader className="pb-2 text-center">
                                                    <Avatar className="h-16 w-16 mx-auto border-4" style={{ borderColor: user.color || '#6366f1' }}>
                                                        <AvatarImage src={getUserAvatar(user)} alt={user.name} />
                                                        <AvatarFallback className="text-xl" style={{ backgroundColor: user.color || '#6366f1', color: 'white' }}>
                                                            {user.name ? getInitials(user.name) : '?'}
                                                        </AvatarFallback>
                                                    </Avatar>
                                                    <CardTitle className="text-lg mt-2">{user.name}</CardTitle>
                                                    <CardDescription className="text-xs font-semibold truncate text-muted-foreground mt-1" title={activityList}>
                                                        {activityList || 'Nessuna attività creata'}
                                                    </CardDescription>
                                                </CardHeader>
                                                <CardContent className="space-y-4">
                                                    {/* Stats Grid */}
                                                    <div className="grid grid-cols-3 gap-2 text-center">
                                                        <div className="bg-muted/50 rounded-lg p-2">
                                                            <div className="text-lg font-bold text-amber-500">{user.createdCount}</div>
                                                            <div className="text-xs text-muted-foreground uppercase">Creati</div>
                                                        </div>
                                                        <div className="bg-muted/50 rounded-lg p-2">
                                                            <div className="text-lg font-bold text-primary">{user.estimatedHours}h</div>
                                                            <div className="text-xs text-muted-foreground uppercase">Stimate</div>
                                                        </div>
                                                        <div className="bg-muted/50 rounded-lg p-2">
                                                            <div className="text-lg font-bold">{user.hours}h</div>
                                                            <div className="text-xs text-muted-foreground uppercase">Effettive</div>
                                                        </div>
                                                    </div>

                                                    {/* Efficiency Indicator */}
                                                    {user.estimatedHours > 0 && (
                                                        <div className="space-y-1">
                                                            <div className="flex justify-between text-xs">
                                                                <span className="text-muted-foreground">Rendimento Stime</span>
                                                                <span className={`font-semibold ${statusColor}`}>
                                                                    {efficiency.toFixed(0)}%
                                                                </span>
                                                            </div>
                                                            <div className="h-2 bg-muted rounded-full overflow-hidden">
                                                                <div
                                                                    className={`h-full rounded-full transition-all ${progressIndicatorColor}`}
                                                                    style={{
                                                                        width: `${Math.min(efficiency, 100)}%`
                                                                    }}
                                                                />
                                                            </div>
                                                            <div className="flex justify-between text-xs text-muted-foreground">
                                                                <span>{user.hours}h effettive</span>
                                                                <span>{user.estimatedHours}h stimate</span>
                                                            </div>
                                                            <div className="text-xs text-muted-foreground">su {user.comparedCount} task con stima e ore registrate</div>
                                                        </div>
                                                    )}

                                                    {/* Warning Indicator */}
                                                    {isRed && (
                                                        <div className="text-xs text-red-500 font-medium text-center bg-red-500/10 rounded-md py-1 px-2 border border-red-500/20">
                                                             Tempo richiesto superiore a effettivo
                                                        </div>
                                                    )}

                                                    {/* Estremi dei Task Creati */}
                                                    {(user.overrunDetails || user.underrunDetails) && (
                                                        <div className="pt-3 border-t space-y-3">
                                                            <div className="text-xs font-bold uppercase text-muted-foreground tracking-wider text-center">
                                                                Estremi stime
                                                            </div>
                                                            {user.overrunDetails && (
                                                                <div className="p-2 rounded-lg bg-red-500/5 border border-red-500/10 text-xs">
                                                                    <div className="flex justify-between font-semibold text-xs text-red-500 uppercase">
                                                                        <span> Sforamento Maggiore</span>
                                                                        <span className="font-mono">
                                                                            +{ (user.overrunDetails.actualHours - user.overrunDetails.estimatedHours).toFixed(1) }h
                                                                        </span>
                                                                    </div>
                                                                    <div className="font-medium text-foreground truncate mt-1" title={user.overrunDetails.title}>
                                                                        {user.overrunDetails.title}
                                                                    </div>
                                                                    <div className="flex justify-between text-xs text-muted-foreground mt-1">
                                                                        <span>Assegnato: <span className="font-semibold">{user.overrunDetails.assigneeName}</span></span>
                                                                        <span>{user.overrunDetails.estimatedHours}h vs {user.overrunDetails.actualHours}h</span>
                                                                    </div>
                                                                </div>
                                                            )}
                                                            {user.underrunDetails && (
                                                                <div className="p-2 rounded-lg bg-emerald-500/5 border border-emerald-500/10 text-xs">
                                                                    <div className="flex justify-between font-semibold text-xs text-emerald-600 uppercase">
                                                                        <span> Risparmio Maggiore</span>
                                                                        <span className="font-mono">
                                                                            { (user.underrunDetails.actualHours - user.underrunDetails.estimatedHours).toFixed(1) }h
                                                                        </span>
                                                                    </div>
                                                                    <div className="font-medium text-foreground truncate mt-1" title={user.underrunDetails.title}>
                                                                        {user.underrunDetails.title}
                                                                    </div>
                                                                    <div className="flex justify-between text-xs text-muted-foreground mt-1">
                                                                        <span>Assegnato: <span className="font-semibold">{user.underrunDetails.assigneeName}</span></span>
                                                                        <span>{user.underrunDetails.estimatedHours}h vs {user.underrunDetails.actualHours}h</span>
                                                                    </div>
                                                                </div>
                                                            )}
                                                        </div>
                                                    )}
                                                </CardContent>
                                            </Card>
                                        );
                                    })}
                                </div>
                            ) : (
                                <div className="flex flex-col items-center justify-center py-12 text-center text-muted-foreground gap-2">
                                    <div className="p-3 bg-muted rounded-full">
                                        <Users className="h-6 w-6 opacity-50" />
                                    </div>
                                    <p className="text-sm">Nessun dato da visualizzare.</p>
                                </div>
                            )}
                        </CardContent>
                    </Card>
                )}

                {/* Progetti Principali - Layout a Card */}
                {isWidgetVisible('list_main_projects') && (
                    <Card className="glass-card">
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2"><Briefcase className="h-5 w-5" /> Progetti Principali</CardTitle>
                            <CardDescription>Una visione d'insieme dei progetti attivi e più importanti, in base ai filtri applicati.</CardDescription>
                        </CardHeader>
                        <CardContent>
                            {filteredData.projects.filter(p => p.status === 'In Corso' || p.priority === 'Critica').length > 0 ? (
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                                    {filteredData.projects.filter(p => p.status === 'In Corso' || p.priority === 'Critica').slice(0, 6).map(project => {
                                        const teamLeader = project.teamLeaderId ? usersById[project.teamLeaderId] : null;
                                        const client = project.clientId ? clientsById[project.clientId] : null;
                                        const endDate = project.endDate ? parseISO(project.endDate) : null;
                                        const daysRemaining = endDate ? differenceInDays(endDate, new Date()) : null;
                                        // Task del progetto: tutti, non solo quelli nel periodo, per capire se è davvero concluso
                                        const allProjectTasks = tasksByProject[project.id] || [];
                                        const isDone = isProjectDone(project, allProjectTasks);
                                        const isOverdue = !isDone && daysRemaining !== null && daysRemaining < 0;
                                        const isUrgent = !isDone && daysRemaining !== null && daysRemaining >= 0 && daysRemaining <= 7;

                                        // Calculate project health
                                        const projectTasks = filteredData.tasks.filter(t => t.projectId === project.id);
                                        const completedTasks = projectTasks.filter(t => t.status === 'Approvato').length;
                                        const progress = projectTasks.length > 0 ? (completedTasks / projectTasks.length) * 100 : 0;

                                        // Health indicator based on deadline and progress
                                        let healthStatus: 'good' | 'warning' | 'critical' = 'good';
                                        let healthColor = '#10b981';
                                        if (isOverdue) {
                                            healthStatus = 'critical';
                                            healthColor = '#ef4444';
                                        } else if (isUrgent && progress < 70) {
                                            healthStatus = 'warning';
                                            healthColor = '#f59e0b';
                                        } else if (project.priority === 'Critica' && !isDone) {
                                            healthStatus = progress < 50 ? 'critical' : 'warning';
                                            healthColor = progress < 50 ? '#ef4444' : '#f59e0b';
                                        }

                                        return (
                                            <Card
                                                key={project.id}
                                                className="relative overflow-hidden hover:shadow-lg transition-all border-l-4"
                                                style={{ borderLeftColor: healthColor }}
                                            >
                                                {/* Priority Badge */}
                                                {project.priority === 'Critica' && (
                                                    <div className="absolute top-2 right-2">
                                                        <Badge variant="destructive" className="text-xs uppercase font-bold animate-pulse">
                                                             Critico
                                                        </Badge>
                                                    </div>
                                                )}

                                                <CardHeader className="pb-2">
                                                    <div className="flex items-start gap-2">
                                                        <div className={`w-3 h-3 rounded-full mt-1 shrink-0 ${project.status === 'In Corso' ? 'bg-green-500 animate-pulse' :
                                                            project.status === 'Completato' ? 'bg-primary' : 'bg-gray-300'
                                                            }`} />
                                                        <div className="flex-1 min-w-0">
                                                            <CardTitle className="text-base font-semibold truncate" title={project.name}>
                                                                {project.name}
                                                            </CardTitle>
                                                            <CardDescription className="text-xs truncate">
                                                                {client?.name || 'Nessun cliente'}
                                                            </CardDescription>
                                                        </div>
                                                    </div>
                                                </CardHeader>

                                                <CardContent className="space-y-3">
                                                    {/* Team Leader */}
                                                    {teamLeader && (
                                                        <div className="flex items-center gap-2">
                                                            <Avatar className="h-6 w-6 border" style={{ borderColor: teamLeader.color || '#6366f1' }}>
                                                                <AvatarFallback className="text-xs" style={{ backgroundColor: teamLeader.color || '#6366f1', color: 'white' }}>
                                                                    {teamLeader.name ? getInitials(teamLeader.name) : '?'}
                                                                </AvatarFallback>
                                                            </Avatar>
                                                            <span className="text-xs text-muted-foreground truncate">{teamLeader.name}</span>
                                                        </div>
                                                    )}

                                                    {/* Progress */}
                                                    <div className="space-y-1">
                                                        <div className="flex justify-between text-xs">
                                                            <span className="text-muted-foreground">Avanzamento</span>
                                                            <span className="font-semibold">{progress.toFixed(0)}%</span>
                                                        </div>
                                                        <Progress value={progress} className="h-2" />
                                                        <div className="text-xs text-muted-foreground">
                                                            {completedTasks}/{projectTasks.length} task completati
                                                        </div>
                                                    </div>

                                                    {/* Deadline Countdown */}
                                                    <div className={`flex items-center justify-between p-2 rounded-lg ${isOverdue ? 'bg-destructive/10' :
                                                        isUrgent ? 'bg-amber-500/10' : 'bg-muted/50'
                                                        }`}>
                                                        <div className="flex items-center gap-2">
                                                            <CalendarClock className={`h-4 w-4 ${isOverdue ? 'text-destructive' :
                                                                isUrgent ? 'text-amber-500' : 'text-muted-foreground'
                                                                }`} />
                                                            <span className="text-xs">
                                                                {endDate ? format(endDate, 'dd/MM/yy') : 'N/D'}
                                                            </span>
                                                        </div>
                                                        <Badge
                                                            variant={isOverdue ? 'destructive' : isUrgent ? 'secondary' : 'outline'}
                                                            className="text-xs h-5"
                                                        >
                                                            {isDone ? (
                                                                project.status === 'Completato' ? 'Completato' : 'Da chiudere'
                                                            ) : daysRemaining !== null ? (
                                                                isOverdue
                                                                    ? `${Math.abs(daysRemaining)}gg scaduto`
                                                                    : daysRemaining === 0
                                                                        ? 'Oggi!'
                                                                        : `${daysRemaining}gg`
                                                            ) : 'N/D'}
                                                        </Badge>
                                                    </div>
                                                </CardContent>
                                            </Card>
                                        );
                                    })}
                                </div>
                            ) : (
                                <div className="flex flex-col items-center justify-center py-12 text-center text-muted-foreground gap-2">
                                    <div className="p-3 bg-muted rounded-full">
                                        <Briefcase className="h-6 w-6 opacity-50" />
                                    </div>
                                    <p className="text-sm">{isLoadingWorkData ? 'Caricamento progetti…' : 'Nessun progetto attivo trovato per i filtri selezionati.'}</p>
                                </div>
                            )}
                        </CardContent>
                    </Card>
                )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                {isWidgetVisible('chart_monthly_costs') && (
                    <Card className="lg:col-span-2 glass-card">
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2"><LineChartIcon /> Trend Costi Mensili</CardTitle>
                            <CardDescription>Andamento dei costi totali nel tempo.</CardDescription>
                        </CardHeader>
                        <CardContent>
                            <ResponsiveContainer width="100%" height={300}>
                                <DynamicLineChart data={monthlyCostTrend} margin={{ top: 5, right: 20, bottom: 5, left: -20 }}>
                                    <CartesianGrid strokeDasharray="3 3" />
                                    <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                                    <YAxis allowDecimals={false} tickFormatter={val => `€${val / 1000}k`} />
                                    <Tooltip content={<CustomTooltip />} />
                                    <Area type="monotone" dataKey="Costo Totale" stroke="hsl(var(--primary))" fill="hsla(var(--primary), 0.2)" />
                                    <Line type="monotone" dataKey="Costo Totale" stroke="hsl(var(--primary))" strokeWidth={2} dot={false} />
                                    <ReferenceLine y={avgMonthlyCost} stroke="hsl(var(--destructive))" strokeDasharray="3 3" label={{ position: 'insideTopRight', value: 'Media', fill: 'hsl(var(--destructive))', fontSize: 12 }} />
                                </DynamicLineChart>
                            </ResponsiveContainer>
                        </CardContent>
                    </Card>
                )}
                {/* Senza il grafico dei costi a sinistra, le due schede restavano nella colonna stretta con due terzi di pagina vuoti:
                    in quel caso occupano tutta la riga, affiancate. */}
                <div className={isWidgetVisible('chart_monthly_costs') ? 'space-y-8' : 'grid grid-cols-1 items-start gap-8 lg:col-span-3 lg:grid-cols-2'}>
                    {isWidgetVisible('table_absences') && (
                        <Card className="glass-card">
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2">
                                    <UserX className="h-5 w-5" />
                                    Assenti Oggi
                                </CardTitle>
                            </CardHeader>
                            <CardContent>
                                {absencesTodayData.length > 0 ? (
                                    <div className="grid gap-4">
                                        {absencesTodayData.map(({ user, absence }: any) => (
                                            <div key={absence.id} className="flex items-center gap-3 p-3 rounded-lg border bg-card/50">
                                                <Avatar className="h-10 w-10 border-2 border-background">
                                                    <AvatarImage src={getUserAvatar(user)} alt={user.name} />
                                                    <AvatarFallback style={{ backgroundColor: user.color, color: 'white' }}>
                                                        {user.name ? getInitials(user.name) : '?'}
                                                    </AvatarFallback>
                                                </Avatar>
                                                <div>
                                                    <p className="font-medium text-sm">{user.name}</p>
                                                    <p className="text-xs text-muted-foreground flex items-center gap-1">
                                                        <Badge variant="outline" className="text-xs h-5 px-1 font-normal bg-muted">
                                                            {absence.type}
                                                        </Badge>
                                                        <span>fino al {format(parseISO(absence.endDate), 'dd/MM')}</span>
                                                    </p>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <div className="flex flex-col items-center justify-center py-6 text-center text-muted-foreground gap-2">
                                        <div className="p-3 bg-muted rounded-full">
                                            <UserX className="h-6 w-6 opacity-50" />
                                        </div>
                                        <p className="text-sm">Nessun membro del team è assente oggi.</p>
                                    </div>
                                )}
                            </CardContent>
                        </Card>
                    )}

                    {isWidgetVisible('list_upcoming_activities') && (
                        <Card className="glass-card bg-transparent">
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2">
                                    <CalendarClock className="h-5 w-5" />
                                    Prossime Attività
                                </CardTitle>
                            </CardHeader>
                            <CardContent>
                                {upcomingCalendarActivities.length > 0 ? (
                                    <div className="space-y-4">
                                        {upcomingCalendarActivities.map((activity: any) => (
                                            <div key={activity.id} className="flex items-center gap-3 border-b last:border-0 pb-3 last:pb-0">
                                                <div className="bg-primary/10 p-2 rounded-lg text-primary text-center min-w-[50px]">
                                                    <div className="text-xs font-bold uppercase">{format(parseISO(activity.startTime), 'MMM', { locale: it })}</div>
                                                    <div className="text-lg font-bold">{format(parseISO(activity.startTime), 'dd')}</div>
                                                </div>
                                                <div>
                                                    <p className="font-medium text-sm line-clamp-1">{activity.title || 'Attività senza titolo'}</p>
                                                    <p className="text-xs text-muted-foreground">
                                                        {format(parseISO(activity.startTime), 'HH:mm')} - {format(parseISO(activity.endTime), 'HH:mm')}
                                                    </p>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <p className="text-sm text-muted-foreground text-center py-4">Nessuna attività programmata.</p>
                                )}
                            </CardContent>
                        </Card>
                    )}
                </div>
            </div>

            {isWidgetVisible('table_data_quality') && <DataQualityPanel report={dataQuality} usersToFix={usersToFix.length} onSetRates={setAllUserRates} />}

            {/* Report Costi per Cliente - Layout a Card */}
            {isWidgetVisible('chart_client_costs') && (
                <Card className="glass-card">
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2"><Users className="h-5 w-5" /> Costi per Cliente</CardTitle>
                        <CardDescription>Costi totali stimati per cliente in base al tempo registrato. Totale: {formatCurrency(clientData.totalCost)}</CardDescription>
                    </CardHeader>
                    <CardContent>
                        {clientData.clientCosts.length > 0 ? (
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                                {clientData.clientCosts.map(client => {
                                    const percentage = clientData.totalCost > 0 ? (client.cost / clientData.totalCost) * 100 : 0;
                                    const relativePercentage = clientData.maxCost > 0 ? (client.cost / clientData.maxCost) * 100 : 0;
                                    const progressBarColor = relativePercentage > 75 ? 'bg-red-500' : relativePercentage > 40 ? 'bg-amber-500' : 'bg-emerald-500';
                                    return (
                                        <Card key={client.id} className="border-l-4 hover:shadow-md transition-shadow" style={{ borderLeftColor: relativePercentage > 75 ? '#ef4444' : relativePercentage > 40 ? '#f59e0b' : '#10b981' }}>
                                            <CardHeader className="pb-2">
                                                <CardTitle className="text-base font-semibold truncate" title={client.name}>{client.name}</CardTitle>
                                                <CardDescription className="text-xs">{percentage.toFixed(1)}% del totale</CardDescription>
                                            </CardHeader>
                                            <CardContent className="space-y-3">
                                                <div className="text-2xl font-bold text-primary">
                                                    {formatCurrency(client.cost)}
                                                </div>
                                                <Progress value={relativePercentage} className="h-2" indicatorClassName={progressBarColor} />
                                                <div className="grid grid-cols-2 gap-2 text-xs">
                                                    <div className="bg-muted/50 rounded-md p-2">
                                                        <div className="text-muted-foreground">Ore</div>
                                                        <div className="font-semibold">{formatNumber(client.hours)}h</div>
                                                    </div>
                                                    <div className="bg-muted/50 rounded-md p-2">
                                                        <div className="text-muted-foreground">€/ora</div>
                                                        <div className="font-semibold">{formatCurrency(client.averageRate)}</div>
                                                    </div>
                                                </div>
                                            </CardContent>
                                        </Card>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="flex flex-col items-center justify-center py-12 text-center text-muted-foreground gap-2">
                                <div className="p-3 bg-muted rounded-full">
                                    <Users className="h-6 w-6 opacity-50" />
                                </div>
                                <p className="text-sm">Nessun dato sui costi dei clienti.</p>
                            </div>
                        )}
                    </CardContent>
                </Card>
            )}

            {/* Report Costi per Attività - Layout a Card */}
            {isWidgetVisible('chart_activity_costs') && (
                <Card className="glass-card">
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2"><Euro className="h-5 w-5" /> Costi per Attività</CardTitle>
                        <CardDescription>Costi totali stimati per tipo di attività in base al tempo registrato. Totale: {formatCurrency(activityData.reduce((sum, a) => sum + a.cost, 0))}</CardDescription>
                    </CardHeader>
                    <CardContent>
                        {activityData.length > 0 ? (
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                                {activityData.map((activity, index) => {
                                    const totalCost = activityData.reduce((sum, a) => sum + a.cost, 0);
                                    const percentage = totalCost > 0 ? (activity.cost / totalCost) * 100 : 0;
                                    const colors = ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4', '#84cc16', '#f97316'];
                                    const color = colors[index % colors.length];
                                    return (
                                        <Card key={activity.name} className="border-l-4 hover:shadow-md transition-shadow" style={{ borderLeftColor: color }}>
                                            <CardHeader className="pb-2">
                                                <CardTitle className="text-base font-semibold truncate" title={activity.name}>{activity.name}</CardTitle>
                                                <CardDescription className="text-xs">{percentage.toFixed(1)}% del totale</CardDescription>
                                            </CardHeader>
                                            <CardContent className="space-y-3">
                                                <div className="text-2xl font-bold" style={{ color }}>
                                                    {formatCurrency(activity.cost)}
                                                </div>
                                                <div className="h-2 bg-muted rounded-full overflow-hidden">
                                                    <div className="h-full rounded-full" style={{ width: `${percentage}%`, backgroundColor: color }} />
                                                </div>
                                                <div className="grid grid-cols-2 gap-2 text-xs">
                                                    <div className="bg-muted/50 rounded-md p-2">
                                                        <div className="text-muted-foreground">Ore</div>
                                                        <div className="font-semibold">{formatNumber(activity.hours)}h</div>
                                                    </div>
                                                    <div className="bg-muted/50 rounded-md p-2">
                                                        <div className="text-muted-foreground">€/ora</div>
                                                        <div className="font-semibold">{formatCurrency(activity.rate)}</div>
                                                    </div>
                                                </div>
                                            </CardContent>
                                        </Card>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="flex flex-col items-center justify-center py-12 text-center text-muted-foreground gap-2">
                                <div className="p-3 bg-muted rounded-full">
                                    <Euro className="h-6 w-6 opacity-50" />
                                </div>
                                <p className="text-sm">Nessun dato sulle attività.</p>
                            </div>
                        )}
                    </CardContent>
                </Card>
            )}

            {/* Report Conteggio Attività */}
            {isWidgetVisible('chart_workload') && (
                <Card className="glass-card">
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2"><ClipboardList className="h-5 w-5" /> Conteggio Attività</CardTitle>
                        <CardDescription>
                            Numero di attività calendario registrate per utente.
                            Totale: {calendarActivityByUser.reduce((sum, item) => sum + item.count, 0)} attività |
                            {formatNumber(calendarActivityByUser.reduce((sum, item) => sum + item.hours, 0))}h totali
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        {calendarActivityByUser.length > 0 ? (
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                                {calendarActivityByUser.map(({ user, hours, count }, index) => {
                                    const totalActivities = calendarActivityByUser.reduce((sum, item) => sum + item.count, 0);
                                    const percentage = totalActivities > 0 ? (count / totalActivities) * 100 : 0;
                                    return (
                                        <Card key={user.id} className="hover:shadow-md transition-shadow border-t-4" style={{ borderTopColor: user.color || '#6366f1' }}>
                                            <CardHeader className="pb-2 flex flex-row items-center space-x-3">
                                                <Avatar className="h-10 w-10 border-2" style={{ borderColor: user.color || '#6366f1' }}>
                                                    <AvatarImage src={getUserAvatar(user)} alt={user.name} />
                                                    <AvatarFallback style={{ backgroundColor: user.color || '#6366f1', color: 'white' }}>
                                                        {user.name ? getInitials(user.name) : '?'}
                                                    </AvatarFallback>
                                                </Avatar>
                                                <div>
                                                    <CardTitle className="text-base font-semibold">{user.name}</CardTitle>
                                                    <CardDescription className="text-xs">{percentage.toFixed(1)}% delle attività</CardDescription>
                                                </div>
                                            </CardHeader>
                                            <CardContent className="space-y-3">
                                                <div className="grid grid-cols-2 gap-3">
                                                    <div className="text-center p-3 bg-primary/10 rounded-lg">
                                                        <div className="text-2xl font-bold text-primary">{count}</div>
                                                        <div className="text-xs text-muted-foreground">Attività</div>
                                                    </div>
                                                    <div className="text-center p-3 bg-muted/50 rounded-lg">
                                                        <div className="text-2xl font-bold">{formatNumber(hours)}h</div>
                                                        <div className="text-xs text-muted-foreground">Ore totali</div>
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                                    <span>Media:</span>
                                                    <Badge variant="outline" className="font-mono">
                                                        {count > 0 ? formatNumber(hours / count) : 0}h/attività
                                                    </Badge>
                                                </div>
                                            </CardContent>
                                        </Card>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="flex flex-col items-center justify-center py-12 text-center text-muted-foreground gap-2">
                                <div className="p-3 bg-muted rounded-full">
                                    <ClipboardList className="h-6 w-6 opacity-50" />
                                </div>
                                <p className="text-sm">Nessuna attività calendario registrata.</p>
                            </div>
                        )}
                    </CardContent>
                </Card>
            )}

            {(isWidgetVisible('chart_status_distribution') || isWidgetVisible('chart_priority_distribution')) && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                    {isWidgetVisible('chart_status_distribution') && (
                        <Card className={cn("glass-card", !isWidgetVisible('chart_priority_distribution') && "lg:col-span-2")}>
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2"><FilePieChart /> Task per Stato</CardTitle>
                                <CardDescription>Distribuzione di tutti i task per stato.</CardDescription>
                            </CardHeader>
                            <CardContent>
                                <ResponsiveContainer width="100%" height={350}>
                                    <DynamicBarChart data={taskStatusDistribution} layout="vertical" margin={{ top: 5, right: 20, bottom: 5, left: 10 }}>
                                        <CartesianGrid strokeDasharray="3 3" />
                                        <XAxis type="number" allowDecimals={false} />
                                        <YAxis type="category" dataKey="name" width={100} tick={{ fontSize: 12 }} interval={0} />
                                        <Tooltip content={<CustomTooltip />} cursor={{ fill: 'hsla(var(--accent-foreground), 0.1)' }} />
                                        <Bar dataKey="Task" name="Task" radius={[0, 4, 4, 0]}>
                                            {taskStatusDistribution.map((entry, index) => (
                                                <Cell key={`cell-${index}`} fill={TASK_STATUS_COLORS[entry.name] || '#8884d8'} />
                                            ))}
                                        </Bar>
                                    </DynamicBarChart>
                                </ResponsiveContainer>
                            </CardContent>
                        </Card>
                    )}
                    {isWidgetVisible('chart_priority_distribution') && (
                        <Card className={cn("glass-card", !isWidgetVisible('chart_status_distribution') && "lg:col-span-2")}>
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2"><Target /> Task Attivi per Priorità</CardTitle>
                                <CardDescription>Conteggio dei task non conclusi per priorità.</CardDescription>
                            </CardHeader>
                            <CardContent>
                                <ResponsiveContainer width="100%" height={350}>
                                    <DynamicBarChart data={tasksByPriority} margin={{ top: 5, right: 20, bottom: 5, left: -20 }}>
                                        <CartesianGrid strokeDasharray="3 3" />
                                        <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                                        <YAxis allowDecimals={false} />
                                        <Tooltip content={<CustomTooltip />} />
                                        <Bar dataKey="Task Attivi" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                                    </DynamicBarChart>
                                </ResponsiveContainer>
                            </CardContent>
                        </Card>
                    )}
                </div>
            )}
            {(isWidgetVisible('list_overdue_tasks') || isWidgetVisible('chart_calendar_user') || isWidgetVisible('chart_calendar_client')) && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                    {isWidgetVisible('list_overdue_tasks') && (
                        <Card className={cn("glass-card", (!isWidgetVisible('chart_calendar_user') && !isWidgetVisible('chart_calendar_client')) && "lg:col-span-2")}>
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2"><AlertTriangle className="text-red-500" /> Task Scaduti</CardTitle>
                                <CardDescription>Task non ancora completati con scadenza superata.</CardDescription>
                            </CardHeader>
                            <CardContent>
                                {overdueTasks.length > 0 ? (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        {overdueTasks.slice(0, 6).map(task => {
                                            const daysOverdue = differenceInDays(new Date(), parseISO(task.dueDate!));
                                            const assigned = usersById[task.assignedUserId || ''];
                                            return (
                                                <Card key={task.id} className="border-l-4 border-l-red-500 bg-red-500/5 hover:bg-red-500/10 transition-all p-3 flex flex-col justify-between gap-2">
                                                    <div className="flex items-start justify-between gap-2">
                                                        <h4 className="font-semibold text-sm truncate" title={task.title}>{task.title}</h4>
                                                        <Badge variant="destructive" className="shrink-0 text-xs font-bold">
                                                            +{daysOverdue}gg
                                                        </Badge>
                                                    </div>
                                                    <div className="flex items-center justify-between text-xs text-muted-foreground pt-1 border-t border-red-500/10">
                                                        <div className="flex items-center gap-1.5">
                                                            <Avatar className="h-5 w-5">
                                                                <AvatarFallback style={{ backgroundColor: assigned?.color || '#6b7280', color: 'white' }} className="text-xs">
                                                                    {assigned?.name ? getInitials(assigned.name) : '?'}
                                                                </AvatarFallback>
                                                            </Avatar>
                                                            <span className="truncate max-w-[120px]">{assigned?.name || 'Non assegnato'}</span>
                                                        </div>
                                                    </div>
                                                </Card>
                                            );
                                        })}
                                    </div>
                                ) : (
                                    <div className="flex flex-col items-center justify-center py-8 text-center text-muted-foreground gap-2">
                                        <div className="p-2.5 bg-emerald-500/10 rounded-full text-emerald-500">
                                            <CheckCircle className="h-5 w-5" />
                                        </div>
                                        <p className="text-xs">{isLoadingWorkData ? 'Caricamento task…' : 'Nessun task scaduto.'}</p>
                                    </div>
                                )}
                            </CardContent>
                        </Card>
                    )}
                    {isWidgetVisible('chart_calendar_user') && (
                        <Card className={cn("glass-card", (!isWidgetVisible('list_overdue_tasks') && !isWidgetVisible('chart_calendar_client')) && "lg:col-span-2")}>
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2"><Activity className="text-primary" /> Attività Calendario per Utente</CardTitle>
                                <CardDescription>Tempo registrato nelle attività del calendario diviso per utente.</CardDescription>
                            </CardHeader>
                            <CardContent>
                                {calendarActivityByUser.length > 0 ? (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        {calendarActivityByUser.map(({ user, hours, count }) => (
                                            <Card key={user.id} className="border-l-4 p-3 flex items-center justify-between hover:shadow-md transition-all" style={{ borderLeftColor: user.color || '#6366f1' }}>
                                                <div className="flex items-center gap-3 min-w-0">
                                                    <Avatar className="h-9 w-9 shrink-0" style={{ borderColor: user.color }}>
                                                        <AvatarImage src={getUserAvatar(user)} alt={user.name} />
                                                        <AvatarFallback style={{ backgroundColor: user.color || '#6366f1', color: 'white' }} className="text-xs font-semibold">
                                                            {user.name ? getInitials(user.name) : '?'}
                                                        </AvatarFallback>
                                                    </Avatar>
                                                    <div className="min-w-0">
                                                        <p className="font-semibold text-sm truncate">{user.name}</p>
                                                        <p className="text-xs text-muted-foreground">{count} attività</p>
                                                    </div>
                                                </div>
                                                <div className="text-right shrink-0">
                                                    <span className="text-base font-bold text-primary">{formatNumber(hours)}h</span>
                                                    <p className="text-xs text-muted-foreground font-mono">{count > 0 ? (hours / count).toFixed(1) : 0}h/att</p>
                                                </div>
                                            </Card>
                                        ))}
                                    </div>
                                ) : (
                                    <div className="flex flex-col items-center justify-center py-8 text-center text-muted-foreground gap-2">
                                        <p className="text-xs">Nessuna attività registrata.</p>
                                    </div>
                                )}
                            </CardContent>
                        </Card>
                    )}
                    {isWidgetVisible('chart_calendar_client') && (
                        <Card className={cn("glass-card", ((!isWidgetVisible('list_overdue_tasks') && !isWidgetVisible('chart_calendar_user')) || (isWidgetVisible('list_overdue_tasks') && isWidgetVisible('chart_calendar_user'))) && "lg:col-span-2")}>
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2"><Building2 className="text-primary" /> Attività Calendario per Cliente</CardTitle>
                                <CardDescription>Tempo registrato nelle attività del calendario diviso per cliente.</CardDescription>
                            </CardHeader>
                            <CardContent>
                                {calendarActivityByClient.length > 0 ? (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                                        {calendarActivityByClient.map(({ clientId, client, hours, count, cost }: any) => (
                                            <Card key={clientId} className="border-l-4 p-3 flex flex-col justify-between gap-2 hover:shadow-md transition-all" style={{ borderLeftColor: client?.color || '#3b82f6' }}>
                                                <div className="flex items-center justify-between gap-2">
                                                    <p className="font-semibold text-sm truncate" title={client?.name}>{client?.name || 'Senza Cliente'}</p>
                                                    <Badge variant="outline" className="text-xs font-mono bg-primary/10 text-primary border-primary/20">
                                                        {formatCurrency(cost)}
                                                    </Badge>
                                                </div>
                                                <div className="grid grid-cols-2 gap-2 text-xs">
                                                    <div className="bg-muted/50 rounded-md p-1.5 text-center">
                                                        <span className="text-muted-foreground text-xs uppercase block">Attività</span>
                                                        <span className="font-bold">{count}</span>
                                                    </div>
                                                    <div className="bg-muted/50 rounded-md p-1.5 text-center">
                                                        <span className="text-muted-foreground text-xs uppercase block">Ore</span>
                                                        <span className="font-bold font-mono">{formatNumber(hours)}h</span>
                                                    </div>
                                                </div>
                                            </Card>
                                        ))}
                                    </div>
                                ) : (
                                    <div className="flex flex-col items-center justify-center py-8 text-center text-muted-foreground gap-2">
                                        <p className="text-xs">Nessuna attività registrata.</p>
                                    </div>
                                )}
                            </CardContent>
                        </Card>
                    )}
                </div>
            )}
            {(isWidgetVisible('table_future_workload') || isWidgetVisible('chart_predictive_delivery')) && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                    {isWidgetVisible('table_future_workload') && (
                        <Card className={cn("glass-card", !isWidgetVisible('chart_predictive_delivery') && "lg:col-span-2")}>
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2"><GanttChart /> Ore Stimate vs. Ore Effettive per Utente</CardTitle>
                                <CardDescription>Confronto tra le ore pianificate e quelle effettivamente lavorate per utente.</CardDescription>
                            </CardHeader>
                            <CardContent>
                                <ResponsiveContainer width="100%" height={300}>
                                    <DynamicBarChart data={userPerformanceData} margin={{ top: 5, right: 20, bottom: 5, left: -20 }}>
                                        <CartesianGrid strokeDasharray="3 3" />
                                        <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                                        <YAxis allowDecimals={false} unit="h" />
                                        <Tooltip content={<CustomTooltip unit="h" />} />
                                        <Legend />
                                        <Bar dataKey="estimatedHours" name="Ore Stimate" fill="hsl(var(--primary))" opacity={0.6} radius={[4, 4, 0, 0]} />
                                        <Bar dataKey="comparedHours" name="Ore Effettive (task con stima)" fill="hsl(var(--chart-3))" radius={[4, 4, 0, 0]} />
                                    </DynamicBarChart>
                                </ResponsiveContainer>

                                {/* Integrated Card Grid for coherent user summary */}
                                <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-border/40">
                                    {userPerformanceData.map((u) => {
                                        const ratio = u.estimatedHours > 0 ? (u.comparedHours / u.estimatedHours) * 100 : 0;
                                        const isOver = u.comparedHours > u.estimatedHours && u.estimatedHours > 0;
                                        return (
                                            <Card key={u.name} className="p-3 border-l-4 border-l-primary hover:shadow-md transition-all">
                                                <div className="flex items-center justify-between gap-2">
                                                    <div className="flex items-center gap-2">
                                                        <Avatar className="h-6 w-6">
                                                            <AvatarFallback className="text-xs font-bold">
                                                                {getInitials(u.name)}
                                                            </AvatarFallback>
                                                        </Avatar>
                                                        <span className="font-semibold text-xs truncate">{u.name}</span>
                                                    </div>
                                                    <Badge variant={isOver ? "destructive" : "secondary"} className="text-xs font-mono">
                                                        {ratio > 0 ? `${ratio.toFixed(0)}% stima` : 'No stime'}
                                                    </Badge>
                                                </div>
                                                <div className="mt-2 flex items-center justify-between text-xs font-mono">
                                                    <span className="text-muted-foreground">Stimate: <strong className="text-foreground">{u.estimatedHours.toFixed(1)}h</strong></span>
                                                    <span className="text-muted-foreground">Effettive: <strong className={cn(isOver ? "text-red-500 font-bold" : "text-primary")}>{u.comparedHours.toFixed(1)}h</strong></span>
                                                </div>
                                                <Progress value={Math.min(ratio, 100)} className="h-1.5 mt-2" />
                                            </Card>
                                        );
                                    })}
                                </div>
                            </CardContent>
                        </Card>
                    )}
                    {isWidgetVisible('chart_predictive_delivery') && (
                        <Card className={cn("glass-card", !isWidgetVisible('table_future_workload') && "lg:col-span-2")}>
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2"><CalendarClock className="text-primary" /> Previsione Carico di Lavoro</CardTitle>
                                <CardDescription>Ore stimate per i prossimi 7 giorni per utente.</CardDescription>
                            </CardHeader>
                            <CardContent>
                                {futureWorkloadData.length > 0 ? (
                                    <div className="space-y-3">
                                        {futureWorkloadData.map(({ user, workload }) => {
                                            const total7DayHours = workload.reduce((sum, h) => sum + h, 0);
                                            return (
                                                <Card key={user.id} className="p-3 space-y-2 border-l-4 hover:shadow-md transition-all" style={{ borderLeftColor: user.color || '#6366f1' }}>
                                                    <div className="flex items-center justify-between">
                                                        <div className="flex items-center gap-2">
                                                            <Avatar className="h-7 w-7">
                                                                <AvatarImage src={getUserAvatar(user)} alt={user.name} />
                                                                <AvatarFallback style={{ backgroundColor: user.color, color: 'white' }} className="text-xs font-semibold">
                                                                    {user.name ? getInitials(user.name) : '?'}
                                                                </AvatarFallback>
                                                            </Avatar>
                                                            <span className="font-semibold text-sm">{user.name}</span>
                                                        </div>
                                                        <Badge variant={total7DayHours > 35 ? "destructive" : "secondary"} className="text-xs font-mono">
                                                            {total7DayHours.toFixed(1)}h / 7gg
                                                        </Badge>
                                                    </div>
                                                    <div className="grid grid-cols-7 gap-1 text-center text-xs">
                                                        {sevenDayHeaders.map((day, idx) => {
                                                            const h = workload[idx] || 0;
                                                            return (
                                                                <div key={day} className={cn(
                                                                    "p-1.5 rounded-md flex flex-col items-center justify-center transition-colors",
                                                                    h > 8 ? "bg-red-500/20 text-red-600 dark:text-red-400 font-bold border border-red-500/30" :
                                                                    h > 0 ? "bg-primary/10 text-primary font-medium" :
                                                                    "bg-muted/40 text-muted-foreground/50"
                                                                )}>
                                                                    <span className="text-xs uppercase tracking-tighter opacity-70">{day}</span>
                                                                    <span className="font-mono text-xs mt-0.5">{h > 0 ? h.toFixed(1) + 'h' : '-'}</span>
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                </Card>
                                            );
                                        })}
                                    </div>
                                ) : (
                                    <div className="flex flex-col items-center justify-center py-8 text-center text-muted-foreground gap-2">
                                        <p className="text-xs">Nessun carico registrato nei prossimi 7 giorni.</p>
                                    </div>
                                )}
                            </CardContent>
                        </Card>
                    )}
                </div>
            )}

            {/* NEW: Weekly Activity Heatmap & Radar Chart */}
            {(isWidgetVisible('weekly_activity') || isWidgetVisible('radar_performance')) && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                    {/* Weekly Activity Heatmap */}
                    {isWidgetVisible('weekly_activity') && (
                        <Card className={cn("glass-card", !isWidgetVisible('radar_performance') && "lg:col-span-2")}>
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2">
                                    <Activity className="h-5 w-5" /> Attività Settimanale
                                </CardTitle>
                                <CardDescription>Ore lavorate per giorno della settimana (totali)</CardDescription>
                            </CardHeader>
                            <CardContent>
                                <ResponsiveContainer width="100%" height={250}>
                                    <DynamicBarChart data={weeklyHeatmapData} margin={{ top: 5, right: 20, bottom: 5, left: -20 }}>
                                        <CartesianGrid strokeDasharray="3 3" />
                                        <XAxis dataKey="day" tick={{ fontSize: 12 }} />
                                        <YAxis allowDecimals={false} unit="h" />
                                        <Tooltip
                                            content={<CustomTooltip />}
                                            cursor={{ fill: 'hsla(var(--accent-foreground), 0.1)' }}
                                        />
                                        <Bar dataKey="total" name="Ore Totali" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]}>
                                            {weeklyHeatmapData.map((entry, index) => {
                                                const intensity = entry.total / Math.max(...weeklyHeatmapData.map(d => d.total || 1), 1);
                                                const color = `hsl(${220 - intensity * 120}, 70%, ${65 - intensity * 25}%)`;
                                                return <Cell key={`cell-${index}`} fill={color} />;
                                            })}
                                        </Bar>
                                    </DynamicBarChart>
                                </ResponsiveContainer>
                                <div className="mt-4 flex items-center justify-center gap-4">
                                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                        <div className="w-4 h-4 rounded" style={{ backgroundColor: 'hsl(220, 70%, 65%)' }} />
                                        <span>Basso</span>
                                    </div>
                                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                        <div className="w-4 h-4 rounded" style={{ backgroundColor: 'hsl(160, 70%, 50%)' }} />
                                        <span>Medio</span>
                                    </div>
                                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                        <div className="w-4 h-4 rounded" style={{ backgroundColor: 'hsl(100, 70%, 40%)' }} />
                                        <span>Alto</span>
                                    </div>
                                </div>
                            </CardContent>
                        </Card>
                    )}

                    {/* User Performance Radar Chart */}
                    {isWidgetVisible('radar_performance') && (
                        <Card className={cn("glass-card", !isWidgetVisible('weekly_activity') && "lg:col-span-2")}>
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2">
                                    <Target className="h-5 w-5" /> Confronto Performance
                                </CardTitle>
                                <CardDescription>Confronto multi-dimensionale degli utenti (top 5)</CardDescription>
                            </CardHeader>
                            <CardContent>
                                {userRadarData.length > 0 ? (
                                    <>
                                        <ResponsiveContainer width="100%" height={280}>
                                            <RadarChart cx="50%" cy="50%" outerRadius="70%" data={[
                                                { subject: 'Completamento', ...Object.fromEntries(userRadarData.map(u => [u.name, u['Completamento']])) },
                                                { subject: 'Ore Lavorate', ...Object.fromEntries(userRadarData.map(u => [u.name, u['Ore Lavorate']])) },
                                                { subject: 'Puntualità', ...Object.fromEntries(userRadarData.map(u => [u.name, u['Puntualità']])) },
                                                { subject: 'Task Totali', ...Object.fromEntries(userRadarData.map(u => [u.name, u['Task Totali']])) },
                                                { subject: 'Produttività', ...Object.fromEntries(userRadarData.map(u => [u.name, u['Produttività']])) },
                                            ]}>
                                                <PolarGrid />
                                                <PolarAngleAxis dataKey="subject" tick={{ fontSize: 12 }} />
                                                <PolarRadiusAxis angle={30} domain={[0, 100]} tick={{ fontSize: 12 }} />
                                                {userRadarData.map((user, index) => (
                                                    <Radar
                                                        key={user.name}
                                                        name={user.fullName}
                                                        dataKey={user.name}
                                                        stroke={user.color}
                                                        fill={user.color}
                                                        fillOpacity={0.2}
                                                    />
                                                ))}
                                                <Legend wrapperStyle={{ fontSize: 11 }} />
                                            </RadarChart>
                                        </ResponsiveContainer>
                                    </>
                                ) : (
                                    <div className="flex flex-col items-center justify-center py-12 text-center text-muted-foreground gap-2">
                                        <div className="p-3 bg-muted rounded-full">
                                            <Target className="h-6 w-6 opacity-50" />
                                        </div>
                                        <p className="text-sm">Nessun dato disponibile.</p>
                                    </div>
                                )}
                            </CardContent>
                        </Card>
                    )}
                </div>
            )}

            {/* ===== Client Profitability Dashboard ===== */}
            {isWidgetVisible('chart_client_profitability') && canViewFinancials && (
                <Card className="glass-card">
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2">
                            <Euro className="h-5 w-5 text-emerald-500" />
                            <span>Redditività Clienti</span>
                        </CardTitle>
                        <CardDescription>
                            Budget vs costi effettivi, dal cliente più in perdita. {clientsWithoutBudget} clienti non hanno un budget impostato e non compaiono.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        {clientProfitability.length === 0 ? (
                            <p className="text-sm text-muted-foreground py-8 text-center">
                                Nessun cliente con budget nel periodo selezionato. Imposta il budget nella scheda del cliente per vedere il margine.
                            </p>
                        ) : (<>
                        <ResponsiveContainer width="100%" height={320}>
                            <DynamicBarChart data={clientProfitability.slice(0, 7)} margin={{ top: 10, right: 20, bottom: 25, left: 10 }}>
                                <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                                <XAxis 
                                    dataKey="name" 
                                    tick={{ fontSize: 12 }} 
                                    interval={0}
                                    angle={-15}
                                    textAnchor="end"
                                />
                                <YAxis 
                                    tickFormatter={(v) => {
                                        const val = Number(v) || 0;
                                        return val >= 1000 ? `€${(val / 1000).toFixed(0)}k` : `€${val}`;
                                    }}
                                    tick={{ fontSize: 12 }}
                                />
                                <Tooltip content={<CustomTooltip />} />
                                <Legend wrapperStyle={{ paddingTop: '10px' }} />
                                <Bar dataKey="budget" name="Budget" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                                <Bar dataKey="costs" name="Costi" fill="hsl(var(--chart-3))" radius={[4, 4, 0, 0]} />
                            </DynamicBarChart>
                        </ResponsiveContainer>

                        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-3 border-t border-border/40">
                            {clientProfitability.slice(0, 4).map((client) => {
                                const profit = Number(client.profit) || 0;
                                const margin = Number.isFinite(client.profitMargin) ? client.profitMargin : 0;
                                return (
                                    <div key={client.clientId || client.name} className="p-3.5 rounded-xl border border-border/50 bg-card/60 backdrop-blur-sm space-y-1.5 shadow-sm">
                                        <div className="flex items-center justify-between gap-2">
                                            <p className="font-semibold text-xs text-foreground truncate" title={client.name}>{client.name || 'Cliente'}</p>
                                            <Badge variant={profit >= 0 ? "secondary" : "destructive"} className="text-xs px-1.5 py-0 font-bold">
                                                Margine {margin.toFixed(0)}%
                                            </Badge>
                                        </div>
                                        <div className="flex items-baseline justify-between pt-1">
                                            <span className="text-xs text-muted-foreground">Utile / Perdita</span>
                                            <span className={cn(
                                                "text-sm font-extrabold font-mono",
                                                profit >= 0 ? "text-emerald-500 dark:text-emerald-400" : "text-rose-500 dark:text-rose-400"
                                            )}>
                                                {profit >= 0 ? '+' : ''}€{profit.toLocaleString('it-IT', { maximumFractionDigits: 0 })}
                                            </span>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                        </>)}
                    </CardContent>
                </Card>
            )}

            {/* ===== Predictive Delivery Analytics ===== */}
            {visibleWidgets.includes('chart_predictive_delivery') && (
                <div className="grid gap-6 lg:grid-cols-2">
                    <Card className="glass-card">
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2">
                                <GanttChart className="h-5 w-5 text-purple-500" />
                                <span>Previsioni Consegne</span>
                            </CardTitle>
                            <CardDescription>
                                Precisione stime: <span className="font-bold">{predictiveDelivery.overallAccuracy.toFixed(0)}%</span>
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                {(predictiveDelivery?.predictions || []).slice(0, 6).map((prediction) => (
                                    <Card key={prediction.task.id} className={cn(
                                        "p-3 space-y-2 border-l-4 flex flex-col justify-between hover:shadow-md transition-all",
                                        prediction.risk === 'high' ? "border-l-red-500 bg-red-500/5" :
                                        prediction.risk === 'medium' ? "border-l-amber-500 bg-amber-500/5" :
                                        "border-l-emerald-500 bg-emerald-500/5"
                                    )}>
                                        <div className="flex items-start justify-between gap-2">
                                            <h4 className="font-semibold text-sm truncate" title={prediction.task.title}>{prediction.task.title}</h4>
                                            <Badge variant={prediction.risk === 'high' ? 'destructive' : prediction.risk === 'medium' ? 'default' : 'secondary'} className="text-xs shrink-0 font-bold">
                                                {prediction.risk === 'high' ? ' Alto' : prediction.risk === 'medium' ? ' Medio' : ' Basso'}
                                            </Badge>
                                        </div>
                                        <div className="flex items-center justify-between text-xs text-muted-foreground pt-1 border-t border-border/30">
                                            <span>Scadenza: <strong className="text-foreground">{format(prediction.originalDue, 'dd/MM')}</strong></span>
                                            <span>Previsione: <strong className={cn(prediction.predictedDelay > 0 || prediction.overdueDays > 0 ? "text-red-500 font-bold" : "text-emerald-500")}>
                                                {prediction.overdueDays > 0 ? `In ritardo di ${prediction.overdueDays}gg` : prediction.predictedDelay > 0 ? format(prediction.predictedDue, 'dd/MM') : ' In tempo'}
                                            </strong></span>
                                        </div>
                                    </Card>
                                ))}
                            </div>
                        </CardContent>
                    </Card>

                    <Card className="border-purple-200 dark:border-purple-800">
                        <CardHeader>
                            <CardTitle>Deviazione per Tipo Attività</CardTitle>
                            <CardDescription>Quanto i tempi effettivi deviano dalle stime</CardDescription>
                        </CardHeader>
                        <CardContent>
                            <div className="space-y-3">
                                {(predictiveDelivery?.deviationByType || []).slice(0, 6).map((item) => (
                                    <div key={item.type} className="flex items-center gap-3">
                                        <div className="flex-1">
                                            <div className="flex justify-between text-sm mb-1">
                                                <span className="font-medium">{item.type}</span>
                                                <span className={cn(
                                                    item.avgDeviation > 20 ? "text-red-600" :
                                                        item.avgDeviation > 0 ? "text-amber-600" :
                                                            "text-green-600"
                                                )}>
                                                    {item.avgDeviation > 0 ? '+' : ''}{item.avgDeviation.toFixed(0)}%
                                                </span>
                                            </div>
                                            <Progress
                                                value={item.accuracyRate}
                                                className={cn(
                                                    item.accuracyRate >= 80 ? "[&>div]:bg-green-500" :
                                                        item.accuracyRate >= 60 ? "[&>div]:bg-amber-500" :
                                                            "[&>div]:bg-red-500"
                                                )}
                                            />
                                        </div>
                                        <span className="text-xs text-muted-foreground w-12 text-right">
                                            {item.samples} task
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </CardContent>
                    </Card>
                </div>
            )}

            {/* ===== NEW: Efficiency Trends ===== */}
            {isWidgetVisible('chart_efficiency_trends') && efficiencyTrends.length > 0 && (
                <Card className="border-blue-200 dark:border-blue-800">
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2">
                            <TrendingUp className="h-5 w-5 text-blue-600" />
                             Trend Efficienza Mensile
                        </CardTitle>
                        <CardDescription>Rapporto tempo stimato vs tempo effettivo negli ultimi mesi</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <ResponsiveContainer width="100%" height={300}>
                            <LineChart data={efficiencyTrends} margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
                                <CartesianGrid strokeDasharray="3 3" />
                                <XAxis dataKey="name" />
                                <YAxis domain={[0, 150]} tickFormatter={(v) => `${v}%`} />
                                <Tooltip
                                    formatter={(value: number, name: string) => [
                                        name === 'efficiency' ? `${value}%` : value,
                                        name === 'efficiency' ? 'Efficienza' :
                                            name === 'tasksCompleted' ? 'Task Completati' : name
                                    ]}
                                />
                                <Legend />
                                <ReferenceLine y={100} stroke="#10b981" strokeDasharray="5 5" label="Target" />
                                <Line
                                    type="monotone"
                                    dataKey="efficiency"
                                    name="Efficienza %"
                                    stroke="#3b82f6"
                                    strokeWidth={3}
                                    dot={{ fill: '#3b82f6', r: 5 }}
                                    activeDot={{ r: 8 }}
                                />
                                <Bar dataKey="tasksCompleted" name="Task Completati" fill="#e2e8f0" />
                            </LineChart>
                        </ResponsiveContainer>

                        <div className="mt-4 flex justify-center gap-8">
                            <div className="text-center">
                                <p className="text-2xl font-bold text-blue-600">
                                    {efficiencyTrends.length > 0
                                        ? Math.round(efficiencyTrends.reduce((sum, d) => sum + d.efficiency, 0) / efficiencyTrends.length)
                                        : 0}%
                                </p>
                                <p className="text-xs text-muted-foreground">Media Efficienza</p>
                            </div>
                            <div className="text-center">
                                <p className="text-2xl font-bold text-green-600">
                                    {efficiencyTrends.reduce((sum, d) => sum + d.tasksCompleted, 0)}
                                </p>
                                <p className="text-xs text-muted-foreground">Task Totali</p>
                            </div>
                            <div className="text-center">
                                <p className="text-2xl font-bold text-amber-600">
                                    {efficiencyTrends.length > 0
                                        ? Math.round(efficiencyTrends.reduce((sum, d) => sum + d.estimated, 0) / 60)
                                        : 0}h
                                </p>
                                <p className="text-xs text-muted-foreground">Ore Stimate</p>
                            </div>
                        </div>
                    </CardContent>
                </Card>
            )}

            {isWidgetVisible('widgets_top') && (
                <div className="max-w-md">
                    <WeatherWidget city="Milano" apiKey={process.env.NEXT_PUBLIC_OPENWEATHER_API_KEY} />
                </div>
            )}

            {/* ===== Gamification Leaderboard ===== */}
            {isWidgetVisible('gamification_leaderboard') && gamificationLeaderboard.length > 0 && (
                <Card className="border-amber-200 dark:border-amber-800 bg-gradient-to-br from-amber-50/50 to-orange-50/30 dark:from-amber-950/20 dark:to-orange-950/10">
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2">
                            <Trophy className="h-5 w-5 text-amber-500" />
                             Classifica Team
                        </CardTitle>
                        <CardDescription>
                            Performance del team basata su task completati, ore lavorate e puntualità
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <Leaderboard
                            users={gamificationLeaderboard}
                            currentUserId={currentUser?.id}
                            limit={10}
                        />

                        {/* Stats summary */}
                        <div className="mt-6 pt-4 border-t grid grid-cols-3 gap-4">
                            <div className="text-center">
                                <p className="text-2xl font-bold text-amber-600">
                                    {gamificationLeaderboard.reduce((sum, u) => sum + u.xp, 0).toLocaleString()}
                                </p>
                                <p className="text-xs text-muted-foreground">XP Totale Team</p>
                            </div>
                            <div className="text-center">
                                <p className="text-2xl font-bold text-orange-600">
                                    {Math.round(gamificationLeaderboard.reduce((sum, u) => sum + u.level, 0) / gamificationLeaderboard.length * 10) / 10}
                                </p>
                                <p className="text-xs text-muted-foreground">Livello Medio</p>
                            </div>
                            <div className="text-center">
                                <p className="text-2xl font-bold text-red-500">
                                    {gamificationLeaderboard.reduce((sum, u) => sum + u.streak, 0)}
                                </p>
                                <p className="text-xs text-muted-foreground"> Streak Totali</p>
                            </div>
                        </div>
                    </CardContent>
                </Card>
            )}
            </>)}

        </div>
    );
}

