import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs';
import { BrandModulesService } from '../services/brand-modules.service';

/**
 * Protege /dashboard/settings/api-integration: el admin de una marca blanca con el módulo
 * "apiIntegration" habilitado (ver brandOwnerGuard/featureGuard, que esta reemplaza), O un
 * colaborador sin marca al que Master le generó su propia API key directo (ver
 * CreateUserApiCredentialUseCase) — sin concepto de "módulo" de por medio para este último caso.
 */
export const apiIntegrationGuard: CanActivateFn = () => {
  const router       = inject(Router);
  const brandModules = inject(BrandModulesService);
  const forbidden     = router.createUrlTree(['/dashboard/forbidden']);

  return brandModules.ensureLoaded().pipe(
    map(() => {
      const ok = (brandModules.isBrandOwner() && brandModules.brandAllows('apiIntegration'))
        || (brandModules.brandId() === null && brandModules.hasApiCredential());
      return ok ? true : forbidden;
    }),
  );
};
