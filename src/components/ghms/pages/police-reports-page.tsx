"use client";
import { useTranslation } from "react-i18next";

import { useState, useEffect, useCallback, useMemo } from "react";
import { apiPoliceReports } from "@/lib/api";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Users, UserCheck, UserMinus, AlertTriangle, Building2, BedDouble,
  CalendarDays, RefreshCw, Download, Clock,
  Globe, CreditCard, BarChart3, ArrowUp, ArrowDown, ArrowDownRight, ArrowUpRight,
  PieChart as PieChartIcon, Table as TableIcon,
} from "lucide-react";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, PieChart, Pie, Cell, Legend,
} from "recharts";

// ── Types ──
interface Summary {
  totalGuests: number; totalReservations: number; totalCheckIns: number;
  totalCheckOuts: number; activeGuests: number; totalMatches: number;
  totalProviders: number; totalRooms: number;
}
interface NameCount { name: string; count: number; }
interface ProviderRow { name: string; address?: string; guests: number; checkIns: number; checkOuts: number; matches: number; rooms: number; upcoming: number; }
interface OccupancyRow { name: string; total: number; occupied: number; available: number; reserved: number; maintenance: number; rate: number; }
interface FreqStay { id: string; guestName: string; guestPhone: string; guestIdNumber: string; providerNames: string; stayCount: number; avgDaysBetween: number; riskLevel: string; isReviewed: boolean; createdAt: string; }

interface ReportData {
  period: string; date: string; label: string; startDate: string; endDate: string;
  summary: Summary;
  checkInTrend: { date: string; count: number }[];
  checkOutTrend: { date: string; count: number }[];
  nationalities: NameCount[];
  idTypes: NameCount[];
  providerBreakdown: ProviderRow[];
  suspectSeverities: NameCount[];
  occupancyByProvider: OccupancyRow[];
  peakHours: { hour: string; count: number }[];
  frequentStayAlerts: FreqStay[];
  reservationStatuses: NameCount[];
  providers: { id: string; name: string }[];
}

const COLORS = ["#1e3a5f", "#2563eb", "#7c3aed", "#dc2626", "#ea580c", "#ca8a04", "#16a34a", "#0d9488", "#6366f1", "#ec4899", "#8b5cf6", "#14b8a6", "#f59e0b", "#64748b", "#84cc16"];

const STATUS_COLORS: Record<string, string> = { ACTIVE: "#16a34a", UPCOMING: "#2563eb", COMPLETED: "#64748b", CANCELLED: "#dc2626", DELETED: "#ea580c" };

// ── KPI Card ──
function KpiCard({ icon: Icon, label, value, sub, color = "text-primary" }: { icon: React.ElementType; label: string; value: number | string; sub?: string; color?: string }) {
  return (
    <Card className="relative overflow-hidden">
      <CardContent className="p-4">
        <div className="flex items-start justify-between">
          <div className="space-y-1">
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">{label}</p>
            <p className={`text-2xl font-bold ${color}`}>{typeof value === "number" ? value.toLocaleString() : value}</p>
            {sub && <p className="text-[11px] text-muted-foreground">{sub}</p>}
          </div>
          <div className="rounded-lg bg-primary/10 p-2.5">
            <Icon className="size-5 text-primary" />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

// ── Inline bar ──
function InlineBar({ value, max, color = "bg-primary" }: { value: number; max: number; color?: string }) {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0;
  return (
    <div className="flex items-center gap-2">
      <div className="h-2 w-24 rounded-full bg-muted overflow-hidden">
        <div className={`h-full rounded-full ${color} transition-all duration-500`} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs font-semibold tabular-nums min-w-[28px] text-right">{value}</span>
    </div>
  );
}

// ── Sortable table header ──
// Renders a TableHead that, when clicked, toggles sort by the given column.
// Shows an up/down arrow indicator when the column is the active sort key.
function SortableTh({
  label,
  col,
  sortKey,
  sortDir,
  onToggle,
  align = "center",
}: {
  label: string;
  col: keyof ProviderRow;
  sortKey: keyof ProviderRow;
  sortDir: "asc" | "desc";
  onToggle: (k: keyof ProviderRow) => void;
  align?: "left" | "center" | "right";
}) {
  const isActive = sortKey === col;
  const alignClass = align === "left" ? "" : align === "right" ? "text-right" : "text-center";
  return (
    <TableHead className={alignClass}>
      <button
        type="button"
        onClick={() => onToggle(col)}
        className={`inline-flex items-center gap-1 ${isActive ? "text-foreground font-semibold" : "text-muted-foreground hover:text-foreground"} transition-colors`}
      >
        {label}
        {isActive && (
          sortDir === "asc"
            ? <ArrowUp className="h-3 w-3" />
            : <ArrowDown className="h-3 w-3" />
        )}
      </button>
    </TableHead>
  );
}

// ── Skeleton ──
function SkeletonGrid() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {Array.from({ length: 8 }).map((_, i) => (
          <Skeleton key={i} className="h-24 rounded-lg" />
        ))}
      </div>
      <Skeleton className="h-64 rounded-lg" />
      <Skeleton className="h-64 rounded-lg" />
    </div>
  );
}

