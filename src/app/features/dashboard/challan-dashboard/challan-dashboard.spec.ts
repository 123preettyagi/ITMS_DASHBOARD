import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideCharts, withDefaultRegisterables } from 'ng2-charts';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ChallanDashboard } from './challan-dashboard';
import { AuthService } from '../../../core/services/auth.service';

describe('ChallanDashboard', () => {
  let component: ChallanDashboard;
  let fixture: ComponentFixture<ChallanDashboard>;
  let auth: AuthService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ChallanDashboard],
      providers: [
        provideCharts(withDefaultRegisterables()),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    }).compileComponents();

    auth = TestBed.inject(AuthService);
    vi.spyOn(auth, 'getUser').mockReturnValue({
      name: 'Ravi Kumar',
      email: 'ravi@example.com'
    });

    fixture = TestBed.createComponent(ChallanDashboard);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should show the profile name and initial', () => {
    expect(component.displayName).toBe('Ravi Kumar');
    expect(component.initial).toBe('R');
  });

  it('should toggle the profile menu', () => {
    component.toggleProfile(new Event('click'));
    expect(component.profileOpen).toBe(true);
    component.closeProfile();
    expect(component.profileOpen).toBe(false);
  });

  it('should logout and go to login', () => {
    const router = TestBed.inject(Router);
    const navSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const logoutSpy = vi.spyOn(auth, 'logout').mockImplementation(() => {});
    component.logout();
    expect(logoutSpy).toHaveBeenCalled();
    expect(navSpy).toHaveBeenCalledWith(['/login']);
  });

  it('should switch language', () => {
    component.setLang('ta');
    expect(component.t('dashboard')).toBe('முகப்புப் பலகை');
    expect(component.t('logout')).toBe('வெளியேறு');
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

  it('should filter the district legend', () => {
    component.onLegendSearch('chen');
    const names = component.filteredLegend.map(i => i.name);
    expect(names).toContain('Chennai');
    expect(names).toContain('Chengalpattu');
    expect(names).not.toContain('Salem');
  });

  it('should return the full legend when search is empty', () => {
    component.onLegendSearch('');
    expect(component.filteredLegend.length).toBe(component.districts.length);
  });

  it('should sort taluks descending and expose the top taluk', () => {
    const data = component.barChartData.datasets[0].data as number[];
    expect(data[0]).toBe(248);
    expect(component.topTaluk.name).toBe('Purasawalkam');
  });
});