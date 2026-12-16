
import { Routes } from '@angular/router';
import { LoginComponent } from './login/login.component';

export const routes: Routes = [
  // Login page
  {
    path: 'login',
    component: LoginComponent
  },

  // Default route
  {
    path: '',
    redirectTo: 'login',
    pathMatch: 'full'
  },

  // Dashboard route (temporary redirect)
  {
    path: 'dashboard',
    redirectTo: 'login',
    pathMatch: 'full'
  },

  // Catch-all route
  {
    path: '**',
    redirectTo: 'login'
  }
];
