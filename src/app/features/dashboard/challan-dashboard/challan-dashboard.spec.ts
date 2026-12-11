import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideCharts, withDefaultRegisterables } from 'ng2-charts';

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { of, throwError } from 'rxjs';

import { ChallanDashboard } from './challan-dashboard';
import { AuthService } from '../../../core/services/auth.service';
import { EndpointService } from '../../../core/services/enpoint.service';

const SUMMARY = {
  totalTemples: 46423,
  bookingAmount: 554700000,
  generalDonation: 156000000,
  annadhanamDonation: 395000000,
  thiruppaniDonation: 34400000,
  auctionCollection: 30800000,
  trends: {
    totalTemples: [40, 55, 70]
  }
};

const EMPTY_SUMMARY = {
  totalTemples: 0,
  bookingAmount: 0,
  generalDonation: 0,
  annadhanamDonation: 0,
  thiruppaniDonation: 0,
  auctionCollection: 0,
  trends: {}
};

const DISTRICTS = [
  { name: 'Chennai', templeCount: 300 },
  { name: 'Chengalpattu', templeCount: 200 },
  { name: 'Salem', templeCount: 100 }
];

const TALUKS = [
  { name: 'Perambur', templeCount: 77 },
  { name: 'Purasawalkam', templeCount: 248 },
  { name: 'Alandur', templeCount: 48 }
];

