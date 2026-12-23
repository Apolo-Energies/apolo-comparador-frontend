import { Routes } from '@angular/router';
import { authGuard } from '@apolo-energies/auth';
import { Comparator } from './pages/comparator/comparator-page';
import { ComparatorMultiple } from './pages/comparator-multiple/comparator-multiple-page';
import { UsersPageComponent } from './pages/users/users-page';
import { UserDetailPageComponent } from './pages/users/user-detail/user-detail';
import { CommissionsPageComponent } from './pages/commissions/commissions-page';
import { Layout } from '../../layout/layout';
import { permissionGuard } from '../../core/guards/permission.guard';
import { featureGuard } from '../../core/guards/feature.guard';
import { brandOwnerGuard, notBrandOwnerGuard } from '../../core/guards/brand-owner.guard';
import { apiIntegrationGuard } from '../../core/guards/api-integration.guard';
import { openCollaboratorDialogGuard } from '../../core/guards/open-collaborator-dialog.guard';
import { ForbiddenComponent } from '../forbidden/forbidden';
import { SipsPageComponent } from './pages/sips/sips-page';
import { SipsGasPageComponent } from './pages/sips-gas/sips-gas-page';
import { FastDischarge } from './pages/fast-discharge/fast-discharge-page';
import { FAST_DISCHARGE_ROUTES } from './pages/fast-discharge/fast-discharge.routes';
import { SubUserCommissionsPage } from './pages/sub-user-commissions/sub-user-commissions-page';
import { MyComercialsPage } from './pages/my-commercials/my-commercials-page';
import { SupportPageComponent } from './pages/support/support-page';
import { RatesPageComponent } from './pages/rates/rates-page';
import { ANALYTICS_ROUTES } from './analytics.routes';
import { GAS_ADMIN_ROUTES } from './gas-admin.routes';

