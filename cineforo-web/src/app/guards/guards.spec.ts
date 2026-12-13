import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, provideRouter, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { Usuario } from '../modelos/modelos';
import { AlmacenService } from '../servicios/almacen.service';
import { SesionService } from '../servicios/sesion.service';
import { authGuard, invitadoGuard, rolGuard } from './guards';

describe('Guards de rutas', () => {
  const estado = { url: '/perfil' } as RouterStateSnapshot;
  const ruta = {} as ActivatedRouteSnapshot;
  let sesion: SesionService;

  function entrar(rol: Usuario['rol']): void {
    const u: Usuario = { id: 1, nombreUsuario: 'x', email: 'x@x.cl', rol, activo: true, fechaRegistro: '' };
    TestBed.inject(AlmacenService).usuarios.set([u]);
    sesion.iniciar(u);
  }

  function ejecutar(guard: typeof authGuard): boolean | string {
    const r = TestBed.runInInjectionContext(() => guard(ruta, estado));
    return r instanceof UrlTree ? TestBed.inject(Router).serializeUrl(r) : (r as boolean);
  }

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection(), provideRouter([])] });
    sesion = TestBed.inject(SesionService);
  });

  it('authGuard envia al login (recordando la pagina) si no hay sesion', () => {
    expect(ejecutar(authGuard)).toBe('/login?volver=%2Fperfil');
    entrar('USUARIO');
    expect(ejecutar(authGuard)).toBeTrue();
  });

  it('rolGuard exige sesion y uno de los roles indicados', () => {
    const soloAdmin = rolGuard('ADMINISTRADOR');
    expect(ejecutar(soloAdmin)).toBe('/login?volver=%2Fperfil');
    entrar('MODERADOR');
    expect(ejecutar(soloAdmin)).toBe('/acceso-denegado');
    expect(ejecutar(rolGuard('MODERADOR', 'ADMINISTRADOR'))).toBeTrue();
    entrar('ADMINISTRADOR');
    expect(ejecutar(soloAdmin)).toBeTrue();
  });

  it('invitadoGuard saca al inicio a quien ya inicio sesion', () => {
    expect(ejecutar(invitadoGuard)).toBeTrue();
    entrar('USUARIO');
    expect(ejecutar(invitadoGuard)).toBe('/');
  });
});
