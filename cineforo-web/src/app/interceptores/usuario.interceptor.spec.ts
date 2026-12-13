import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { AlmacenService } from '../servicios/almacen.service';
import { SesionService } from '../servicios/sesion.service';
import { usuarioInterceptor } from './usuario.interceptor';

describe('usuarioInterceptor (Chain of Responsibility)', () => {
  let http: HttpClient;
  let control: HttpTestingController;
  let sesion: SesionService;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), provideHttpClient(withInterceptors([usuarioInterceptor])), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpClient);
    control = TestBed.inject(HttpTestingController);
    sesion = TestBed.inject(SesionService);
    const u = { id: 7, nombreUsuario: 'x', email: 'x@x.cl', rol: 'USUARIO' as const, activo: true, fechaRegistro: '' };
    TestBed.inject(AlmacenService).usuarios.set([u]);
  });

  afterEach(() => control.verify());

  function enviar(url: string, headers?: Record<string, string>) {
    const p = firstValueFrom(http.get(url, { headers }));
    const req = control.expectOne(url);
    req.flush({});
    return { req, p };
  }

  it('no agrega el header si no hay sesion', async () => {
    const { req, p } = enviar('/api/temas');
    await p;
    expect(req.request.headers.has('X-Usuario-Id')).toBeFalse();
  });

  it('agrega X-Usuario-Id a las llamadas /api/ cuando hay sesion', async () => {
    sesion.iniciar(TestBed.inject(AlmacenService).usuarios()[0]);
    const { req, p } = enviar('/api/temas');
    await p;
    expect(req.request.headers.get('X-Usuario-Id')).toBe('7');
  });

  it('no toca otras URL ni reemplaza un header puesto a mano', async () => {
    sesion.iniciar(TestBed.inject(AlmacenService).usuarios()[0]);
    const externo = enviar('/assets/logo.json');
    await externo.p;
    expect(externo.req.request.headers.has('X-Usuario-Id')).toBeFalse();
    const manual = enviar('/api/usuarios/3', { 'X-Usuario-Id': '3' });
    await manual.p;
    expect(manual.req.request.headers.get('X-Usuario-Id')).toBe('3');
  });
});
