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
  isMoney: boolean;
}

interface Pair {
  label: string;
  value: string;
}

const REQUEST_TIMEOUT_MS = 15000;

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
    { key: 'totalTemples',       label: 'Total Temples',       isMoney: false },
    { key: 'bookingAmount',      label: 'Booking Amount',      isMoney: true },
    { key: 'generalDonation',    label: 'General Donation',    isMoney: true },
    { key: 'annadhanamDonation', label: 'Annadhanam Donation', isMoney: true },
    { key: 'thiruppaniDonation', label: 'Thiruppani Donation', isMoney: true },
    { key: 'auctionCollection',  label: 'Auction Collection',  isMoney: true },
  ];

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

  // Per-list maxima, precomputed once when data arrives.
  // Previously barWidth() recomputed this for every row on every render (O(n²)).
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

  // ---------- template helpers ----------

  formatValue(card: SummaryCard): string {
    const v = Number(this.summary[card.key] ?? 0);
    return card.isMoney ? '₹' + v.toLocaleString('en-IN') : v.toLocaleString('en-IN');
  }

  /** Cheap: max is precomputed, so this is O(1) per bar. */
  barWidth(item: TempleCount, max: number): number {
    return max > 0 ? (item.templeCount / max) * 100 : 0;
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