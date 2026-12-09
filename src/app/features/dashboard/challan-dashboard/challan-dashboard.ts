import { Component, HostListener } from '@angular/core';
import { Router } from '@angular/router';
import { BaseChartDirective } from 'ng2-charts';
import { Chart, ChartConfiguration, ChartData, registerables } from 'chart.js';
import ChartDataLabels from 'chartjs-plugin-datalabels';
import { AuthService, UserProfile } from '../../../core/services/auth.service';

// Register ALL controllers/elements/scales (doughnut, bar, arc, etc.) + datalabels plugin once
Chart.register(...registerables, ChartDataLabels);

type Lang = 'en' | 'ta';

interface SummaryCard {
  pill: { en: string; ta: string };
  label: { en: string; ta: string };
  value: string;
  icon: string;
  gradient: string;
}

@Component({
  selector: 'app-challan-dashboard',
  standalone: true,
  imports: [BaseChartDirective],
  templateUrl: './challan-dashboard.html',
  styleUrls: ['./challan-dashboard.css']
})
export class ChallanDashboard {

  constructor(private auth: AuthService, private router: Router) {
    this.user = this.auth.getUser();
  }

  // ---------- UI state ----------
  lang: Lang = 'en';
  fontSize = 14;
  primaryColor = '#0e5a73';
  darkMode = false;
  pieOpen = true;
  barOpen = true;
  legendQuery = '';

  // ---------- Profile ----------
  user: UserProfile | null = null;
  profileOpen = false;

  get displayName(): string {
    return this.user?.name?.trim() || this.t('guest');
  }

  get initial(): string {
    return this.displayName.charAt(0).toUpperCase();
  }

  toggleProfile(event: Event) {
    event.stopPropagation();           // keep the document click handler from closing it right away
    this.profileOpen = !this.profileOpen;
  }

  @HostListener('document:click')
  closeProfile() { this.profileOpen = false; }

  @HostListener('document:keydown.escape')
  onEscape() { this.profileOpen = false; }

  logout() {
    this.profileOpen = false;
    this.auth.logout();
    this.router.navigate(['/login']);  // change if your login route path is different
  }

  readonly themes = ['#1565c0', '#c62828', '#0e5a73', '#4a148c', '#1b5e20', '#37474f'];

  readonly text = {
    govt:         { en: 'Government of Tamil Nadu', ta: 'தமிழ்நாடு அரசு' },
    dept:         { en: 'Hindu Religious & Charitable Endowments Department', ta: 'இந்து சமய அறநிலையத்துறை' },
    dashboard:    { en: 'Dashboard', ta: 'முகப்புப் பலகை' },
    welcome:      { en: 'Temple Administration Overview', ta: 'கோவில் நிர்வாகம் - ஒரு பார்வை' },
    pieTitle:     { en: 'District wise number of Religious Temples in Tamil Nadu 44121', ta: 'மாவட்டவாரியான கோவில்களின் எண்ணிக்கை - தமிழ்நாடு 44121' },
    barTitle:     { en: 'Taluk wise number of temples in Chennai (1238)', ta: 'சென்னை வட்டவாரியான கோவில்களின் எண்ணிக்கை (1238)' },
    search:       { en: 'Search', ta: 'தேடு' },
    legendSearch: { en: 'Search district...', ta: 'மாவட்டத்தைத் தேடு...' },
    districts:    { en: 'Districts', ta: 'மாவட்டங்கள்' },
    topTaluk:     { en: 'Top taluk', ta: 'முதல் வட்டம்' },
    noMatch:      { en: 'No district found', ta: 'மாவட்டம் இல்லை' },
    dark:         { en: 'Dark mode', ta: 'இருள் பயன்முறை' },
    logout:       { en: 'Logout', ta: 'வெளியேறு' },
    guest:        { en: 'Guest', ta: 'விருந்தினர்' }
  };

  t(key: keyof typeof this.text): string {
    return this.text[key][this.lang];
  }

