import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { ApplicationConfig, inject, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding, withInMemoryScrolling } from '@angular/router';
import { routes } from './app.routes';
import { usuarioInterceptor } from './interceptores/usuario.interceptor';
import { ForoFacade } from './servicios/foro-facade.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // withComponentInputBinding: los parametros de la ruta (:id) llegan como input() al componente
    provideRouter(routes, withComponentInputBinding(), withInMemoryScrolling({ scrollPositionRestoration: 'top' })),
    // Cliente HTTP para los microservicios; el interceptor agrega X-Usuario-Id
    provideHttpClient(withFetch(), withInterceptors([usuarioInterceptor])),
    // Antes de mostrar la primera pagina se cargan los datos desde los 3 microservicios (Oracle)
    provideAppInitializer(() => inject(ForoFacade).sincronizar()),
  ],
};
