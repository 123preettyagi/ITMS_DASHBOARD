import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  Inject,
  OnDestroy,
  OnInit,
  PLATFORM_ID,
  inject,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Router } from '@angular/router';
import { merge, Observable, Subject, of } from 'rxjs';
import {
  catchError,
  debounceTime,
  distinctUntilChanged,
  finalize,
  switchMap,
  takeUntil,
  timeout,
} from 'rxjs/operators';

import { AuthService, UserProfile } from '../../../core/services/auth.service';
import { DashboardApiService } from '../../../core/services/dashboard-api.service';
import { DashboardSummary, SummaryKey, TempleCount } from '../../../core/services/enpoint.service';

interface SummaryCard {
  key: SummaryKey;
  label: string;
  /** Small pill shown at the top-right of the stat card. */
  pill: string;
  /** Colour tone of the gradient card. */
  tone: 'blue' | 'green' | 'violet' | 'orange' | 'pink' | 'teal';
  isMoney: boolean;
}

interface Pair {
  label: string;
  value: string;
}

interface LegendItem {
  name: string;
  color: string;
}

const REQUEST_TIMEOUT_MS = 15000;

/** Colours used for donut slices / legend chips / top-5 bars. */
const DONUT_PALETTE = [
  '#6366f1', '#8b5cf6', '#ec4899', '#f97316', '#f59e0b', '#10b981',
  '#14b8a6', '#06b6d4', '#3b82f6', '#ef4444', '#a855f7', '#84cc16',
  '#f43f5e', '#0ea5e9', '#eab308', '#22c55e', '#d946ef', '#fb7185',
  '#64748b', '#0891b2', '#be123c', '#7c3aed', '#ca8a04', '#059669',
  '#db2777', '#2563eb', '#65a30d', '#c026d3', '#0284c7', '#dc2626',
  '#9333ea', '#16a34a', '#e11d48', '#0d9488', '#4f46e5', '#ea580c',
  '#475569', '#0f766e',
];

