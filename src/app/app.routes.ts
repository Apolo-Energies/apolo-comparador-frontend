import { Routes } from '@angular/router';
import { ForgotPasswordComponent } from './features/auth/pages/forgot-password/forgot-password';
import { ResetPasswordComponent } from './features/auth/pages/reset-password/reset-password';

export const routes: Routes = [

  {
    path: '',
    pathMatch: 'full',
    loadChildren: () => import('./features/auth/auth.routes').then((m) => m.AUTH_ROUTES),
  },

  {
    path: 'dashboard',
    loadChildren: () => import('./features/dashboard/dashboard.routes').then(m => m.DASHBOARD_ROUTES),
  },

  {
    path: 'comparador-publico',
    loadComponent: () =>
      import('./features/public-comparator/public-comparator').then(m => m.PublicComparator),
  },

  {
    path: 'alta-colaborador',
    loadComponent: () =>
      import('./features/collaborator-signup/collaborator-signup').then(m => m.CollaboratorSignup),
  },

  // Firma pública del contrato de colaborador (enlace del email: ?token=…).
  {
    path: 'firmar-contrato/:contractId',
    loadComponent: () =>
      import('./features/contract-signing/contract-signing-page').then(m => m.ContractSigningPage),
  },

  { path: 'forgot-password', component: ForgotPasswordComponent },
  { path: 'SetPassword',  component: ResetPasswordComponent  },

  { path: 'c/:slug', redirectTo: ':slug', pathMatch: 'full' },

  {
    path: ':slug',
    loadComponent: () =>
      import('./features/branded-landing/branded-landing.component').then(m => m.BrandedLandingComponent),
  },
];
