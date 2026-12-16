import { Injectable } from '@angular/core';
import { environment } from '../../../environments/environment';

// ---- Types shared with the dashboard ----
export type SummaryKey =
  | 'totalTemples'
  | 'bookingAmount'
  | 'generalDonation'
  | 'annadhanamDonation'
  | 'thiruppaniDonation'
  | 'auctionCollection';

export interface DashboardSummary {
  totalTemples: number;
  bookingAmount: number;
  generalDonation: number;
  annadhanamDonation: number;
  thiruppaniDonation: number;
  auctionCollection: number;
  trends?: Partial<Record<SummaryKey, number[]>>;
}

export interface TempleCount {
  name: string;
  templeCount: number;
}

/** Single place that knows every backend URL. */
@Injectable({ providedIn: 'root' })
export class EndpointService {
  private readonly base = environment.apiUrl; // http://localhost:8080/api

  readonly auth = {
    login: `${this.base}/auth/login`, // adjust if your login route differs
    adminRegister: `${this.base}/auth/admin/register`,
  };

  readonly dashboard = {
    headerStats: `${this.base}/dashboard/header-stats`,
    summary: `${this.base}/dashboard/summary`,
    highlights: `${this.base}/dashboard/highlights`,
    districts: `${this.base}/dashboard/districts`,
    topDistricts: `${this.base}/dashboard/districts/top`,
   chennaiTaluks: `${this.base}/dashboard/chennai-taluks`,

     taluks: `${this.base}/dashboard/taluks`,
  };
}