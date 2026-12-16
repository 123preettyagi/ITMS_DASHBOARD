import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';

type ErrorField = 'username' | 'password' | 'both' | null;

interface ResolvedError {
  field: ErrorField;
  message: string;
}

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './login.component.html',
  styleUrls: ['./login.component.css']
})
export class LoginComponent implements OnInit, OnDestroy {

  loginForm!: FormGroup;

  isLoading = false;
  submitted = false;
  loginSuccess = false;

  // General banner (network, server, both-credentials-wrong, etc.)
  errorMessage = '';

  // Field-specific errors
  emailError = '';
  passwordError = '';

  captchaError = '';
  captchaCode = '';

  private readonly captchaCharacters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  private readonly captchaLength = 6;

  private loginSub?: Subscription;
  private valueChangesSubs: Subscription[] = [];
  private redirectTimer?: ReturnType<typeof setTimeout>;

  constructor(
    private fb: FormBuilder,
    private router: Router,
    private authService: AuthService
  ) {}

  ngOnInit(): void {
    this.buildForm();
    this.refreshCaptcha();
    this.clearFieldErrorsOnChange();
  }

  ngOnDestroy(): void {
    this.loginSub?.unsubscribe();
    this.valueChangesSubs.forEach(s => s.unsubscribe());
    if (this.redirectTimer) clearTimeout(this.redirectTimer);
  }

  // -----------------------------------------------------------
  // FORM
  // -----------------------------------------------------------
  private buildForm(): void {
    this.loginForm = this.fb.group({
      username: ['', [Validators.required, Validators.email]],
      password: ['', [Validators.required, Validators.minLength(6)]],
      captcha: ['', [Validators.required]],
      rememberMe: [false]
    });
  }

  /** Clear a field-level server error as soon as the user edits that field. */
  private clearFieldErrorsOnChange(): void {
    this.valueChangesSubs.push(
      this.loginForm.get('username')!.valueChanges.subscribe(() => { this.emailError = ''; }),
      this.loginForm.get('password')!.valueChanges.subscribe(() => { this.passwordError = ''; })
    );
  }

  // -----------------------------------------------------------
  // TEMPLATE HELPERS
  // -----------------------------------------------------------
  isFieldInvalid(name: string): boolean {
    const control = this.loginForm.get(name);
    if (!control) return false;
    return control.invalid && (control.touched || control.dirty || this.submitted);
  }

  showError(name: string, error: string): boolean {
    const control = this.loginForm.get(name);
    if (!control) return false;
    return control.hasError(error) && (control.touched || control.dirty || this.submitted);
  }

