import { Component, inject } from '@angular/core';
import { ForoFacade } from '../servicios/foro-facade.service';

@Component({
  selector: 'app-pie-pagina',
  template: `
    <footer class="border-top mt-5 py-4" style="border-color: var(--cf-borde) !important;">
      <div class="container">
        <div class="row g-3 align-items-center">
          <div class="col-12 col-md-6 text-center text-md-start">
            <img src="logo.svg" alt="" width="24" height="24" class="me-2">
            <span class="text-suave small">CineForo · Comunidad de cine, series y anime · DSY2205 Duoc UC</span>
          </div>
          <div class="col-12 col-md-6 text-center text-md-end">
            @switch (foro.modo()) {
              @case ('conectado') {
                <span class="badge rounded-pill text-bg-success" title="Los datos se leen y guardan en Oracle a través de usuarios-ms, foro-ms y moderacion-ms">
                  <i class="bi bi-hdd-network me-1"></i>Conectado a los microservicios
                </span>
              }
              @case ('sin-conexion') {
                <span class="badge rounded-pill text-bg-danger" title="Los microservicios no responden">
                  <i class="bi bi-wifi-off me-1"></i>Sin conexión con los microservicios
                </span>
              }
              @default {
                <span class="badge rounded-pill text-bg-secondary"><i class="bi bi-arrow-repeat me-1"></i>Conectando…</span>
              }
            }
            <button class="btn btn-link btn-sm text-suave" type="button" (click)="foro.sincronizar()">
              <i class="bi bi-arrow-repeat me-1"></i>Recargar datos desde el servidor
            </button>
          </div>
        </div>
      </div>
    </footer>
  `,
})
export class PiePagina {
  readonly foro = inject(ForoFacade);
}