  setLang(l: Lang) { this.lang = l; }
  changeFont(delta: number) { this.fontSize = Math.min(20, Math.max(11, this.fontSize + delta)); }
  resetFont() { this.fontSize = 14; }
  setTheme(c: string) { this.primaryColor = c; }
  toggleDark() { this.darkMode = !this.darkMode; }
  onLegendSearch(value: string) { this.legendQuery = value; }

  // ---------- Summary cards ----------
  summaryCards: SummaryCard[] = [
    { pill: { en: 'Temples', ta: 'கோவில்கள்' }, label: { en: 'Total No.of Temples', ta: 'மொத்த கோவில்கள்' },
      value: '46423', icon: '🛕', gradient: 'linear-gradient(135deg,#4b8df8,#2a65d0)' },
    { pill: { en: 'Booking Services', ta: 'முன்பதிவு சேவைகள்' }, label: { en: 'Total Amount (₹)', ta: 'மொத்த தொகை (₹)' },
      value: '₹ 55.47 Cr', icon: '🙏', gradient: 'linear-gradient(135deg,#2fcf6f,#1e9a4d)' },
    { pill: { en: 'General Donation', ta: 'பொது நன்கொடை' }, label: { en: 'Total Amount (₹)', ta: 'மொத்த தொகை (₹)' },
      value: '₹ 15.60 Cr', icon: '🤝', gradient: 'linear-gradient(135deg,#8e2de2,#6a1fb8)' },
    { pill: { en: 'Annadhanam Donation', ta: 'அன்னதான நன்கொடை' }, label: { en: 'Total Amount (₹)', ta: 'மொத்த தொகை (₹)' },
      value: '₹ 39.50 Cr', icon: '🍲', gradient: 'linear-gradient(135deg,#e5733a,#bf4a1a)' },
    { pill: { en: 'Thiruppani Donation', ta: 'திருப்பணி நன்கொடை' }, label: { en: 'Total Amount (₹)', ta: 'மொத்த தொகை (₹)' },
      value: '₹ 3.44 Cr', icon: '🏗️', gradient: 'linear-gradient(135deg,#d946a8,#a82682)' },
    { pill: { en: 'DCB / Auction Collection', ta: 'தவசு / ஏலத் தொகை' }, label: { en: 'Total Amount (₹)', ta: 'மொத்த தொகை (₹)' },
      value: '₹ 3.08 Cr', icon: '🌐', gradient: 'linear-gradient(135deg,#14b8c4,#0b7f8a)' }
  ];

  // ---------- Doughnut chart ----------
  readonly districts = ['Ariyalur', 'Chengalpattu', 'Chennai', 'Coimbatore', 'Cuddalore', 'Dharmapuri', 'Dindigul', 'Erode', 'Kallakurichi', 'Kancheepuram', 'Kanyakumari', 'Karur', 'Krishnagiri', 'Madurai', 'Mayiladuthurai', 'Nagapattinam', 'Namakkal', 'Nilgiris', 'Perambalur', 'Pudukkottai', 'Ramanathapuram', 'Ranipet', 'Salem', 'Sivagangai', 'Tenkasi', 'Thanjavur', 'Theni', 'Thiruchirappalli', 'Thirupathur', 'Thiruvarur', 'Thoothukudi', 'Tirunelveli', 'Tiruppur', 'Tiruvallur', 'Tiruvannamalai', 'Vellore', 'Viluppuram', 'Virudhunagar'];

  private readonly pieColors = ['#1f77b4', '#ff7f0e', '#2ca02c', '#d62728', '#9467bd', '#8c564b', '#e377c2', '#7f7f7f', '#bcbd22', '#17becf', '#aec7e8', '#ffbb78', '#98df8a', '#ff9896', '#c5b0d5', '#c49c94', '#f7b6d2', '#c7c7c7', '#dbdb8d', '#9edae5', '#393b79', '#637939', '#8c6d31', '#843c39', '#7b4173', '#5254a3', '#8ca252', '#bd9e39', '#ad494a', '#a55194', '#6b6ecf', '#b5cf6b', '#e7ba52', '#d6616b', '#ce6dbd', '#9c9ede', '#cedb9c', '#e7cb94'];