describe('ChallanDashboard', () => {
  let component: ChallanDashboard;
  let fixture: ComponentFixture<ChallanDashboard>;
  let auth: AuthService;

  let api: {
    getSummary: ReturnType<typeof vi.fn>;
    getDistrictCounts: ReturnType<typeof vi.fn>;
    getChennaiTaluks: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    api = {
      getSummary: vi.fn().mockReturnValue(of(SUMMARY)),
      getDistrictCounts: vi.fn().mockReturnValue(of(DISTRICTS)),
      getChennaiTaluks: vi.fn().mockReturnValue(of(TALUKS))
    };

    await TestBed.configureTestingModule({
      imports: [ChallanDashboard],
      providers: [
        provideCharts(withDefaultRegisterables()),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: EndpointService, useValue: api }
      ]
    }).compileComponents();

    auth = TestBed.inject(AuthService);

    vi.spyOn(auth, 'getUser').mockReturnValue({
      name: 'Ravi Kumar',
      email: 'ravi@example.com'
    });

    fixture = TestBed.createComponent(ChallanDashboard);
    component = fixture.componentInstance;

    component.ngOnInit();

    await fixture.whenStable();
  });

  // ---------- Basics ----------
  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should load data from the service', () => {
    expect(api.getSummary).toHaveBeenCalled();
    expect(api.getDistrictCounts).toHaveBeenCalled();
    expect(api.getChennaiTaluks).toHaveBeenCalled();

    expect(component.loading).toBe(false);
    expect(component.loadError).toBe(false);
  });

  // ---------- Error / retry / empty ----------
  it('should set error state when API fails', () => {
    api.getSummary.mockReturnValue(throwError(() => new Error('boom')));

    component.loadData();

    expect(component.loadError).toBe(true);
    expect(component.loading).toBe(false);
  });

  it('should recover when retry succeeds after an error', () => {
    api.getSummary.mockReturnValue(throwError(() => new Error('boom')));
    component.loadData();
    expect(component.loadError).toBe(true);

    api.getSummary.mockReturnValue(of(SUMMARY));
    component.loadData();

    expect(component.loadError).toBe(false);
    expect(component.loading).toBe(false);
    expect(component.districts.length).toBe(3);
  });

  it('should handle empty API responses without crashing', () => {
    api.getSummary.mockReturnValue(of(EMPTY_SUMMARY));
    api.getDistrictCounts.mockReturnValue(of([]));
    api.getChennaiTaluks.mockReturnValue(of([]));

    component.loadData();

    expect(component.loadError).toBe(false);
    expect(component.districts.length).toBe(0);
    expect(component.taluks.length).toBe(0);
    expect(component.topDistricts).toEqual([]);
    expect(component.topTaluk).toEqual({ name: '-', count: 0 });
    expect(component.lowTaluk).toEqual({ name: '-', count: 0 });
    expect(component.insights[0].value).toBe('-');
    expect(component.insights[0].hint).toBe('0%');
    expect(component.summaryCards.length).toBe(6);
  });

  // ---------- Summary cards ----------
  it('should convert summary amounts to crores', () => {
    const booking = component.summaryCards.find(c => c.key === 'bookingAmount')!;
    expect(booking.raw).toBeCloseTo(55.47, 2);

    const temples = component.summaryCards.find(c => c.key === 'totalTemples')!;
    expect(temples.raw).toBe(46423);
  });

  it('should format card display values', () => {
    const temples = component.summaryCards.find(c => c.key === 'totalTemples')!;
    const booking = component.summaryCards.find(c => c.key === 'bookingAmount')!;

    expect(temples.display).toBe('46,423');
    expect(booking.display).toBe('₹55.47 Cr');
  });

  it('should build sparkline heights only from API trends', () => {
    const temples = component.summaryCards.find(c => c.key === 'totalTemples')!;
    const booking = component.summaryCards.find(c => c.key === 'bookingAmount')!;

    expect(temples.spark).toEqual([57, 79, 100]);
    expect(booking.spark).toEqual([]);
  });

  // ---------- Profile ----------
  it('should show profile name and initial', () => {
    expect(component.displayName).toBe('Ravi Kumar');
    expect(component.initial).toBe('R');
  });

  it('should toggle profile menu', () => {
    component.toggleProfile(new Event('click'));
    expect(component.profileOpen).toBe(true);

    component.closeProfile();
    expect(component.profileOpen).toBe(false);
  });

  it('should logout and navigate to login', () => {
    const router = TestBed.inject(Router);
    const navSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const logoutSpy = vi.spyOn(auth, 'logout').mockImplementation(() => {});

    component.logout();

    expect(logoutSpy).toHaveBeenCalled();
    expect(navSpy).toHaveBeenCalledWith(['/login']);
  });

  // ---------- Language / theme / font ----------
  it('should switch language', () => {
    component.setLang('ta');

    expect(component.t('dashboard')).toBe('முகப்புப் பலகை');
    expect(component.t('logout')).toBe('வெளியேறு');
    expect(component.t('noData')).toBe('தரவு இல்லை');
  });

  it('should rebuild insights in the selected language', () => {
    expect(component.insights[0].label).toBe('Top District');

    component.setLang('ta');

    expect(component.insights[0].label).toBe('முதன்மை மாவட்டம்');
    expect(component.insights[0].value).toBe('Chennai');
  });

  it('should clamp font size', () => {
    for (let i = 0; i < 20; i++) component.changeFont(1);
    expect(component.fontSize).toBe(20);

    for (let i = 0; i < 30; i++) component.changeFont(-1);
    expect(component.fontSize).toBe(11);
  });

  it('should reset font size', () => {
    component.changeFont(3);
    component.resetFont();
    expect(component.fontSize).toBe(14);
  });

  it('should change theme colour', () => {
    component.setTheme('#4a148c');
    expect(component.primaryColor).toBe('#4a148c');
  });

  it('should toggle dark mode', () => {
    expect(component.darkMode).toBe(false);
    component.toggleDark();
    expect(component.darkMode).toBe(true);
  });

  // ---------- Districts ----------
  it('should compute district shares from counts', () => {
    expect(component.districtTempleTotal).toBe(600);

    const top = component.topDistricts[0];
    expect(top.name).toBe('Chennai');
    expect(top.value).toBe(50);
    expect(top.width).toBe(100);
  });

  it('should sort districts by temple count descending', () => {
    api.getDistrictCounts.mockReturnValue(
      of([
        { name: 'Salem', templeCount: 100 },
        { name: 'Chennai', templeCount: 300 }
      ])
    );

    component.loadData();

    expect(component.districts.map(d => d.name)).toEqual(['Chennai', 'Salem']);
  });

  it('should filter district legend', () => {
    component.onLegendSearch('chen');

    const names = component.filteredLegend.map(i => i.name);

    expect(names).toContain('Chennai');
    expect(names).toContain('Chengalpattu');
    expect(names).not.toContain('Salem');
  });

  it('should return full legend when search is empty', () => {
    component.onLegendSearch('');
    expect(component.filteredLegend.length).toBe(component.districts.length);
  });

  it('should not throw when highlighting before the chart exists', () => {
    expect(() => component.highlightSlice(0)).not.toThrow();
    expect(() => component.clearSlice()).not.toThrow();
  });

  // ---------- Taluks ----------
  it('should sort taluks descending and expose top taluk', () => {
    const data = component.barChartData.datasets[0].data as number[];

    expect(data[0]).toBe(248);
    expect(component.topTaluk.name).toBe('Purasawalkam');
    expect(component.lowTaluk.name).toBe('Alandur');
    expect(component.chennaiTempleTotal).toBe(373);
    expect(component.totalTaluks).toBe(3);
  });
});