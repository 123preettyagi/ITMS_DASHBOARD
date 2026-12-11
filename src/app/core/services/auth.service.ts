import { Injectable, Inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { catchError, tap } from 'rxjs/operators';
import { EndpointService } from './enpoint.service';

export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
}

export interface AuthResponse {
  token?: string;
  accessToken?: string;
  jwt?: string;
  [key: string]: any;
}

export interface UserProfile {
  name: string;
  email?: string;
  role?: string;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly TOKEN_KEY = 'token';
  private readonly USER_KEY = 'user';

  constructor(
    private http: HttpClient,
    @Inject(PLATFORM_ID) private platformId: object,
    private endpoints: EndpointService
  ) {}

  // Storage only exists in the browser (this project has SSR files, so guard it)
  private get isBrowser(): boolean {
    return isPlatformBrowser(this.platformId);
  }

  login(email: string, password: string): Observable<any> {
    return this.http.post<any>(this.endpoints.auth.login, { email, password }).pipe(
      tap(raw => console.log('?? [AuthService] Raw Backend Response:', raw)),
      catchError(this.handleError)
    );
  }

  extractToken(res: any): string | null {
    if (!res) return null;
    return (
      res?.data?.token ??
      res?.data?.accessToken ??
      res?.data?.jwt ??
      res?.token ??
      res?.accessToken ??
      null
    );
  }

  /** Pull the user's details out of the login response (adjust keys to match your backend). */
  extractUser(res: any, fallbackEmail?: string): UserProfile | null {
    const src = res?.data?.user ?? res?.user ?? res?.data ?? res;
    if (!src) return null;

    const name =
      src.name ?? src.fullName ?? src.fullname ?? src.username ??
      src.userName ?? src.firstName ?? null;
    const email = src.email ?? fallbackEmail;
    const role = src.role ?? src.roleName ?? undefined;

    const finalName = name ?? email;
    return finalName ? { name: String(finalName), email, role } : null;
  }

  saveToken(token: string, rememberMe: boolean): void {
    if (!this.isBrowser) return;
    const store = rememberMe ? localStorage : sessionStorage;
    store.setItem(this.TOKEN_KEY, token);
  }

  /** Call right after saveToken(), using the same rememberMe value. */
  saveUser(user: UserProfile | null, rememberMe: boolean): void {
    if (!this.isBrowser || !user) return;
    const store = rememberMe ? localStorage : sessionStorage;
    store.setItem(this.USER_KEY, JSON.stringify(user));
  }

  getToken(): string | null {
    if (!this.isBrowser) return null;
    return localStorage.getItem(this.TOKEN_KEY) ?? sessionStorage.getItem(this.TOKEN_KEY);
  }

  /** Saved profile, or (fallback) whatever can be read from the JWT payload. */
  getUser(): UserProfile | null {
    if (!this.isBrowser) return null;

    const raw = localStorage.getItem(this.USER_KEY) ?? sessionStorage.getItem(this.USER_KEY);
    if (raw) {
      try { return JSON.parse(raw) as UserProfile; } catch { /* fall through */ }
    }

    const token = this.getToken();
    if (!token) return null;
    try {
      const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      const name = payload.name ?? payload.fullName ?? payload.username ?? payload.sub ?? payload.email;
      return name ? { name: String(name), email: payload.email, role: payload.role } : null;
    } catch {
      return null;
    }
  }

  logout(): void {
    if (!this.isBrowser) return;
    localStorage.removeItem(this.TOKEN_KEY);
    sessionStorage.removeItem(this.TOKEN_KEY);
    localStorage.removeItem(this.USER_KEY);
    sessionStorage.removeItem(this.USER_KEY);
  }

  isLoggedIn(): boolean {
    return !!this.getToken();
  }

  private handleError(err: HttpErrorResponse) {
    console.error('?? [AuthService] Login Error:', err.status, err.error);
    return throwError(() => err);
  }
}