export default function PoliceReportsPage() {
  const { t } = useTranslation("policeReports");
  const [data, setData] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState("monthly");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [providerId, setProviderId] = useState("");
  const [activeTab, setActiveTab] = useState("overview");
  // Selected provider for the Occupancy drill-down dialog — when set,
  // shows a Dialog with the full room status breakdown for that provider.
  const [occDetail, setOccDetail] = useState<OccupancyRow | null>(null);
  // Selected provider for the Activity Summary drill-down dialog.
  const [activityDetail, setActivityDetail] = useState<ProviderRow | null>(null);

  // ── Providers tab: sortable columns ──
  // Sort key can be: name, address, guests, checkIns, checkOuts, matches, rooms
  const [sortKey, setSortKey] = useState<keyof ProviderRow>("guests");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  // Toggle between pie chart and table view for the Nationality
  // Distribution card. Clicking the card title toggle, a slice of the
  // pie, or the "View as Table" / "View as Chart" button flips this.
  const [nationalityView, setNationalityView] = useState<"pie" | "table">("pie");

  const toggleSort = (key: keyof ProviderRow) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("desc");
    }
  };

  // Sorted provider breakdown — used for both the table and the Excel export.
  const sortedProviders = useMemo(() => {
    if (!data?.providerBreakdown) return [];
    const arr = [...data.providerBreakdown];
    arr.sort((a, b) => {
      const av = a[sortKey] ?? "";
      const bv = b[sortKey] ?? "";
      let cmp: number;
      if (typeof av === "number" && typeof bv === "number") {
        cmp = av - bv;
      } else {
        cmp = String(av).localeCompare(String(bv));
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
    return arr;
  }, [data?.providerBreakdown, sortKey, sortDir]);

  // ── Excel export for the providers tab ──
  const exportProvidersExcel = useCallback(async () => {
    if (!data || sortedProviders.length === 0) {
      toast.error("No provider data to export.");
      return;
    }
    try {
      const XLSX = await import("xlsx");
      const rows = sortedProviders.map((p, i) => ({
        "#": i + 1,
        Provider: p.name,
        Address: p.address || "",
        Rooms: p.rooms,
        CheckIns: p.checkIns,
        Upcoming: p.upcoming,
        CheckOuts: p.checkOuts,
        SuspectMatches: p.matches,
      }));
      const ws = XLSX.utils.json_to_sheet(rows);
      // Auto-size columns
      const colWidths = Object.keys(rows[0]).map((k) => ({
        wch: Math.max(k.length, ...rows.map((r) => String(r[k as keyof typeof r] ?? "").length)) + 2,
      }));
      ws["!cols"] = colWidths;
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Providers");
      const stamp = new Date().toISOString().slice(0, 10);
      XLSX.writeFile(wb, `police_providers_${stamp}.xlsx`);
      toast.success(`Exported ${rows.length} provider(s) to Excel.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Export failed");
    }
  }, [data, sortedProviders]);

  const fetchReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiPoliceReports({ period, date, providerId });
      setData(res);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : t('errorLoad'));
    } finally {
      setLoading(false);
    }
  }, [period, date, providerId]);

  useEffect(() => { fetchReport(); }, [fetchReport]);

  const exportCSV = useCallback(() => {
    if (!data) return;
    const csvHeaders = [t('csvProvider'), t('csvCheckIns'), t('csvCheckOuts'), t('csvSuspectMatches'), t('csvRooms')].join(',');
    const nationalityHeader = [t('csvNationality'), t('csvCount')].join(',');
    const severityHeader = [t('csvSeverity'), t('csvCount')].join(',');
    const rows = [csvHeaders];
    for (const p of data.providerBreakdown) {
      rows.push(`"${p.name}",${p.checkIns},${p.checkOuts},${p.matches},${p.rooms}`);
    }
    rows.push("");
    rows.push(nationalityHeader);
    for (const n of data.nationalities) rows.push(`"${n.name}",${n.count}`);
    rows.push("");
    rows.push(severityHeader);
    for (const s of data.suspectSeverities) rows.push(`${s.name},${s.count}`);
    const blob = new Blob([rows.join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `police-report-${data.period}-${data.date}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(t('successCsvExport'));
  }, [data]);

  return (
    <div className="space-y-4 p-3 sm:p-4 md:p-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base sm:text-lg font-semibold">{t('pageTitle')}</h2>
          <p className="text-xs sm:text-sm text-muted-foreground">
            {data ? data.label : t('pageSubtitle')}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Select value={period} onValueChange={(v) => setPeriod(v)}>
            <SelectTrigger className="w-[130px] h-8 text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="daily">{t('periodDaily')}</SelectItem>
              <SelectItem value="monthly">{t('periodMonthly')}</SelectItem>
              <SelectItem value="yearly">{t('periodYearly')}</SelectItem>
            </SelectContent>
          </Select>
          <Input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="w-[140px] h-8 text-xs"
          />
          {data && data.providers.length > 0 && (
            <Select value={providerId} onValueChange={(v) => setProviderId(v === "_all" ? "" : v)}>
              <SelectTrigger className="w-[160px] h-8 text-xs"><SelectValue placeholder={t('allProviders')} /></SelectTrigger>
              <SelectContent>
                <SelectItem value="_all">{t('allProviders')}</SelectItem>
                {data.providers.map((p) => (
                  <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Button variant="outline" size="sm" onClick={fetchReport} disabled={loading} className="h-8 text-xs">
            <RefreshCw className={`mr-1 h-3 w-3 ${loading ? "animate-spin" : ""}`} /> {t('refresh')}
          </Button>
          <Button variant="outline" size="sm" onClick={exportCSV} disabled={!data} className="h-8 text-xs">
            <Download className="mr-1 h-3 w-3" /> {t('csv')}
          </Button>
        </div>
      </div>

      {loading ? <SkeletonGrid /> : data ? (
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="flex flex-wrap h-auto gap-1 bg-muted/50 p-1">
            <TabsTrigger value="overview" className="text-xs gap-1.5 h-8"><BarChart3 className="size-3.5" /> {t('tabOverview')}</TabsTrigger>
            <TabsTrigger value="occupancy" className="text-xs gap-1.5 h-8"><BedDouble className="size-3.5" /> {t('tabOccupancy')}</TabsTrigger>
            <TabsTrigger value="demographics" className="text-xs gap-1.5 h-8"><Globe className="size-3.5" /> {t('tabDemographics')}</TabsTrigger>
            <TabsTrigger value="providers" className="text-xs gap-1.5 h-8"><Building2 className="size-3.5" /> {t('tabProviders')}</TabsTrigger>
          </TabsList>

          {/* ═══════════════ OVERVIEW TAB ═══════════════ */}
          <TabsContent value="overview" className="space-y-4 mt-4">
            {/* KPI row */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <KpiCard icon={Users} label={t('kpiRegisteredGuests')} value={data.summary.totalGuests} sub={providerId ? t('kpiInSelectedProvider') : t('kpiAcrossProviders', { count: data.summary.totalProviders })} />
              <KpiCard icon={UserCheck} label={t('kpiCheckIns')} value={data.summary.totalCheckIns} sub={`${data.summary.activeGuests} ${t('kpiCurrentlyActive')}`} />
              <KpiCard icon={UserMinus} label={t('kpiCheckOuts')} value={data.summary.totalCheckOuts} sub={`${data.summary.totalReservations} ${t('kpiTotalReservations')}`} />
              <KpiCard icon={AlertTriangle} label={t('kpiSuspectMatches')} value={data.summary.totalMatches} color={data.summary.totalMatches > 0 ? "text-red-600" : "text-emerald-600"} sub={data.summary.totalMatches > 0 ? t('kpiRequiresAttention') : t('kpiNoAlerts')} />
            </div>

            {/* Charts row */}
            <div className="grid md:grid-cols-2 gap-4">
              {/* Reservation status pie */}
              <Card>
                <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold flex items-center gap-2"><CalendarDays className="size-4" /> {t('reservationStatus')}</CardTitle></CardHeader>
                <CardContent>
                  {data.reservationStatuses.length > 0 ? (
                    <ResponsiveContainer width="100%" height={260}>
                      <PieChart>
                        <Pie
                          data={data.reservationStatuses}
                          dataKey="count" nameKey="status" cx="50%" cy="50%" innerRadius={50} outerRadius={90} paddingAngle={3}
                        >
                          {data.reservationStatuses.map((entry, i) => (
                            <Cell key={i} fill={STATUS_COLORS[entry.name] || COLORS[i % COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8, border: "1px solid #e2e8f0" }} />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                      </PieChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="flex h-[260px] items-center justify-center text-sm text-muted-foreground">{t('emptyReservations')}</div>
                  )}
                </CardContent>
              </Card>

              {/* Peak hours bar (daily/monthly only) */}
              <Card>
                <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold flex items-center gap-2"><Clock className="size-4" /> {data.peakHours.length > 0 ? t('peakCheckInHours') : t('checkInSummary')}</CardTitle></CardHeader>
                <CardContent>
                  {data.peakHours.length > 0 ? (
                    <ResponsiveContainer width="100%" height={260}>
                      <BarChart data={data.peakHours}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="hour" tick={{ fontSize: 10 }} />
                        <YAxis tick={{ fontSize: 10 }} />
                        <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8 }} />
                        <Bar dataKey="count" name={t('legendCheckIns')} fill="#1e3a5f" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="flex h-[260px] items-center justify-center text-sm text-muted-foreground">{t('emptyHourlyData')}</div>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Frequent stay alerts */}
            {data.frequentStayAlerts.length > 0 && (
              <Card>
                <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold flex items-center gap-2"><AlertTriangle className="size-4" /> {t('frequentStayAlerts')}</CardTitle></CardHeader>
                <CardContent>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t('thguest', 'Guest')}</TableHead>
                        <TableHead>{t('thphoneId', 'Phone / ID')}</TableHead>
                        <TableHead>{t('thstays', 'Stays')}</TableHead>
                        <TableHead>{t('thavgDays', 'Avg Days')}</TableHead>
                        <TableHead>{t('thrisk', 'Risk')}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.frequentStayAlerts.slice(0, 10).map((f) => (
                        <TableRow key={f.id}>
                          <TableCell className="text-xs font-medium">{f.guestName}</TableCell>
                          <TableCell className="text-xs text-muted-foreground font-mono">{f.guestPhone || f.guestIdNumber}</TableCell>
                          <TableCell className="text-xs text-center font-semibold">{f.stayCount}</TableCell>
                          <TableCell className="text-xs text-center">{f.avgDaysBetween.toFixed(1)}</TableCell>
                          <TableCell>
                            <Badge variant="outline" className={`text-[10px] font-semibold ${f.riskLevel === "HIGH" ? "border-red-300 text-red-700 bg-red-50" : f.riskLevel === "MEDIUM" ? "border-amber-300 text-amber-700 bg-amber-50" : "border-slate-300 text-slate-600 bg-slate-50"}`}>
                              {t('risk_' + f.riskLevel)}
                            </Badge>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            )}
          </TabsContent>

          {/* ═══════════════ OCCUPANCY TAB ═══════════════ */}
          <TabsContent value="occupancy" className="space-y-4 mt-4">
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              <KpiCard icon={Building2} label={t('kpiTotalProviders')} value={data.summary.totalProviders} />
              <KpiCard icon={BedDouble} label={t('kpiTotalRooms')} value={data.summary.totalRooms} />
              <KpiCard icon={Users} label={t('kpiActiveGuests')} value={data.summary.activeGuests} sub={t('kpiCurrentlyCheckedIn')} />
            </div>

            {data.occupancyByProvider.length > 0 ? (
              <Card>
                <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">{t('occupancyByProvider')}</CardTitle></CardHeader>
                <CardContent>
                  <ResponsiveContainer width="100%" height={Math.max(250, data.occupancyByProvider.length * 40)}>
                    <BarChart data={data.occupancyByProvider} layout="vertical" margin={{ left: 40 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 10 }} unit="%" />
                      <YAxis type="category" dataKey="name" tick={{ fontSize: 10 }} width={120} />
                      <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8 }} formatter={(v: number) => `${v}%`} />
                      <Bar dataKey="rate" name={t('occupancyPercent')} fill="#2563eb" radius={[0, 4, 4, 0]} className="cursor-pointer" onClick={(payload: { payload?: OccupancyRow }) => payload?.payload && setOccDetail(payload.payload)}>
                        {data.occupancyByProvider.map((entry, i) => (
                          <Cell key={i} fill={entry.rate > 80 ? "#dc2626" : entry.rate > 50 ? "#ca8a04" : "#16a34a"} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                  <p className="mt-2 text-center text-[10px] text-muted-foreground">Click a bar to see room details</p>
                </CardContent>
              </Card>
            ) : providerId ? (
              <Card><CardContent className="py-12 text-center text-sm text-muted-foreground">{t('occupancyProviderHint')}</CardContent></Card>
            ) : null}

            {/* Occupancy table */}
            {data.occupancyByProvider.length > 0 && (
              <Card>
                <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">{t('roomStatusBreakdown')}</CardTitle></CardHeader>
                <CardContent>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t('thprovider', 'Provider')}</TableHead>
                        <TableHead>{t('thtotal', 'Total')}</TableHead>
                        <TableHead>{t('thoccupied', 'Occupied')}</TableHead>
                        <TableHead>{t('thavailable', 'Available')}</TableHead>
                        <TableHead>{t('threserved', 'Reserved')}</TableHead>
                        <TableHead>{t('thmaint', 'Maint.')}</TableHead>
                        <TableHead>{t('thrate', 'Rate')}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.occupancyByProvider.map((p, i) => (
                        <TableRow key={i} className="cursor-pointer hover:bg-muted/50" onClick={() => setOccDetail(p)}>
                          <TableCell className="text-xs font-medium">{p.name}</TableCell>
                          <TableCell className="text-xs text-center">{p.total}</TableCell>
                          <TableCell className="text-xs text-center font-semibold text-red-600">{p.occupied}</TableCell>
                          <TableCell className="text-xs text-center text-emerald-600">{p.available}</TableCell>
                          <TableCell className="text-xs text-center text-blue-600">{p.reserved}</TableCell>
                          <TableCell className="text-xs text-center text-amber-600">{p.maintenance}</TableCell>
                          <TableCell className="text-xs text-center">
                            <Badge variant="outline" className={`text-[10px] font-semibold ${p.rate > 80 ? "border-red-300 text-red-700" : p.rate > 50 ? "border-amber-300 text-amber-700" : "border-emerald-300 text-emerald-700"}`}>
                              {p.rate}%
                            </Badge>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            )}
          </TabsContent>

          {/* ═══════════════ DEMOGRAPHICS TAB ═══════════════ */}
          <TabsContent value="demographics" className="space-y-4 mt-4">
            <div className="grid md:grid-cols-2 gap-4">
              {/* Nationality pie */}
              <Card>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-sm font-semibold flex items-center gap-2">
                      <Globe className="size-4" /> {t('nationalityDistribution')}
                    </CardTitle>
                    {data.nationalities.length > 0 && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setNationalityView(v => v === "pie" ? "table" : "pie")}
                        className="h-7 gap-1.5 px-2 text-[11px]"
                        title={nationalityView === "pie" ? t('viewAsTable') : t('viewAsChart')}
                      >
                        {nationalityView === "pie" ? <TableIcon className="size-3.5" /> : <PieChartIcon className="size-3.5" />}
                        {nationalityView === "pie" ? t('viewAsTable') : t('viewAsChart')}
                      </Button>
                    )}
                  </div>
                </CardHeader>
                <CardContent>
                  {data.nationalities.length > 0 ? (
                    nationalityView === "pie" ? (
                      <ResponsiveContainer width="100%" height={300}>
                        <PieChart>
                          <Pie
                            data={data.nationalities}
                            dataKey="count"
                            nameKey="name"
                            cx="50%"
                            cy="50%"
                            outerRadius={100}
                            label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                            labelLine={true}
                            // Clicking a slice flips to the table view so the
                            // officer can see the per-nationality breakdown as
                            // rows (easier to scan than pie slices for many
                            // nationalities).
                            onClick={() => setNationalityView("table")}
                            cursor="pointer"
                          >
                            {data.nationalities.map((_, i) => (
                              <Cell key={i} fill={COLORS[i % COLORS.length]} />
                            ))}
                          </Pie>
                          <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8 }} />
                        </PieChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="space-y-1.5">
                        <p className="text-[10px] text-muted-foreground italic">
                          {t('nationalityTableHint')}
                        </p>
                        <div className="overflow-x-auto rounded-md border">
                          <Table>
                            <TableHeader>
                              <TableRow>
                                <TableHead className="w-10 text-right">#</TableHead>
                                <TableHead>{t('thNationality', 'Nationality')}</TableHead>
                                <TableHead className="text-right">{t('thGuests', 'Guests')}</TableHead>
                                <TableHead className="text-right">{t('thPercentage', '%')}</TableHead>
                                <TableHead className="w-32">{t('thShare', 'Share')}</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {data.nationalities.map((n, i) => {
                                const total = data.nationalities.reduce((s, x) => s + x.count, 0);
                                const pct = total > 0 ? (n.count / total) * 100 : 0;
                                return (
                                  <TableRow key={`${n.name}-${i}`}>
                                    <TableCell className="text-right text-xs text-muted-foreground">{i + 1}</TableCell>
                                    <TableCell className="text-xs font-medium">
                                      <span className="flex items-center gap-1.5">
                                        <span aria-hidden className={`inline-block h-2 w-2 rounded-full`} style={{ backgroundColor: COLORS[i % COLORS.length] }} />
                                        {n.name || t('unknownNationality', 'Unknown')}
                                      </span>
                                    </TableCell>
                                    <TableCell className="text-right text-xs font-semibold tabular-nums">{n.count}</TableCell>
                                    <TableCell className="text-right text-xs tabular-nums">{pct.toFixed(1)}%</TableCell>
                                    <TableCell>
                                      <InlineBar value={n.count} max={data.nationalities[0].count} color="bg-primary" />
                                    </TableCell>
                                  </TableRow>
                                );
                              })}
                              {/* Total footer row */}
                              <TableRow className="border-t-2 bg-muted/30 font-semibold">
                                <TableCell colSpan={2} className="text-xs uppercase tracking-wider text-muted-foreground">
                                  {t('total')}
                                </TableCell>
                                <TableCell className="text-right text-xs tabular-nums">
                                  {data.nationalities.reduce((s, x) => s + x.count, 0)}
                                </TableCell>
                                <TableCell className="text-right text-xs tabular-nums">100.0%</TableCell>
                                <TableCell />
                              </TableRow>
                            </TableBody>
                          </Table>
                        </div>
                      </div>
                    )
                  ) : (
                    <div className="flex h-[300px] items-center justify-center text-sm text-muted-foreground">{t('emptyNationality')}</div>
                  )}
                </CardContent>
              </Card>

              {/* ID type distribution */}
              <Card>
                <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold flex items-center gap-2"><CreditCard className="size-4" /> {t('idTypeDistribution')}</CardTitle></CardHeader>
                <CardContent>
                  {data.idTypes.length > 0 ? (
                    <ResponsiveContainer width="100%" height={300}>
                      <PieChart>
                        <Pie data={data.idTypes} dataKey="count" nameKey="name" cx="50%" cy="50%" innerRadius={45} outerRadius={100} paddingAngle={3}>
                          {data.idTypes.map((_, i) => (
                            <Cell key={i} fill={COLORS[(i + 5) % COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8 }} />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                      </PieChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="flex h-[300px] items-center justify-center text-sm text-muted-foreground">{t('emptyIdType')}</div>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Nationality table */}
            {data.nationalities.length > 0 && (
              <Card>
                <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">{t('nationalityBreakdown')}</CardTitle></CardHeader>
                <CardContent>
                  <div className="space-y-2">
                    {data.nationalities.map((n, i) => (
                      <div key={i} className="flex items-center gap-3">
                        <span className="text-xs text-muted-foreground w-6 text-right">{i + 1}.</span>
                        <span className="text-xs font-medium w-36 truncate">{n.name}</span>
                        <InlineBar value={n.count} max={data.nationalities[0].count} color="bg-primary" />
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}
          </TabsContent>

          {/* ═══════════════ PROVIDERS TAB ═══════════════ */}
          <TabsContent value="providers" className="space-y-4 mt-4">
            <Card>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-sm font-semibold">{t('providerActivitySummary')}</CardTitle>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={exportProvidersExcel}
                    disabled={!data || sortedProviders.length === 0}
                    className="h-8 text-xs gap-1.5"
                  >
                    <Download className="h-3.5 w-3.5" /> {t('exportExcel', 'Export Excel')}
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                {sortedProviders.length > 0 ? (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t('thkey', '#')}</TableHead>
                        <SortableTh label={t('thprovider', 'Provider')} col="name" sortKey={sortKey} sortDir={sortDir} onToggle={toggleSort} />
                        <SortableTh label={t('thAddress', 'Address')} col="address" sortKey={sortKey} sortDir={sortDir} onToggle={toggleSort} />
                        <SortableTh label={t('throoms', 'Rooms')} col="rooms" sortKey={sortKey} sortDir={sortDir} onToggle={toggleSort} />
                        <SortableTh label={t('thcheckins', 'Check-Ins')} col="checkIns" sortKey={sortKey} sortDir={sortDir} onToggle={toggleSort} />
                        <SortableTh label={t('legendUpcoming', 'Upcoming')} col="upcoming" sortKey={sortKey} sortDir={sortDir} onToggle={toggleSort} />
                        <SortableTh label={t('thcheckouts', 'Check-Outs')} col="checkOuts" sortKey={sortKey} sortDir={sortDir} onToggle={toggleSort} />
                        <SortableTh label={t('thsuspectMatches', 'Suspect Matches')} col="matches" sortKey={sortKey} sortDir={sortDir} onToggle={toggleSort} />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {sortedProviders.map((p, i) => (
                        <TableRow key={i} className="cursor-pointer hover:bg-muted/50" onClick={() => setActivityDetail(p)}>
                          <TableCell className="text-xs text-muted-foreground">{i + 1}</TableCell>
                          <TableCell className="text-xs font-medium">{p.name}</TableCell>
                          <TableCell className="text-xs text-muted-foreground">{p.address || "—"}</TableCell>
                          <TableCell className="text-xs text-center">{p.rooms}</TableCell>
                          <TableCell className="text-xs text-center text-blue-600">{p.checkIns}</TableCell>
                          <TableCell className="text-xs text-center font-medium text-indigo-600">{p.upcoming}</TableCell>
                          <TableCell className="text-xs text-center text-emerald-600">{p.checkOuts}</TableCell>
                          <TableCell className="text-xs text-center">
                            {p.matches > 0 ? (
                              <Badge variant="outline" className="text-[10px] font-semibold border-red-300 text-red-700 bg-red-50">{p.matches}</Badge>
                            ) : (
                              <span className="text-xs text-muted-foreground">0</span>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                ) : (
                  <div className="py-12 text-center text-sm text-muted-foreground">{t('emptyProviderData')}</div>
                )}
              </CardContent>
            </Card>

            {/* Provider activity bar chart — Check-Ins, Upcoming, Check-Outs */}
            {data.providerBreakdown.length > 0 && (
              <Card>
                <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">{t('activityByProvider')}</CardTitle></CardHeader>
                <CardContent>
                  <ResponsiveContainer width="100%" height={Math.max(200, data.providerBreakdown.length * 35)}>
                    <BarChart data={data.providerBreakdown} layout="vertical" margin={{ left: 40 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis type="number" tick={{ fontSize: 10 }} />
                      <YAxis type="category" dataKey="name" tick={{ fontSize: 10 }} width={120} />
                      <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8 }} />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar dataKey="checkIns" name={t('legendCheckIns')} fill="#16a34a" radius={[0, 4, 4, 0]} />
                      <Bar dataKey="upcoming" name={t('legendUpcoming', 'Upcoming')} fill="#2563eb" radius={[0, 4, 4, 0]} />
                      <Bar dataKey="checkOuts" name={t('legendCheckOuts', 'Check-Outs')} fill="#dc2626" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>
            )}
          </TabsContent>
        </Tabs>
      ) : null}

      {/* ── Occupancy drill-down dialog ──
          Opens when the user clicks a bar in the Occupancy by Provider
          chart or a row in the occupancy table. Shows the full room
          status breakdown for that provider. */}
      <Dialog open={!!occDetail} onOpenChange={(open) => { if (!open) setOccDetail(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Building2 className="h-4 w-4 text-slate-400" />
              {occDetail?.name || "Provider"}
            </DialogTitle>
            <DialogDescription className="sr-only">Room status breakdown</DialogDescription>
          </DialogHeader>
          {occDetail && (() => {
            const total = occDetail.total || 0;
            const pct = (n: number) => total > 0 ? Math.round((n / total) * 100) : 0;
            const rows = [
              { label: t('thavailable', 'Available'), value: occDetail.available, color: "text-emerald-700 bg-emerald-50 border-emerald-200", dot: "bg-emerald-500" },
              { label: t('thoccupied', 'Occupied'), value: occDetail.occupied, color: "text-red-700 bg-red-50 border-red-200", dot: "bg-red-500" },
              { label: t('threserved', 'Reserved'), value: occDetail.reserved, color: "text-blue-700 bg-blue-50 border-blue-200", dot: "bg-blue-500" },
              { label: t('thmaint', 'Maintenance'), value: occDetail.maintenance, color: "text-amber-700 bg-amber-50 border-amber-200", dot: "bg-amber-500" },
            ];
            return (
              <div className="space-y-4">
                {/* Summary header */}
                <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{t('thtotal', 'Total Rooms')}</p>
                    <p className="text-2xl font-bold text-slate-900">{total}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{t('thrate', 'Occupancy')}</p>
                    <p className={`text-2xl font-bold ${occDetail.rate > 80 ? "text-red-600" : occDetail.rate > 50 ? "text-amber-600" : "text-emerald-600"}`}>
                      {occDetail.rate}%
                    </p>
                  </div>
                </div>
                {/* Status breakdown */}
                <div className="space-y-2">
                  {rows.map((r) => (
                    <div key={r.label} className={`flex items-center justify-between rounded-lg border px-4 py-2.5 ${r.color}`}>
                      <div className="flex items-center gap-2">
                        <span className={`h-2.5 w-2.5 rounded-full ${r.dot}`} />
                        <span className="text-sm font-medium">{r.label}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-lg font-bold">{r.value}</span>
                        <span className="text-[10px] opacity-70">({pct(r.value)}%)</span>
                      </div>
                    </div>
                  ))}
                </div>
                {/* Visual bar */}
                <div className="h-3 overflow-hidden rounded-full bg-slate-100 flex">
                  {occDetail.occupied > 0 && <div className="bg-red-500" style={{ width: `${pct(occDetail.occupied)}%` }} />}
                  {occDetail.reserved > 0 && <div className="bg-blue-500" style={{ width: `${pct(occDetail.reserved)}%` }} />}
                  {occDetail.maintenance > 0 && <div className="bg-amber-500" style={{ width: `${pct(occDetail.maintenance)}%` }} />}
                  {occDetail.available > 0 && <div className="bg-emerald-500" style={{ width: `${pct(occDetail.available)}%` }} />}
                </div>
                <div className="flex justify-center gap-4 text-[10px] text-muted-foreground">
                  <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-red-500" /> Occupied</span>
                  <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-blue-500" /> Reserved</span>
                  <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-amber-500" /> Maint.</span>
                  <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-emerald-500" /> Avail.</span>
                </div>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* ── Provider Activity drill-down dialog ──
          Opens when the user clicks a row in the Provider Activity
          Summary table. Shows the full activity breakdown for that
          provider: rooms, check-ins, check-outs, suspect matches. */}
      <Dialog open={!!activityDetail} onOpenChange={(open) => { if (!open) setActivityDetail(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Building2 className="h-4 w-4 text-slate-400" />
              {activityDetail?.name || "Provider"}
            </DialogTitle>
            <DialogDescription className="sr-only">Provider activity details</DialogDescription>
          </DialogHeader>
          {activityDetail && (() => {
            const stats = [
              { label: t('throoms', 'Rooms'), value: activityDetail.rooms, icon: <BedDouble className="h-4 w-4 text-violet-500" />, color: "text-violet-700 bg-violet-50 border-violet-200" },
              { label: t('thcheckins', 'Check-Ins'), value: activityDetail.checkIns, icon: <ArrowDownRight className="h-4 w-4 text-blue-500" />, color: "text-blue-700 bg-blue-50 border-blue-200" },
              { label: t('legendUpcoming', 'Upcoming'), value: activityDetail.upcoming, icon: <Clock className="h-4 w-4 text-indigo-500" />, color: "text-indigo-700 bg-indigo-50 border-indigo-200" },
              { label: t('thcheckouts', 'Check-Outs'), value: activityDetail.checkOuts, icon: <ArrowUpRight className="h-4 w-4 text-emerald-500" />, color: "text-emerald-700 bg-emerald-50 border-emerald-200" },
              { label: t('thsuspectMatches', 'Suspect Matches'), value: activityDetail.matches, icon: <AlertTriangle className="h-4 w-4 text-red-500" />, color: "text-red-700 bg-red-50 border-red-200" },
            ];
            return (
              <div className="space-y-4">
                {/* Address */}
                {activityDetail.address && (
                  <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
                    <Building2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    {activityDetail.address}
                  </div>
                )}
                {/* Stats grid */}
                <div className="grid grid-cols-2 gap-3">
                  {stats.map((s) => (
                    <div key={s.label} className={`rounded-lg border px-4 py-3 ${s.color}`}>
                      <div className="flex items-center gap-2">
                        {s.icon}
                        <span className="text-[11px] font-semibold uppercase tracking-wider opacity-80">{s.label}</span>
                      </div>
                      <p className="mt-1.5 text-2xl font-bold">{s.value}</p>
                    </div>
                  ))}
                </div>
                {/* Suspect match alert */}
                {activityDetail.matches > 0 && (
                  <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>{activityDetail.matches} suspect match(es) detected at this guesthouse during the selected period.</span>
                  </div>
                )}
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>
    </div>
  );
}
