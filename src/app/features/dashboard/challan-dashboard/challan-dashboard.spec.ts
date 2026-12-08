import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideCharts, withDefaultRegisterables } from 'ng2-charts';
import { ChallanDashboard } from './challan-dashboard';

describe('ChallanDashboard', () => {
  let component: ChallanDashboard;
  let fixture: ComponentFixture<ChallanDashboard>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ChallanDashboard],
      providers: [provideCharts(withDefaultRegisterables())]
    }).compileComponents();

    fixture = TestBed.createComponent(ChallanDashboard);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should switch language', () => {
    component.setLang('ta');
    expect(component.t('dashboard')).toBe('முகப்புப் பலகை');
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