@Component({
  selector: 'app-challan-dashboard',
  imports: [],
  templateUrl: './challan-dashboard.html',
  styleUrl: './challan-dashboard.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChallanDashboard implements OnInit, OnDestroy {
  private readonly api = inject(DashboardApiService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly cdr = inject(ChangeDetectorRef);

  readonly cards: SummaryCard[] = [
    { key: 'totalTemples',       label: 'Total Temples',       pill: 'Temples',                 tone: 'blue',   isMoney: false },
    { key: 'bookingAmount',      label: 'Booking Amount',      pill: 'Booking Services',        tone: 'green',  isMoney: true  },
    { key: 'generalDonation',    label: 'General Donation',    pill: 'General Donation',        tone: 'violet', isMoney: true  },
    { key: 'annadhanamDonation', label: 'Annadhanam Donation', pill: 'Annadhanam Donation',     tone: 'orange', isMoney: true  },
    { key: 'thiruppaniDonation', label: 'Thiruppani Donation', pill: 'Thiruppani Donation',     tone: 'pink',   isMoney: true  },
    { key: 'auctionCollection',  label: 'Auction Collection',  pill: 'DCB / Auction Collection', tone: 'teal',  isMoney: true  },
  ];

  /** Decorative mini bar-chart heights (in %) shown at the bottom of each stat card. */
  readonly miniBars = [34, 52, 44, 66, 58, 76, 64, 82, 70, 88];
  readonly palette = DONUT_PALETTE;

  user: UserProfile | null = null;
  error = '';

  // Per-section loading flags. Each panel renders the moment its own
  // request returns, instead of waiting for the slowest endpoint.
  loadingHeader = true;
  loadingSummary = true;
  loadingHighlights = true;
  loadingDistricts = true;
  loadingTop = true;
  loadingTaluks = true;

  summary: DashboardSummary = this.emptySummary();
  headerStats: Pair[] = [];
  highlights: Pair[] = [];
  districts: TempleCount[] = [];
  topDistricts: TempleCount[] = [];
  chennaiTaluks: TempleCount[] = [];

  // Donut / legend state.
  donutGradient = 'conic-gradient(#e2e8f0 0% 100%)';
  districtLegend: LegendItem[] = [];
  districtTotal = 0;

  // Chennai taluk helpers.
  topTaluk: TempleCount | null = null;
  chennaiTotal = 0;

  // Per-list maxima, precomputed once when data arrives.
  maxDistrictCount = 1;
  maxTopCount = 1;
  maxTalukCount = 1;

  searchText = '';
  private readonly searchInput$ = new Subject<string>();      // debounced (typing)
  private readonly districtsRefresh$ = new Subject<string>(); // immediate (reload)
  private readonly destroy$ = new Subject<void>();

  constructor(@Inject(PLATFORM_ID) private readonly platformId: object) {}

  /** True while any section is still waiting on data (used to disable Refresh). */
  get loading(): boolean {
    return (
      this.loadingHeader ||
      this.loadingSummary ||
      this.loadingHighlights ||
      this.loadingDistricts ||
      this.loadingTop ||
      this.loadingTaluks
    );
  }

  get userInitial(): string {
    const name = this.user?.name?.trim();
    return (name ? name.charAt(0) : 'U').toUpperCase();
  }

  ngOnInit(): void {
    if (!isPlatformBrowser(this.platformId)) return;

    this.user = this.auth.getUser();
    this.loadAll();

    // Single districts pipeline: debounced for typed input, immediate for
    // initial load / reload. switchMap cancels a stale request so an old
    // response can never overwrite a fresher one.
    merge(
      this.searchInput$.pipe(debounceTime(300), distinctUntilChanged()),
      this.districtsRefresh$,
    )
      .pipe(
        switchMap(term =>
          this.api.districts(term).pipe(
            timeout(REQUEST_TIMEOUT_MS),
            catchError((err: unknown) => {
              this.handleApiError(err);
              return of(null);
            }),
          ),
        ),
        takeUntil(this.destroy$),
      )
      .subscribe(res => {
        this.loadingDistricts = false;
        if (res) {
          this.districts = this.toCounts(res);
          this.maxDistrictCount = this.computeMax(this.districts);
          this.buildDonut(this.districts);
        }
        this.cdr.markForCheck();
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  onSearch(value: string): void {
    this.searchText = value;
    this.loadingDistricts = true;
    this.searchInput$.next(value);
  }

  reload(): void {
    this.loadAll();
  }

  logout(): void {
    this.auth.logout();
    this.router.navigate(['/login']);
  }

  // ---------- loading (progressive, per-section) ----------

  private loadAll(): void {
    this.error = '';
    // Fire all endpoints in parallel; each section updates independently.
    this.loadHeader();
    this.loadSummary();
    this.loadHighlights();
    this.loadTop();
    this.loadTaluks();
    this.loadDistricts();
  }

  private loadHeader(): void {
    this.runSection(
      this.api.headerStats(),
      v => (this.loadingHeader = v),
      d => (this.headerStats = this.toPairs(d)),
    );
  }

  private loadSummary(): void {
    this.runSection(
      this.api.summary(),
      v => (this.loadingSummary = v),
      d => (this.summary = this.toSummary(d)),
    );
  }

  private loadHighlights(): void {
    this.runSection(
      this.api.highlights(),
      v => (this.loadingHighlights = v),
      d => (this.highlights = this.toPairs(d)),
    );
  }

  private loadTop(): void {
    this.runSection(
      this.api.topDistricts(5),
      v => (this.loadingTop = v),
      d => {
        this.topDistricts = this.toCounts(d);
        this.maxTopCount = this.computeMax(this.topDistricts);
      },
    );
  }

  private loadTaluks(): void {
    this.runSection(
      this.api.chennaiTaluks(),
      v => (this.loadingTaluks = v),
      d => {
        this.chennaiTaluks = this.toCounts(d);
        this.maxTalukCount = this.computeMax(this.chennaiTaluks);
        this.chennaiTotal = this.chennaiTaluks.reduce((sum, t) => sum + t.templeCount, 0);
        this.topTaluk = this.chennaiTaluks.reduce<TempleCount | null>(
          (best, t) => (!best || t.templeCount > best.templeCount ? t : best),
          null,
        );
      },
    );
  }

  private loadDistricts(): void {
    this.loadingDistricts = true;
    this.districtsRefresh$.next(this.searchText);
  }

  /** Wraps an API call: per-call timeout, isolated error, section loading flag. */
  private runSection<T>(
    obs: Observable<T>,
    setLoading: (value: boolean) => void,
    onData: (data: T) => void,
  ): void {
    setLoading(true);
    obs
      .pipe(
        timeout(REQUEST_TIMEOUT_MS),
        catchError((err: unknown) => {
          this.handleApiError(err);
          return of(null);
        }),
        finalize(() => {
          setLoading(false);
          this.cdr.markForCheck();
        }),
        takeUntil(this.destroy$),
      )
      .subscribe(res => {
        if (res !== null) onData(res as T);
        this.cdr.markForCheck();
      });
  }

  private handleApiError(err: unknown): void {
    if (err instanceof HttpErrorResponse) {
      if (err.status === 401) {
        this.auth.logout();
        this.router.navigate(['/login']);
        return;
      }
      if (err.status === 403) {
        this.error = 'Access denied. This dashboard needs the ADMIN role.';
        return;
      }
      if (!this.error) {
        this.error = 'Could not load dashboard data. Check that the backend is running.';
      }
      return;
    }
    // Timeout or non-HTTP failure.
    if (!this.error) {
      this.error = 'Some dashboard data took too long to load.';
    }
  }

  // ---------- response mapping (defensive) ----------

  private unwrap(res: any): any {
    return res?.data ?? res;
  }

  private toSummary(res: unknown): DashboardSummary {
    const s = this.unwrap(res) ?? {};
    const base = this.emptySummary();
    (Object.keys(base) as (keyof DashboardSummary)[]).forEach(k => {
      if (k !== 'trends') (base as any)[k] = Number(s[k] ?? 0);
    });
    base.trends = s.trends ?? {};
    return base;
  }

  private toCounts(res: unknown): TempleCount[] {
    const body = this.unwrap(res);
    if (!body) return [];

    let list: any[] | null = null;
    if (Array.isArray(body)) {
      list = body;
    } else {
      for (const key of ['districts', 'taluks', 'items', 'data', 'rows', 'shares']) {
        if (Array.isArray(body[key])) { list = body[key]; break; }
      }
    }

    if (list) {
      return list.map(i => ({
        name: String(
          i.name ?? i.district ?? i.districtName ?? i.taluk ?? i.talukName ?? i.label ?? '',
        ),
        templeCount: Number(i.templeCount ?? i.count ?? i.value ?? i.total ?? i.temples ?? 0),
      }));
    }

    if (Array.isArray(body.labels) && Array.isArray(body.values)) {
      return body.labels.map((l: any, i: number) => ({
        name: String(l),
        templeCount: Number(body.values[i] ?? 0),
      }));
    }
    return [];
  }

  private toPairs(res: unknown): Pair[] {
    const body = this.unwrap(res);
    if (!body || typeof body !== 'object') return [];
    return Object.entries(body)
      .filter(([, v]) => v !== null && typeof v !== 'object')
      .map(([k, v]) => ({
        label: k.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase()),
        value: typeof v === 'number' ? v.toLocaleString('en-IN') : String(v),
      }));
  }

  // ---------- donut chart ----------

  /** Builds a conic-gradient + legend colours from the district counts. */
  private buildDonut(list: TempleCount[]): void {
    const total = list.reduce((sum, d) => sum + Math.max(0, d.templeCount), 0);
    this.districtTotal = total;

    if (!list.length || total <= 0) {
      this.donutGradient = 'conic-gradient(#e2e8f0 0% 100%)';
      this.districtLegend = [];
      return;
    }

    const stops: string[] = [];
    const legend: LegendItem[] = [];
    let acc = 0;

    list.forEach((d, i) => {
      const color = DONUT_PALETTE[i % DONUT_PALETTE.length];
      const start = (acc / total) * 100;
      acc += Math.max(0, d.templeCount);
      const end = (acc / total) * 100;
      stops.push(`${color} ${start.toFixed(3)}% ${end.toFixed(3)}%`);
      legend.push({ name: d.name, color });
    });

    this.donutGradient = `conic-gradient(${stops.join(', ')})`;
    this.districtLegend = legend;
  }

  // ---------- template helpers ----------

  formatValue(card: SummaryCard): string {
    const v = Number(this.summary[card.key] ?? 0);
    if (!card.isMoney) return v.toLocaleString('en-IN');
    return '₹ ' + this.compactAmount(v);
  }

  private compactAmount(v: number): string {
    if (!Number.isFinite(v) || v <= 0) return '0';
    if (v >= 1e7) return (v / 1e7).toFixed(2) + ' Cr';
    if (v >= 1e5) return (v / 1e5).toFixed(2) + ' L';
    return v.toLocaleString('en-IN');
  }

  /** Cheap: max is precomputed, so this is O(1) per bar. */
  barWidth(item: TempleCount, max: number): number {
    return max > 0 ? (item.templeCount / max) * 100 : 0;
  }

  /** Share of the total temple count (used by "Top 5 Districts by Share"). */
  sharePct(count: number): string {
    const total = this.summary.totalTemples > 0 ? this.summary.totalTemples : this.districtTotal;
    return total > 0 ? ((count / total) * 100).toFixed(1) : '0.0';
  }

  /** Pixel height for a column in the Chennai-taluk chart. */
  columnHeight(count: number, max: number): number {
    return max > 0 ? Math.max(10, Math.round((count / max) * 165)) : 10;
  }

  private computeMax(list: TempleCount[]): number {
    let max = 1;
    for (const item of list) {
      if (item.templeCount > max) max = item.templeCount;
    }
    return max;
  }

  private emptySummary(): DashboardSummary {
    return {
      totalTemples: 0,
      bookingAmount: 0,
      generalDonation: 0,
      annadhanamDonation: 0,
      thiruppaniDonation: 0,
      auctionCollection: 0,
      trends: {},
    };
  }
}