import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { AuthService } from './auth.service';
import { EndpointService } from './enpoint.service';

/** Client for the read-only dashboard endpoints. */
@Injectable({ providedIn: 'root' })
export class DashboardApiService {
  constructor(
    private readonly http: HttpClient,
    private readonly endpoints: EndpointService,
    private readonly auth: AuthService
  ) {}

  headerStats(): Observable<unknown> {
    return this.http.get(this.endpoints.dashboard.headerStats, { headers: this.headers() });
  }

  summary(): Observable<unknown> {
    return this.http.get(this.endpoints.dashboard.summary, { headers: this.headers() });
  }

  highlights(): Observable<unknown> {
    return this.http.get(this.endpoints.dashboard.highlights, { headers: this.headers() });
  }

  districts(search?: string): Observable<unknown> {
    let params = new HttpParams();
    if (search?.trim()) params = params.set('search', search.trim());
    return this.http.get(this.endpoints.dashboard.districts, {
      headers: this.headers(), params
    });
  }

  topDistricts(limit = 5): Observable<unknown> {
    return this.http.get(this.endpoints.dashboard.topDistricts, {
      headers: this.headers(), params: new HttpParams().set('limit', limit)
    });
  }

  chennaiTaluks(): Observable<unknown> {
    return this.http.get(this.endpoints.dashboard.chennaiTaluks, { headers: this.headers() });
  }

  /** NEW: all taluks, optionally filtered by ?district=Chennai */
  taluks(district?: string): Observable<unknown> {
    let params = new HttpParams();
    if (district?.trim()) params = params.set('district', district.trim());
    return this.http.get(this.endpoints.dashboard.taluks, {
      headers: this.headers(), params
    });
  }

  private headers(): HttpHeaders {
    const token = this.auth.getToken();
    return token ? new HttpHeaders({ Authorization: `Bearer ${token}` }) : new HttpHeaders();
  }
}