export const DASHBOARD_ROUTES: Routes = [
  {
    path: '',
    component: Layout,
    canActivate: [authGuard],
    children: [
      { path: '', redirectTo: 'inicio', pathMatch: 'full' },

      // Inicio con tarjetas de herramientas. Sin rol extra: las
      // tarjetas ya se filtran con las mismas reglas que el menú.
      {
        path: 'inicio',
        loadComponent: () => import('./pages/home/home-page').then(m => m.HomePage),
      },
      // Resumen de la cartera: mismo acceso que Contratos.
      {
        path: 'resumen',
        canActivate: [permissionGuard, featureGuard],
        data: { roles: ['Master', 'Colaborador', 'Colaborador - Referenciador'], feature: 'contracts' },
        loadComponent: () => import('./pages/summary/summary-page').then(m => m.SummaryPage),
      },

      // All roles. `brandModule`: lo valida featureGuard contra los módulos de la marca blanca.
      // Directo a la herramienta (21-12-2026): el cambio Luz / Gas está en la columna izquierda de cada una.
      { path: 'comparador', redirectTo: 'comparator', pathMatch: 'full' },
      { path: 'consulta-sips', redirectTo: 'sips', pathMatch: 'full' },
      {
        path: 'comparator/historial',
        canActivate: [featureGuard],
        data: { brandModule: 'comparator' },
        loadComponent: () =>
          import('./pages/comparator-history/comparator-history-page').then(m => m.ComparatorHistoryPage),
      },
      { path: 'comparator',          component: Comparator, canActivate: [featureGuard], data: { brandModule: 'comparator' } },
      {
        path: 'comparator/gas',
        canActivate: [featureGuard],
        data: { brandModule: 'comparator' },
        loadComponent: () =>
          import('./pages/comparator-gas/comparator-gas-page')
            .then(m => m.ComparatorGas),
      },
      { path: 'comparator-multiple', component: ComparatorMultiple, canActivate: [permissionGuard, featureGuard], data: { excludeRoles: ['Comercial'], brandModule: 'comparator' } },
      { path: 'sips',                component: SipsPageComponent,    canActivate: [featureGuard], data: { brandModule: 'sips' } },
      { path: 'sips/gas',            component: SipsGasPageComponent, canActivate: [featureGuard], data: { brandModule: 'sips' } },
      // Propuesta de alta simplificada para comparar con la actual (18-12-2026).
      { path: 'fast-discharge/simple', loadComponent: () => import('./pages/fast-discharge/simple/alta-simple').then(m => m.AltaSimplePage), canActivate: [featureGuard], data: { brandModule: 'quickAction' } },
      { path: 'fast-discharge', component: FastDischarge, children: FAST_DISCHARGE_ROUTES, canActivate: [featureGuard], data: { brandModule: 'quickAction' } },
      { path: 'altaRapida',     component: FastDischarge, children: FAST_DISCHARGE_ROUTES, canActivate: [featureGuard], data: { brandModule: 'quickAction' } },
      {
        path: 'markets',
        canActivate: [featureGuard],
        data: { feature: 'markets' },
        loadComponent: () =>
          import('./pages/markets/markets-page')
            .then(m => m.MarketsPageComponent),
      },

      // Analytics — variantes Luz también accesibles para Colaboradores; Gas queda Master only.
      // Children extraídos a analytics.routes.ts (mismo orden, guards y data).
      {
        path: 'analytics',
        children: ANALYTICS_ROUTES,
      },

      // Master only — Apolo Energies external portal
      {
        path: 'energies',
        canActivate: [permissionGuard],
        data: { roles: ['Master'] },
        children: [
          { path: '', redirectTo: 'invoices', pathMatch: 'full' },
          {
            path: 'invoices',
            loadComponent: () =>
              import('./pages/energies/invoices-page')
                .then(m => m.EnergiesInvoicesPageComponent),
          },
        ],
      },

      // Comercial, Colaborador, Colaborador - Referenciador, Master — Mis clientes
      {
        path: 'my-clients',
        canActivate: [permissionGuard, featureGuard],
        data: { feature: 'myClients', roles: ['Master', 'Comercial', 'Colaborador', 'Colaborador - Referenciador'] },
        loadComponent: () =>
          import('./pages/my-clients/my-clients-page')
            .then(m => m.MyClientsPageComponent),
      },

      // Master, Colaborador, Colaborador - Referenciador — Contratos section.
      // Colaborador solo ve sus propios contratos (según delegationId del JWT); ver contracts-page.ts.
      {
        path: 'contratos',
        canActivate: [permissionGuard, featureGuard],
        data: { roles: ['Master', 'Colaborador', 'Colaborador - Referenciador'], feature: 'contracts' },
        children: [
          {
            path: 'contratos',
            loadComponent: () =>
              import('./pages/contracts/contracts-page')
                .then(m => m.ContractsPageComponent),
          },
        ],
      },

      // Autofacturas (albarán de comisiones). Master ve todas; Colaborador/Referenciador solo las suyas.
      {
        path: 'autofacturas',
        canActivate: [permissionGuard],
        data: { roles: ['Master', 'Colaborador', 'Referenciador', 'Colaborador - Referenciador'] },
        loadComponent: () =>
          import('./pages/autofacturas/autofacturas-page')
            .then(m => m.AutofacturasPageComponent),
      },

      // Master only
      {
        path: 'settings',
        canActivate: [permissionGuard],
        data: { roles: ['Master'] },
        children: [
          { path: 'users',      component: UsersPageComponent },
          { path: 'commission', component: CommissionsPageComponent },
          // { path: 'rates',   component: RatesPageComponent },
        ],
      },

      // Todos los roles autenticados — perfil propio
      { path: 'settings/users/:id', component: UserDetailPageComponent },

      // Colaborador only — Apolo exclusivo. notBrandOwnerGuard: el admin de marca blanca
      // no gestiona esto a nivel individual, solo desde "Mis colaboradores".
      {
        path: 'settings/my-comercials',
        component: MyComercialsPage,
        canActivate: [featureGuard, permissionGuard, notBrandOwnerGuard],
        data: { feature: 'userDetail', roles: ['Colaborador', 'Colaborador - Referenciador'] },
      },
      {
        path: 'settings/sub-user-commissions',
        component: SubUserCommissionsPage,
        canActivate: [featureGuard, permissionGuard, notBrandOwnerGuard],
        data: { feature: 'userDetail', brandModule: 'commissions', roles: ['Colaborador', 'Colaborador - Referenciador', 'Master'] },
      },

      // Productos de la marca blanca (admin de la marca; vista «Marca blanca» del Master).
      {
        path: 'productos',
        canActivate: [brandOwnerGuard],
        loadComponent: () =>
          import('./pages/brand-products/brand-products-page').then(m => m.BrandProductsPage),
      },
      {
        path: 'productos/nuevo',
        canActivate: [brandOwnerGuard],
        loadComponent: () =>
          import('./pages/brand-product-new/brand-product-new-page').then(m => m.BrandProductNewPage),
      },

      // Aprobación de precios de marcas blancas (Administrador, solo Master).
      {
        path: 'precios-marcas',
        canActivate: [permissionGuard],
        data: { roles: ['Master'] },
        loadComponent: () =>
          import('./pages/brand-prices/brand-prices-page').then(m => m.BrandPricesPage),
      },

      // Admin de marca blanca only — gestiona los colaboradores de su propia marca
      {
        path: 'settings/my-collaborators',
        canActivate: [brandOwnerGuard],
        loadComponent: () =>
          import('./pages/my-brand-collaborators/my-brand-collaborators-page')
            .then(m => m.MyBrandCollaboratorsPage),
      },

      // Admin de marca blanca con el módulo habilitado, O colaborador sin marca al que Master
      // le generó su propia API key directo (ver apiIntegrationGuard).
      {
        path: 'settings/api-integration',
        canActivate: [apiIntegrationGuard],
        loadComponent: () =>
          import('./pages/api-integration/api-integration-page')
            .then(m => m.ApiIntegrationPage),
      },

      // Master only
      { path: 'support',   component: SupportPageComponent, canActivate: [featureGuard], data: { brandModule: 'support' } },
      { path: 'tariffs',   component: RatesPageComponent,   canActivate: [permissionGuard], data: { roles: ['Master'] } },
      {
        path: 'templates',
        canActivate: [permissionGuard],
        data: { roles: ['Master'] },
        loadComponent: () =>
          import('./pages/contract-templates/contract-templates-page')
            .then(m => m.ContractTemplatesPageComponent),
      },
      // Master only — revisión de la documentación de las altas antes de dar acceso al colaborador.
      {
        path: 'collaborator-reviews',
        canActivate: [permissionGuard],
        data: { roles: ['Master'] },
        loadComponent: () =>
          import('./pages/collaborator-reviews/collaborator-reviews-page')
            .then(m => m.CollaboratorReviewsPage),
      },
      {
        path: 'collaborator-reviews/:contractId',
        canActivate: [permissionGuard],
        data: { roles: ['Master'] },
        loadComponent: () =>
          import('./pages/collaborator-reviews/collaborator-review-detail/collaborator-review-detail-page')
            .then(m => m.CollaboratorReviewDetailPage),
      },
      // Master only — estado del contrato de cada colaborador, descargas y avisos de cambios.
      {
        path: 'collaborator-contracts',
        canActivate: [permissionGuard],
        data: { roles: ['Master'] },
        loadComponent: () =>
          import('./pages/collaborator-contracts/collaborator-contracts-page')
            .then(m => m.CollaboratorContractsPage),
      },

      // Master only — leads del comparador web (descargas del PDF en apoloenergies.es)
      {
        path: 'leads-web',
        canActivate: [permissionGuard],
        data: { roles: ['Master'] },
        loadComponent: () =>
          import('./pages/public-leads/public-leads-page')
            .then(m => m.PublicLeadsPage),
      },

      // Master only — Landings personalizadas
      {
        path: 'landings',
        canActivate: [permissionGuard],
        data: { roles: ['Master'] },
        loadComponent: () =>
          import('./pages/landings/landings-page')
            .then(m => m.LandingsPageComponent),
      },

      // Master only — Marcas blancas (partner)
      {
        path: 'brands',
        canActivate: [permissionGuard],
        data: { roles: ['Master'] },
        loadComponent: () =>
          import('./pages/brands/brands-page')
            .then(m => m.BrandsPageComponent),
      },
      {
        path: 'brands/:id',
        canActivate: [permissionGuard],
        data: { roles: ['Master'] },
        loadComponent: () =>
          import('./pages/brands/brand-edit-page')
            .then(m => m.BrandEditPageComponent),
      },

      // Master-only gas admin screens ('gas/...') + wizard "Alta Rápida" de gas.
      // Extraídos a gas-admin.routes.ts (mismo orden, guards y data).
      ...GAS_ADMIN_ROUTES,

      { path: 'forbidden', component: ForbiddenComponent },

      // Ítem "Colaborador" del sidebar (APOLO ENERGIES): el guard siempre cancela
      // la navegación y abre el modal de selección — ForbiddenComponent nunca
      // llega a renderizar, es solo el relleno formal que pide el tipo Route.
      { path: 'collaborator-scope', canActivate: [openCollaboratorDialogGuard], component: ForbiddenComponent },
    ],
  },
];
