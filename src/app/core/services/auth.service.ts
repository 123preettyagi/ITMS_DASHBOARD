import { Injectable } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { catchError, tap } from 'rxjs/operators';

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

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private readonly baseUrl = 'http://localhost:8080/api/auth';

  constructor(private http: HttpClient) {}

  login(email: string, password: string): Observable<any> {
    return this.http.post<any>(
      `${this.baseUrl}/login`,
      { email, password }
    ).pipe(
      tap(raw => console.log('🔍 [AuthService] Raw Backend Response:', raw)), // <--- CHECK CONSOLE
      catchError(this.handleError)
    );
  }

  extractToken(res: any): string | null {
    if (!res) return null;
    // Checks if backend sends token inside .data, or at root level
    return (
      res?.data?.token ?? 
      res?.data?.accessToken ?? 
      res?.data?.jwt ?? 
      res?.token ?? 
      res?.accessToken ?? 
      null
    );
  }

  saveToken(token: string, rememberMe: boolean): void {
    const store = rememberMe ? localStorage : sessionStorage;
    store.setItem('token', token);
  }

  getToken(): string | null {
    return localStorage.getItem('token') ?? sessionStorage.getItem('token');
  }

  logout(): void {
    localStorage.removeItem('token');
    sessionStorage.removeItem('token');
  }

  isLoggedIn(): boolean {
    return !!this.getToken();
  }

  private handleError(err: HttpErrorResponse) {
    console.error('🔍 [AuthService] Login Error:', err.status, err.error);
    return throwError(() => err);
  }
}