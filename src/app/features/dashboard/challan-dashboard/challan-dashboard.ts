import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy, ChangeDetectorRef, Component, HostListener,
  Inject, OnDestroy, OnInit, PLATFORM_ID, inject,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Router } from '@angular/router';
import { fromEvent, interval, Observable, of, Subject, timer } from 'rxjs';
import {
  catchError, debounceTime, exhaustMap, filter, finalize, map,
  switchMap, takeUntil, timeout,
} from 'rxjs/operators';

import { AuthService, UserProfile } from '../../../core/services/auth.service';
import { DashboardApiService } from '../../../core/services/dashboard-api.service';
import { DashboardSummary, SummaryKey, TempleCount } from '../../../core/services/enpoint.service';

interface SummaryCard {
  key: SummaryKey;
  label: string;
  pill: string;
  tone: 'blue' | 'green' | 'violet' | 'orange' | 'pink' | 'teal';
  isMoney: boolean;
}
interface Pair { label: string; value: string; }
interface LegendItem { name: string; color: string; }

const REQUEST_TIMEOUT_MS = 20_000;
const AUTO_REFRESH_MS = 60_000;
const DISTRICTS_TTL_MS = 5 * 60 * 1000;
const REFRESH_COOLDOWN_MS = 5_000;
const VISIBILITY_DEBOUNCE_MS = 300;
const STAGGER_SILENT_MS = 200;
const STAGGER_USER_MS = 50;
const STORAGE_KEY = 'itms_dashboard_cache_v4';
const STORAGE_TTL_MS = 5 * 60 * 1000;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const CARD_KEY_MAP: Record<string, SummaryKey> = {
  BOOKING_SERVICE: 'bookingAmount',
  GENERAL_DONATION: 'generalDonation',
  ANNADHANAM_DONATION: 'annadhanamDonation',
  THIRUPPANI_DONATION: 'thiruppaniDonation',
  DCB_AUCTION: 'auctionCollection',
};