  legendItems = this.districts.map((name, i) => ({ name, color: this.pieColors[i] }));

  get filteredLegend() {
    const q = this.legendQuery.trim().toLowerCase();
    return q ? this.legendItems.filter(i => i.name.toLowerCase().includes(q)) : this.legendItems;
  }

  public pieChartData: ChartData<'doughnut', number[], string> = {
    labels: this.districts,
    datasets: [{
      data: [4.4, 4.1, 3.4, 3.5, 3.8, 4.1, 3.4, 3.2, 3.4, 3.5, 1.2, 1.5, 2.1, 2.8, 3.0, 1.4, 4.4, 2.7, 2.5, 2.5, 2.5, 4.4, 2.4, 2.5, 3.1, 3.4, 3.3, 2.2, 2.2, 5.2, 3.4, 5.2, 2.1, 4.4, 2.5, 1.4, 2.5, 2.5],
      backgroundColor: this.pieColors,
      borderColor: '#ffffff',
      borderWidth: 2,
      hoverOffset: 10
    }]
  };

  public pieChartOptions: ChartConfiguration<'doughnut'>['options'] = {
    responsive: true,
    maintainAspectRatio: false,
    cutout: '52%',
    animation: { duration: 900 },
    plugins: {
      legend: { display: false },
      datalabels: {
        color: '#fff',
        font: { size: 10, weight: 'bold' },
        // show labels only on bigger slices so they never overlap
        display: (ctx) => (ctx.dataset.data[ctx.dataIndex] as number) >= 3.5,
        formatter: (v: number) => v + '%',
        textStrokeColor: 'rgba(0,0,0,0.35)',
        textStrokeWidth: 2
      },
      tooltip: { callbacks: { label: (c) => ` ${c.label}: ${c.parsed}%` } }
    }
  };

  // ---------- Bar chart (sorted high → low) ----------
  private readonly taluks: [string, number][] = ([
    ['Tondiarpet', 151], ['Purasawalkam', 248], ['Perambur', 77], ['Ayanavaram', 34],
    ['Aminjikarai', 57], ['Egmore', 106], ['Mambalam', 91], ['Mylapore', 207],
    ['Guindy', 50], ['Velacheri', 40], ['Sholinganallur', 11], ['Alandur', 48],
    ['Maduravoyal', 37], ['Ambattur', 37], ['Madhavaram', 18], ['Thiruvottiyur', 38]
  ] as [string, number][]).sort((a, b) => b[1] - a[1]);

  get topTaluk() {
    return { name: this.taluks[0][0], count: this.taluks[0][1] };
  }

  public barChartData: ChartData<'bar'> = {
    labels: this.taluks.map(t => t[0]),
    datasets: [{
      data: this.taluks.map(t => t[1]),
      label: 'Temples',
      backgroundColor: this.taluks.map((_, i) => `hsl(${195 + i * 9}, 68%, ${42 + i * 0.6}%)`),
      borderRadius: 8,
      borderSkipped: false,
      maxBarThickness: 34
    }]
  };

  public barChartOptions: ChartConfiguration<'bar'>['options'] = {
    responsive: true,
    maintainAspectRatio: false,
    layout: { padding: { top: 22 } },
    animation: { duration: 900 },
    plugins: {
      legend: { display: false },
      datalabels: {
        anchor: 'end',
        align: 'top',
        color: '#64748b',
        font: { size: 10, weight: 'bold' }
      }
    },
    scales: {
      y: { beginAtZero: true, max: 280, ticks: { stepSize: 40, color: '#64748b' }, grid: { color: 'rgba(100,116,139,.18)' }, border: { display: false } },
      x: { grid: { display: false }, ticks: { maxRotation: 45, minRotation: 45, font: { size: 10 }, color: '#64748b' } }
    }
  };
}
