import { inject } from '@angular/core';
import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { catchError, throwError } from 'rxjs';
import { MessageService } from 'primeng/api';

/**
 * En la vista "Ver como colaborador" el backend rechaza cualquier cambio con
 * 403 { code: 'VIEW_AS_READ_ONLY' }. Un solo aviso claro aquí, para que ninguna
 * pantalla tenga que tratarlo (la petición sigue fallando para quien la hizo).
 */
/** Varias peticiones rechazadas a la vez → un solo aviso. */
let lastNotice = 0;

export const viewAsReadOnlyInterceptor: HttpInterceptorFn = (req, next) => {
  const messages = inject(MessageService);
  return next(req).pipe(
    catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse && error.status === 403 && error.error?.code === 'VIEW_AS_READ_ONLY'
          && Date.now() - lastNotice > 3000) {
        lastNotice = Date.now();
        messages.add({
          severity: 'info',
          summary: 'Solo lectura',
          detail: 'Estás viendo el portal como un colaborador. Sal de la vista para hacer cambios.',
          life: 4000,
        });
      }
      return throwError(() => error);
    }),
  );
};