interface CacheSnapshot {
  savedAt: number;
  summary: DashboardSummary;
  headerStats: Pair[];
  highlights: Pair[];
  topDistricts: TempleCount[];
  taluks: TempleCount[];
  selectedTalukDistrict: string;
  allDistricts: TempleCount[];
  districtGrandTotal: number;
  topTaluk: TempleCount | null;
  talukTotal: number;
  maxTopCount: number;
  maxTalukCount: number;
  maxDistrictCount: number;
}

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
    { key: 'totalTemples',       label: 'Total Temples',       pill: 'Temples',                  tone: 'blue',   isMoney: false },
    { key: 'bookingAmount',      label: 'Booking Amount',      pill: 'Booking Services',         tone: 'green',  isMoney: true },
    { key: 'generalDonation',    label: 'General Donation',    pill: 'General Donation',         tone: 'violet', isMoney: true },
    { key: 'annadhanamDonation', label: 'Annadhanam Donation', pill: 'Annadhanam Donation',      tone: 'orange', isMoney: true },
    { key: 'thiruppaniDonation', label: 'Thiruppani Donation', pill: 'Thiruppani Donation',      tone: 'pink',   isMoney: true },
    { key: 'auctionCollection',  label: 'Auction Collection',  pill: 'DCB / Auction Collection', tone: 'teal',   isMoney: true },
  ];

  readonly miniBars = [34, 52, 44, 66, 58, 76, 64, 82, 70, 88];
  readonly palette = DONUT_PALETTE;

  user: UserProfile | null = null;
  role: string | null = null;
  error = '';
  autoRefresh = true;
  refreshing = false;
  lastUpdated: Date | null = null;

  loadingHeader = true;
  loadingSummary = true;
  loadingHighlights = true;
  loadingDistricts = true;
  loadingTop = true;
  loadingTaluks = true;

  summary: DashboardSummary = this.emptySummary();
  headerStats: Pair[] = [];
  highlights: Pair[] = [];
  topDistricts: TempleCount[] = [];
  taluks: TempleCount[] = [];
  selectedTalukDistrict = '';

  donutGradient = 'conic-gradient(#e2e8f0 0% 100%)';
  districtLegend: LegendItem[] = [];
  districtTotal = 0;
  districtGrandTotal = 0;
  topTaluk: TempleCount | null = null;
  talukTotal = 0;
  maxDistrictCount = 1;
  maxTopCount = 1;
  maxTalukCount = 1;
  searchText = '';

  collapsed: Record<string, boolean> = {};
  maximizedPanel: string | null = null;

  readonly roleOptions = ['ADMIN', 'USER'];
  registerOpen = false;
  registerEmail = '';
  registerPassword = '';
  registerRole = 'ADMIN';
  showRegisterPassword = false;
  registerLoading = false;
  registerError = '';
  registerSuccess = '';

  private allDistricts: TempleCount[] = [];
  private districtsFetchedAt = 0;
  private readonly districtsRefresh$ = new Subject<{ silent: boolean; force: boolean }>();
  private readonly talukRefresh$ = new Subject<{ silent: boolean }>();
  private readonly destroy$ = new Subject<void>();
  private lastRefreshAt = 0;
  private activeSilentRequests = 0;

  constructor(@Inject(PLATFORM_ID) private readonly platformId: object) {}

  /* ---------- template getters ---------- */

  get districts(): TempleCount[] {
    const term = this.searchText.trim().toLowerCase();
    if (!term) return this.allDistricts;
    return this.allDistricts.filter(d => d.name.toLowerCase().includes(term));
  }

  get districtOptions(): TempleCount[] { return this.allDistricts; }
  get totalDistrictCount(): number { return this.allDistricts.length; }

  get isAdmin(): boolean {
    return ['ADMIN', 'ROLE_ADMIN'].includes((this.role ?? '').trim().toUpperCase());
  }

  get loading(): boolean {
    return this.loadingHeader || this.loadingSummary || this.loadingHighlights ||
      this.loadingDistricts || this.loadingTop || this.loadingTaluks;
  }

  get userInitial(): string {
    const name = this.user?.name?.trim();
    return (name ? name.charAt(0) : 'U').toUpperCase();
  }

  get lastUpdatedText(): string {
    if (!this.lastUpdated) return '—';
    return this.lastUpdated.toLocaleTimeString('en-IN', { hour12: false });
  }

  /* ---------- lifecycle ---------- */

  ngOnInit(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    this.user = this.auth.getUser();
    this.role = localStorage.getItem('role');

    const hadCache = this.restoreCache();

    // ADMIN-only sections: keep them cleared for USER.
    // Districts + Top Districts are now allowed for USER as well.
    if (!this.isAdmin) {
      this.highlights = [];
      this.taluks = [];
      this.loadingHighlights = false;
      this.loadingTaluks = false;
    }

    this.topDistricts = [];
    this.buildDistrictPipeline();
    this.buildTalukPipeline();
    this.loadAll(hadCache);
    this.startAutoRefresh();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  /* ---------- user actions ---------- */

  onSearch(value: string): void {
    this.searchText = value;
    const filtered = this.districts;
    this.buildDonut(filtered);
    this.maxDistrictCount = this.computeMax(filtered.length ? filtered : this.allDistricts);
    this.cdr.markForCheck();
  }

  onTalukDistrictChange(value: string): void {
    if (!this.isAdmin) return;
    this.selectedTalukDistrict = value;
    this.loadingTaluks = true;
    this.cdr.markForCheck();
    this.talukRefresh$.next({ silent: false });
  }

  reload(): void {
    this.loadAll(false, true);
  }

  toggleAutoRefresh(): void {
    this.autoRefresh = !this.autoRefresh;
    this.cdr.markForCheck();
  }

  isCollapsed(id: string): boolean {
    return !!this.collapsed[id];
  }

  togglePanel(id: string): void {
    this.collapsed[id] = !this.collapsed[id];
    this.cdr.markForCheck();
  }

  toggleMaximize(id: string, ev?: Event): void {
    if (ev) ev.stopPropagation();
    this.maximizedPanel = this.maximizedPanel === id ? null : id;
    this.cdr.markForCheck();
  }

  logout(): void {
    try { sessionStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
    this.auth.logout();
    this.router.navigate(['/login']);
  }

  /* ---------- register popup ---------- */

  openRegister(): void {
    this.registerEmail = '';
    this.registerPassword = '';
    this.registerRole = 'ADMIN';
    this.showRegisterPassword = false;
    this.registerError = '';
    this.registerSuccess = '';
    this.registerLoading = false;
    this.registerOpen = true;
    this.cdr.markForCheck();
  }

  closeRegister(): void {
    if (this.registerLoading) return;
    this.registerOpen = false;
    this.cdr.markForCheck();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.registerOpen) this.closeRegister();
  }

  submitRegister(): void {
    if (this.registerLoading) return;

    this.registerError = '';
    this.registerSuccess = '';

    const email = this.registerEmail.trim();
    const password = this.registerPassword;
    const role = this.registerRole;

    if (!EMAIL_REGEX.test(email)) {
      this.registerError = 'Please enter a valid email address.';
      this.cdr.markForCheck();
      return;
    }
    if (password.length < 8) {
      this.registerError = 'Password must be at least 8 characters.';
      this.cdr.markForCheck();
      return;
    }
    if (!this.auth.getToken()) {
      this.registerError = 'Please log in as an ADMIN first.';
      this.cdr.markForCheck();
      return;
    }

    this.registerLoading = true;
    this.cdr.markForCheck();

    // POST {apiUrl}/auth/admin/register with the admin's JWT
    this.auth
      .adminRegister({ email, password, role })
      .pipe(
        timeout(REQUEST_TIMEOUT_MS),
        takeUntil(this.destroy$),
        finalize(() => {
          this.registerLoading = false;
          this.cdr.markForCheck();
        }),
      )
      .subscribe({
        next: res => {
          this.registerSuccess = res?.message || `User ${email} registered successfully.`;
          this.registerEmail = '';
          this.registerPassword = '';
          this.cdr.markForCheck();
          timer(1500)
            .pipe(takeUntil(this.destroy$))
            .subscribe(() => {
              this.registerOpen = false;
              this.registerSuccess = '';
              this.cdr.markForCheck();
            });
        },
        error: (err: unknown) => {
          this.registerError = this.registerErrorMessage(err);
          this.cdr.markForCheck();
        },
      });
  }

  private registerErrorMessage(err: unknown): string {
    // AuthService.handleError returns an Error with a `status` field.
    const e = err as { name?: string; status?: number; message?: string };
    if (e?.name === 'TimeoutError') return 'Registration took too long. Please try again.';
    if (e?.status === 401) return 'Your session has expired. Please log in again.';
    if (e?.status === 403) return 'Access denied. Only an ADMIN can register users.';
    return e?.message || 'Registration failed. Please try again.';
  }

  /* ---------- auto refresh ---------- */

  private startAutoRefresh(): void {
    interval(AUTO_REFRESH_MS)
      .pipe(filter(() => this.autoRefresh && !document.hidden), takeUntil(this.destroy$))
      .subscribe(() => this.loadAll(true));

    fromEvent(document, 'visibilitychange')
      .pipe(
        filter(() => !document.hidden && this.autoRefresh),
        debounceTime(VISIBILITY_DEBOUNCE_MS),
        takeUntil(this.destroy$),
      )
      .subscribe(() => this.loadAll(true));
  }

  /* ---------- data pipelines ---------- */

  private buildDistrictPipeline(): void {
    this.districtsRefresh$
      .pipe(
        exhaustMap(({ silent, force }) => {
          // ⬇️ Districts endpoint is now open to USER (backend: hasAnyRole('ADMIN','USER'))
          const cacheFresh = this.allDistricts.length > 0 &&
            Date.now() - this.districtsFetchedAt < DISTRICTS_TTL_MS;

          if (!force && cacheFresh) return of({ res: null as unknown, silent });

          return this.api.districts('').pipe(
            timeout(REQUEST_TIMEOUT_MS),
            catchError((err: unknown) => {
              this.handleApiError(err, 'districts');
              return of(null);
            }),
            map(res => ({ res, silent })),
          );
        }),
        takeUntil(this.destroy$),
      )
      .subscribe(({ res }) => {
        if (res) {
          this.allDistricts = this.toCounts(res);
          this.districtsFetchedAt = Date.now();
          this.districtGrandTotal = this.allDistricts.reduce((s, d) => s + d.templeCount, 0);
          const filtered = this.districts;
          this.maxDistrictCount = this.computeMax(filtered.length ? filtered : this.allDistricts);
          this.buildDonut(filtered);
          this.lastUpdated = new Date();
          this.saveCache();
        }
        this.loadingDistricts = false;
        this.cdr.markForCheck();
      });
  }

  private buildTalukPipeline(): void {
    this.talukRefresh$
      .pipe(
        switchMap(({ silent }) => {
          if (!this.isAdmin) return of(null);
          if (silent) this.beginSilentRefresh();
          return this.api.taluks(this.selectedTalukDistrict).pipe(
            timeout(REQUEST_TIMEOUT_MS),
            catchError((err: unknown) => {
              this.handleApiError(err, 'taluks');
              return of(null);
            }),
            finalize(() => {
              if (silent) this.endSilentRefresh();
              this.cdr.markForCheck();
            }),
          );
        }),
        takeUntil(this.destroy$),
      )
      .subscribe(res => {
        if (res) {
          this.taluks = this.toCounts(res);
          this.maxTalukCount = this.computeMax(this.taluks);
          this.talukTotal = this.taluks.reduce((s, t) => s + t.templeCount, 0);
          this.topTaluk = this.taluks.reduce<TempleCount | null>(
            (best, t) => (!best || t.templeCount > best.templeCount ? t : best), null,
          );
          this.lastUpdated = new Date();
          this.saveCache();
        }
        this.loadingTaluks = false;
        this.cdr.markForCheck();
      });
  }

  /* ---------- loading ---------- */

  private loadAll(silent = false, force = false): void {
    const now = Date.now();
    if (silent && !force && now - this.lastRefreshAt < REFRESH_COOLDOWN_MS) return;
    this.lastRefreshAt = now;
    if (!silent) this.error = '';

    const stagger = silent ? STAGGER_SILENT_MS : STAGGER_USER_MS;

    this.loadSummary(silent);
    this.delayed(stagger,     () => this.loadHeader(silent));
    this.delayed(stagger * 2, () => {
      if (this.isAdmin) {
        this.loadHighlights(silent);
      } else {
        this.loadingHighlights = false;
        this.cdr.markForCheck();
      }
    });
    this.delayed(stagger * 3, () => this.loadTop(silent));
    this.delayed(stagger * 4, () => this.loadTaluks(silent));
    this.delayed(stagger * 5, () => this.loadDistricts(silent, force));
  }

  private delayed(ms: number, fn: () => void): void {
    timer(ms).pipe(takeUntil(this.destroy$)).subscribe(() => fn());
  }

  private loadHeader(silent: boolean): void {
    this.runSection(this.api.headerStats(), v => (this.loadingHeader = v),
      d => (this.headerStats = this.toPairs(d)), silent, 'headerStats');
  }

  private loadSummary(silent: boolean): void {
    this.runSection(this.api.summary(), v => (this.loadingSummary = v),
      d => (this.summary = this.toSummary(d)), silent, 'summary');
  }

  private loadHighlights(silent: boolean): void {
    this.runSection(this.api.highlights(), v => (this.loadingHighlights = v),
      d => (this.highlights = this.toPairs(d)), silent, 'highlights');
  }

  private loadTop(silent: boolean): void {
    // NOTE: previous debug code (`console.log("test")` + commented-out isAdmin guard)
    // has been removed. Top districts now loads for all roles.
    // If your backend `topDistricts` endpoint is ADMIN-only, re-add:
    //   if (!this.isAdmin) { this.loadingTop = false; this.cdr.markForCheck(); return; }
    this.runSection(this.api.topDistricts(5), v => (this.loadingTop = v),
      d => {
        this.topDistricts = this.toCounts(d);
        this.maxTopCount = this.computeMax(this.topDistricts);
      }, silent, 'topDistricts');
  }

  private loadTaluks(silent: boolean): void {
    if (!this.isAdmin) {
      this.loadingTaluks = false;
      this.cdr.markForCheck();
      return;
    }
    if (!silent && !this.taluks.length) this.loadingTaluks = true;
    this.talukRefresh$.next({ silent });
  }

  private loadDistricts(silent: boolean, force: boolean): void {
    // ⬇️ Districts endpoint is now open to USER (backend: hasAnyRole('ADMIN','USER'))
    if (!silent && !this.allDistricts.length) this.loadingDistricts = true;
    this.districtsRefresh$.next({ silent, force });
  }

  private runSection<T>(
    obs: Observable<T>,
    setLoading: (value: boolean) => void,
    onData: (data: T) => void,
    silent = false,
    sectionName = 'section',
  ): void {
    if (!silent) setLoading(true);
    if (silent) this.beginSilentRefresh();

    obs
      .pipe(
        timeout(REQUEST_TIMEOUT_MS),
        catchError((err: unknown) => {
          this.handleApiError(err, sectionName);
          return of(null);
        }),
        takeUntil(this.destroy$),
        finalize(() => {
          setLoading(false);
          if (silent) this.endSilentRefresh();
          this.cdr.markForCheck();
        }),
      )
      .subscribe(res => {
        if (res !== null) {
          onData(res as T);
          this.lastUpdated = new Date();
          this.saveCache();
        }
        this.cdr.markForCheck();
      });
  }

  private beginSilentRefresh(): void {
    this.activeSilentRequests++;
    this.refreshing = true;
  }

  private endSilentRefresh(): void {
    this.activeSilentRequests = Math.max(0, this.activeSilentRequests - 1);
    this.refreshing = this.activeSilentRequests > 0;
  }

  private handleApiError(err: unknown, section: string): void {
    if (err instanceof HttpErrorResponse) {
      // Log the real error so you can debug the backend
      console.error(`[Dashboard] ${section} request failed`, err);

      if (err.status === 401) {
        this.auth.logout();
        this.router.navigate(['/login']);
        return;
      }
      if (err.status === 403) {
        this.error = 'Access denied. This dashboard needs the ADMIN role.';
        return;
      }
      if (err.status === 500) {
        this.error = 'Some dashboard data could not be loaded due to a server error. Please try again later or contact support.';
        return;
      }
      if (err.status === 0) {
        this.error = 'Cannot reach the backend server. Please check your network connection.';
        return;
      }
      if (!this.error) {
        this.error = 'Could not load dashboard data. Please try again.';
      }
      return;
    }
    if (!this.error) {
      this.error = 'Some dashboard data took too long to load.';
    }
  }

  /* ---------- sessionStorage cache ---------- */

  private restoreCache(): boolean {
    if (!isPlatformBrowser(this.platformId)) return false;
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (!raw) return false;

      const snap: CacheSnapshot = JSON.parse(raw);
      if (Date.now() - snap.savedAt > STORAGE_TTL_MS) {
        sessionStorage.removeItem(STORAGE_KEY);
        return false;
      }

      this.summary               = snap.summary ?? this.emptySummary();
      this.headerStats           = snap.headerStats ?? [];
      this.highlights            = snap.highlights ?? [];
      this.topDistricts          = snap.topDistricts ?? [];
      this.taluks                = snap.taluks ?? [];
      this.selectedTalukDistrict = snap.selectedTalukDistrict ?? '';
      this.allDistricts          = snap.allDistricts ?? [];
      this.districtGrandTotal    = snap.districtGrandTotal ?? 0;
      this.topTaluk              = snap.topTaluk ?? null;
      this.talukTotal            = snap.talukTotal ?? 0;
      this.maxTopCount           = snap.maxTopCount ?? 1;
      this.maxTalukCount         = snap.maxTalukCount ?? 1;
      this.maxDistrictCount      = snap.maxDistrictCount ?? 1;

      this.loadingHeader     = !this.headerStats.length;
      this.loadingSummary    = !snap.summary;
      this.loadingHighlights = !this.highlights.length;
      this.loadingDistricts  = !this.allDistricts.length;
      this.loadingTop        = !this.topDistricts.length;
      this.loadingTaluks     = !this.taluks.length;

      if (this.allDistricts.length > 0) {
        this.districtsFetchedAt = snap.savedAt;
        this.buildDonut(this.districts);
      }
      return true;
    } catch {
      return false;
    }
  }

  private saveCache(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    try {
      const snap: CacheSnapshot = {
        savedAt: Date.now(),
        summary: this.summary,
        headerStats: this.headerStats,
        highlights: this.highlights,
        topDistricts: this.topDistricts,
        taluks: this.taluks,
        selectedTalukDistrict: this.selectedTalukDistrict,
        allDistricts: this.allDistricts,
        districtGrandTotal: this.districtGrandTotal,
        topTaluk: this.topTaluk,
        talukTotal: this.talukTotal,
        maxTopCount: this.maxTopCount,
        maxTalukCount: this.maxTalukCount,
        maxDistrictCount: this.maxDistrictCount,
      };
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(snap));
    } catch { /* quota exceeded — non-fatal */ }
  }

  /* ---------- response mapping ---------- */

  private unwrap(res: any): any {
    return res?.data ?? res;
  }

  private toSummary(res: unknown): DashboardSummary {
    const s = this.unwrap(res) ?? {};
    const base = this.emptySummary();
    base.totalTemples = Number(s.totalTemples ?? 0);

    if (Array.isArray(s.cards)) {
      for (const c of s.cards) {
        const mapped = CARD_KEY_MAP[String(c?.key ?? '').toUpperCase()];
        if (mapped) base[mapped] = Number(c?.amount ?? 0);
      }
    }

    Object.keys(CARD_KEY_MAP).forEach(enumKey => {
      const k = CARD_KEY_MAP[enumKey];
      if (!base[k] && s[k] != null) base[k] = Number(s[k]);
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
        name: String(i.name ?? i.district ?? i.districtName ?? i.taluk ?? i.talukName ?? i.label ?? ''),
        templeCount: Number(i.templeCount ?? i.temples ?? i.count ?? i.value ?? i.total ?? 0),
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

  /* ---------- donut / template helpers ---------- */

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

  barWidth(item: TempleCount, max: number): number {
    return max > 0 ? (item.templeCount / max) * 100 : 0;
  }

  sharePct(count: number): string {
    const total = this.summary.totalTemples > 0
      ? this.summary.totalTemples
      : this.districtGrandTotal;
    return total > 0 ? ((count / total) * 100).toFixed(1) : '0.0';
  }

  columnHeight(count: number, max: number): number {
    return max > 0 ? Math.max(10, Math.round((count / max) * 165)) : 10;
  }

  private computeMax(list: TempleCount[]): number {
    let max = 1;
    for (const item of list) if (item.templeCount > max) max = item.templeCount;
    return max;
  }

  private emptySummary(): DashboardSummary {
    return {
      totalTemples: 0, bookingAmount: 0, generalDonation: 0, annadhanamDonation: 0,
      thiruppaniDonation: 0, auctionCollection: 0, trends: {},
    };
  }
}