  // -----------------------------------------------------------
  // CAPTCHA
  // -----------------------------------------------------------
  refreshCaptcha(): void {
    let newCaptcha = '';
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      const randomValues = new Uint32Array(this.captchaLength);
      crypto.getRandomValues(randomValues);
      for (let i = 0; i < this.captchaLength; i++) {
        newCaptcha += this.captchaCharacters[randomValues[i] % this.captchaCharacters.length];
      }
    } else {
      for (let i = 0; i < this.captchaLength; i++) {
        newCaptcha += this.captchaCharacters[Math.floor(Math.random() * this.captchaCharacters.length)];
      }
    }
    this.captchaCode = newCaptcha;
    this.loginForm.get('captcha')?.reset('');
    this.captchaError = '';
  }

  // -----------------------------------------------------------
  // SUBMIT
  // -----------------------------------------------------------
  onSubmit(): void {
    if (this.isLoading || this.loginSuccess) return;

    this.submitted = true;
    this.resetAllErrors();

    if (this.loginForm.invalid) {
      this.loginForm.markAllAsTouched();
      return;
    }

    const enteredCaptcha = String(this.loginForm.get('captcha')?.value ?? '').trim().toUpperCase();
    if (enteredCaptcha !== this.captchaCode) {
      this.refreshCaptcha();
      this.captchaError = 'Invalid CAPTCHA. A new CAPTCHA has been generated.';
      return;
    }

    this.isLoading = true;
    this.loginSuccess = false;

    const { username, password, rememberMe } = this.loginForm.value;

    this.loginSub = this.authService.login(username, password).subscribe({
      next: (res) => {
        this.isLoading = false;
        const token = this.authService.extractToken(res);

        if (res?.success && token) {
          this.authService.saveToken(token, !!rememberMe);
          const role = res?.data?.roles?.[0];
          if (role) localStorage.setItem('role', String(role));
          this.loginSuccess = true;
          this.redirectTimer = setTimeout(() => this.router.navigate(['/dashboard']), 1200);
          return;
        }

        // API answered but not a success → try to split error
        this.applyResolvedError(this.resolveFromResponse(res));
        this.refreshCaptcha();
      },
      error: (err) => {
        this.isLoading = false;
        this.applyResolvedError(this.resolveFromHttpError(err));
        this.refreshCaptcha();
      }
    });
  }

  // -----------------------------------------------------------
  // ERROR RESOLUTION
  // -----------------------------------------------------------
  /** Clear all error slots. */
  private resetAllErrors(): void {
    this.emailError = '';
    this.passwordError = '';
    this.errorMessage = '';
    this.captchaError = '';
  }

  /** Route a resolved error to the correct place (field or banner). */
  private applyResolvedError(resolved: ResolvedError): void {
    this.emailError = '';
    this.passwordError = '';
    this.errorMessage = '';

    switch (resolved.field) {
      case 'username': this.emailError = resolved.message; break;
      case 'password': this.passwordError = resolved.message; break;
      default:         this.errorMessage = resolved.message; break;
    }
  }

  /** Try to distinguish "user not found" vs "wrong password" from a successful HTTP body. */
  private resolveFromResponse(res: any): ResolvedError {
    const code    = String(res?.code ?? res?.errorCode ?? '').toUpperCase();
    const message = String(res?.message ?? res?.error ?? '').toLowerCase();

    if (
      code === 'USER_NOT_FOUND' ||
      /user not found|email not found|no account|not registered|email.*not.*exist|account.*not.*exist/.test(message)
    ) {
      return { field: 'username', message: 'No account found with this email address.' };
    }

    if (
      code === 'INVALID_PASSWORD' || code === 'WRONG_PASSWORD' ||
      /invalid password|wrong password|incorrect password|password.*incorrect|password.*wrong/.test(message)
    ) {
      return { field: 'password', message: 'Incorrect password. Please try again.' };
    }

    return {
      field: 'both',
      message: res?.message || 'Invalid email or password.'
    };
  }

  /** Try to distinguish "user not found" vs "wrong password" from an HTTP error. */
  private resolveFromHttpError(err: any): ResolvedError {
    const status  = err?.status;
    const code    = String(err?.error?.code ?? err?.error?.errorCode ?? '').toUpperCase();
    const message = String(err?.error?.message ?? err?.error?.error ?? '').toLowerCase();

    // --- 401 Unauthorized: distinguish if the backend tells us ---
    if (status === 401) {
      if (
        code === 'USER_NOT_FOUND' ||
        /user not found|email not found|no account|not registered|email.*not.*exist|account.*not.*exist/.test(message)
      ) {
        return { field: 'username', message: 'No account found with this email address.' };
      }

      if (
        code === 'INVALID_PASSWORD' || code === 'WRONG_PASSWORD' ||
        /invalid password|wrong password|incorrect password|password.*incorrect|password.*wrong/.test(message)
      ) {
        return { field: 'password', message: 'Incorrect password. Please try again.' };
      }

      // Backend did not split it → single combined message
      return {
        field: 'both',
        message: err?.error?.message || 'Invalid email or password.'
      };
    }

    // --- Everything else → banner ---
    switch (status) {
      case 0:   return { field: null, message: 'Cannot reach the server. Please check your connection and try again.' };
      case 400: return { field: null, message: 'Invalid request. Please check the details you entered.' };
      case 403: return { field: null, message: 'Your account is disabled or locked. Please contact the administrator.' };
      case 404: return { field: null, message: 'Login service not found (404). Please contact support.' };
      case 429: return { field: null, message: 'Too many login attempts. Please wait a moment and try again.' };
      case 500:
      case 502:
      case 503: return { field: null, message: 'Server error. Please try again later.' };
      default:  return { field: null, message: err?.error?.message || 'Something went wrong. Please try again.' };
    }
  }

  // -----------------------------------------------------------
  // FORGOT PASSWORD
  // -----------------------------------------------------------
  forgotPassword(event: Event): void {
    event.preventDefault();
    this.router.navigate(['/forgot-password']);
  }
}
