import { Routes } from '@angular/router';
import { LoginComponent } from './features/auth/login/login.component';
import { ChallanDashboard } from './features/dashboard/challan-dashboard/challan-dashboard';

export const routes: Routes = [
  { path: 'login', component: LoginComponent },

  { path: '', redirectTo: '/login', pathMatch: 'full' },

  // Add a placeholder dashboard for the redirect to work
 // { path: 'dashboard', loadComponent: () => import('./features/auth/login/login.component').then(m => m.LoginComponent) }, // Temporary placeholder


 
  // Updated to point to the new Dashboard
  { path: 'dashboard', component: ChallanDashboard }

];