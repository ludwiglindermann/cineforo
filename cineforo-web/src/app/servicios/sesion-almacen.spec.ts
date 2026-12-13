import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Usuario } from '../modelos/modelos';
import { AlmacenService } from './almacen.service';
import { SesionService } from './sesion.service';

const juan: Usuario = { id: 3, nombreUsuario: 'juan', email: 'j@c.cl', rol: 'USUARIO', activo: true, fechaRegistro: '2026-11-02' };
const ana: Usuario = { ...juan, id: 2, nombreUsuario: 'ana', rol: 'MODERADOR' };
const admin: Usuario = { ...juan, id: 1, nombreUsuario: 'admin', rol: 'ADMINISTRADOR' };

function crear(): { almacen: AlmacenService; sesion: SesionService } {
  TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
  return { almacen: TestBed.inject(AlmacenService), sesion: TestBed.inject(SesionService) };
}

describe('AlmacenService (Singleton con arreglos en memoria)', () => {
  beforeEach(() => localStorage.clear());

  it('parte con las listas vacias: los datos vienen de los microservicios', () => {
    const { almacen } = crear();
    expect(almacen.usuarios()).toEqual([]);
    expect(almacen.temas()).toEqual([]);
  });

  it('guarda y combina el perfil extra de cada usuario', () => {
    const { almacen } = crear();
    expect(almacen.perfilDe(3)).toEqual({});
    almacen.guardarPerfil(3, { bio: 'Hola' });
    almacen.guardarPerfil(3, { generoFavorito: 'Drama' });
    expect(almacen.perfilDe(3)).toEqual({ bio: 'Hola', generoFavorito: 'Drama' });
  });

  it('marca y desmarca temas como spoiler', () => {
    const { almacen } = crear();
    almacen.marcarSpoiler(5, true);
    expect(almacen.esSpoiler(5)).toBeTrue();
    almacen.marcarSpoiler(5, false);
    expect(almacen.esSpoiler(5)).toBeFalse();
  });

  it('recupera las preferencias guardadas al recargar la pagina', () => {
    localStorage.setItem('cineforo-preferencias-v2', JSON.stringify({ perfiles: { 3: { bio: 'Guardada' } }, spoilers: [7] }));
    const { almacen } = crear();
    expect(almacen.perfilDe(3).bio).toBe('Guardada');
    expect(almacen.esSpoiler(7)).toBeTrue();
  });

  it('ignora preferencias corruptas o incompletas', () => {
    localStorage.setItem('cineforo-preferencias-v2', '{corrupto');
    expect(crear().almacen.perfilDe(1)).toEqual({});
    TestBed.resetTestingModule();
    localStorage.setItem('cineforo-preferencias-v2', '{}');
    expect(crear().almacen.esSpoiler(1)).toBeFalse();
  });

  it('borra los datos que guardaba la version anterior (con contrasenas)', () => {
    localStorage.setItem('cineforo-datos-v1', JSON.stringify({ usuarios: [{ id: 1, password: 'Cine2026!' }] }));
    crear();
    expect(localStorage.getItem('cineforo-datos-v1')).toBeNull();
  });

  it('sigue funcionando si el navegador no permite usar localStorage', () => {
    const { almacen } = crear();
    spyOn(localStorage, 'setItem').and.throwError('QuotaExceededError');
    expect(() => almacen.marcarSpoiler(1, true)).not.toThrow();
    expect(almacen.esSpoiler(1)).toBeTrue();
  });
});

describe('SesionService', () => {
  beforeEach(() => sessionStorage.clear());

  it('sin sesion: no conectado y sin rol', () => {
    const { sesion } = crear();
    expect(sesion.conectado()).toBeFalse();
    expect(sesion.rol()).toBeNull();
    expect(sesion.tieneRol(['USUARIO'])).toBeFalse();
  });

  it('inicia sesion guardando solo el ID en sessionStorage', () => {
    const { almacen, sesion } = crear();
    almacen.usuarios.set([juan]);
    sesion.iniciar(juan);
    expect(sesion.usuario()?.nombreUsuario).toBe('juan');
    expect(sessionStorage.getItem('cineforo-sesion')).toBe('3');
    sesion.cerrar();
    expect(sessionStorage.getItem('cineforo-sesion')).toBeNull();
    expect(sesion.conectado()).toBeFalse();
  });

  it('calcula los permisos segun el rol', () => {
    const { almacen, sesion } = crear();
    almacen.usuarios.set([juan, ana, admin]);
    sesion.iniciar(juan);
    expect([sesion.puedeModerar(), sesion.esAdministrador()]).toEqual([false, false]);
    sesion.iniciar(ana);
    expect([sesion.puedeModerar(), sesion.esAdministrador()]).toEqual([true, false]);
    sesion.iniciar(admin);
    expect([sesion.puedeModerar(), sesion.esAdministrador()]).toEqual([true, true]);
    expect(sesion.tieneRol(['MODERADOR', 'ADMINISTRADOR'])).toBeTrue();
  });

  it('recupera la sesion de la pestana y la pierde si la cuenta se desactiva', () => {
    sessionStorage.setItem('cineforo-sesion', '3');
    const { almacen, sesion } = crear();
    almacen.usuarios.set([juan]);
    expect(sesion.conectado()).toBeTrue();
    almacen.usuarios.set([{ ...juan, activo: false }]);
    expect(sesion.conectado()).toBeFalse();
  });

  it('funciona aunque sessionStorage no este disponible', () => {
    spyOn(sessionStorage, 'getItem').and.throwError('bloqueado');
    spyOn(sessionStorage, 'setItem').and.throwError('bloqueado');
    const { almacen, sesion } = crear();
    almacen.usuarios.set([juan]);
    expect(() => sesion.iniciar(juan)).not.toThrow();
    expect(sesion.conectado()).toBeTrue();
  });
});
