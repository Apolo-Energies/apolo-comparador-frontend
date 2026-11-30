import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs';
import { BrandModulesService } from '../services/brand-modules.service';

/**
 * Protege rutas que solo puede ver el admin de una marca blanca (el primer
 * usuario creado de esa marca, sin padre). `isBrandOwner` no viene en el JWT:
 * se resuelve fresco vía GET /user/{id} (BrandModulesService).
 * Si la comprobación falla → /dashboard/forbidden.
 */
export const brandOwnerGuard: CanActivateFn = () => {
  const router       = inject(Router);
  const brandModules = inject(BrandModulesService);
  const forbidden    = router.createUrlTree(['/dashboard/forbidden']);

  return brandModules.isBrandOwner$().pipe(map(ok => (ok ? true : forbidden)));
};

/**
 * Inverso de `brandOwnerGuard`: protege rutas que el admin de marca blanca NO debe
 * ver (p.ej. Comerciales/Comisiones, que son del colaborador individual, no del
 * dueño de la marca — él gestiona eso desde "Mis colaboradores").
 */
export const notBrandOwnerGuard: CanActivateFn = () => {
  const router       = inject(Router);
  const brandModules = inject(BrandModulesService);
  const forbidden    = router.createUrlTree(['/dashboard/forbidden']);

  return brandModules.isBrandOwner$().pipe(map(ok => (ok ? forbidden : true)));
};
