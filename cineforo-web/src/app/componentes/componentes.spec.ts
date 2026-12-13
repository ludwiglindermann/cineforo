import { Component, provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl } from '@angular/forms';
import { Router } from '@angular/router';
import { App } from '../app';
import { boton, entrarComo, prepararForo, refrescar, textoDe } from '../testing/api-falsa';
import { BarraNavegacion } from './barra-navegacion';
import { CampoError } from './campo-error';
import { PiePagina } from './pie-pagina';
import { ReglasPassword } from './reglas-password';
import { TarjetaTema } from './tarjeta-tema';

describe('CampoError', () => {
  @Component({
    imports: [CampoError],
    template: `<app-campo-error [control]="control()" etiqueta="El nombre" mensajePatron="Formato malo" />`,
  })
  class Anfitrion {
    readonly control = signal<FormControl | null>(null);
  }

  function mostrar(errores: Record<string, unknown> | null, tocado = true): string {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    const f = TestBed.createComponent(Anfitrion);
    const control = new FormControl('');
    control.setErrors(errores);
    if (tocado) {
      control.markAsTouched();
    }
    f.componentInstance.control.set(control);
    f.detectChanges();
    return textoDe(f.nativeElement);
  }

  it('no muestra nada si no hay control o si el campo no fue tocado', () => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    const f = TestBed.createComponent(CampoError);
    f.detectChanges();
    expect(f.componentInstance.mensajes()).toEqual([]);
    TestBed.resetTestingModule();
    expect(mostrar({ required: true }, false)).toBe('');
  });

  it('traduce cada error de validacion a un mensaje en espanol', () => {
    const casos: [Record<string, unknown>, string][] = [
      [{ required: true }, 'El nombre es obligatorio.'],
      [{ requiredTrue: true }, 'Debes aceptar para continuar.'],
      [{ email: true }, 'Ingresa un email válido'],
      [{ minlength: { requiredLength: 3 } }, 'al menos 3 caracteres'],
      [{ maxlength: { requiredLength: 20 } }, 'superar los 20 caracteres'],
      [{ pattern: true }, 'Formato malo'],
      [{ min: true }, 'Debes seleccionar una opción.'],
      [{ soloEspacios: true }, 'solo espacios'],
      [{ edadMinima: { requerida: 13 } }, 'al menos 13 años'],
      [{ fechaFutura: true }, 'no puede ser futura'],
      [{ fechaInvalida: true }, 'no es válida'],
      [{ nombreOcupado: true }, 'ya está en uso'],
      [{ emailOcupado: true }, 'ya está registrado'],
      [{ emailNoExiste: true }, 'No hay ninguna cuenta'],
      [{ passwordDebil: ['minimo'] }, 'requisitos de seguridad'],
      [{ codigoIncorrecto: true }, 'no coincide'],
    ];
    for (const [error, texto] of casos) {
      TestBed.resetTestingModule();
      expect(mostrar(error)).toContain(texto);
    }
  });
});

describe('ReglasPassword', () => {
  it('marca en verde las reglas que se cumplen', () => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    const f = TestBed.createComponent(ReglasPassword);
    f.componentRef.setInput('valor', 'abc');
    f.detectChanges();
    expect(f.nativeElement.querySelectorAll('.regla-ok').length).toBe(3);      // maximo, minuscula, sin espacios
    f.componentRef.setInput('valor', 'Cine2026!');
    f.detectChanges();
    expect(f.nativeElement.querySelectorAll('.regla-ok').length).toBe(7);
  });
});

describe('TarjetaTema', () => {
  it('muestra titulo, categoria, aviso de spoiler y un resumen corto', async () => {
    const { foro } = await prepararForo();
    const f = TestBed.createComponent(TarjetaTema);
    f.componentRef.setInput('tema', { ...foro.tema(9)!, contenido: 'x'.repeat(200) });
    f.detectChanges();
    const texto = textoDe(f.nativeElement);
    expect(texto).toContain('El final de Interstellar');
    expect(texto).toContain('Spoiler');
    expect(f.componentInstance.categoria()?.nombre).toBe('Teorías y Spoilers');
    expect(f.componentInstance.resumen().length).toBe(120);
    f.componentRef.setInput('tema', foro.tema(1)!);
    f.detectChanges();
    expect(f.componentInstance.resumen()).toBe(foro.tema(1)!.contenido);
  });
});

describe('BarraNavegacion', () => {
  it('muestra las opciones segun el rol y cierra la sesion', async () => {
    const { foro } = await prepararForo();
    const f = TestBed.createComponent(BarraNavegacion);
    f.detectChanges();
    expect(textoDe(f.nativeElement)).toContain('Iniciar sesión');
    expect(textoDe(f.nativeElement)).toContain('Estrenos');

    await entrarComo(foro, 'admin_cineforo');
    await refrescar(f);
    const texto = textoDe(f.nativeElement);
    expect(texto).toContain('Nuevo tema');
    expect(texto).toContain('Moderación');
    expect(texto).toContain('Administración');

    const navegar = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    boton(f.nativeElement, 'Cerrar sesión').click();
    expect(foro.sesion.conectado()).toBeFalse();
    expect(navegar).toHaveBeenCalledWith(['/']);
  });

  it('un usuario comun no ve moderacion ni administracion', async () => {
    const { foro } = await prepararForo();
    await entrarComo(foro, 'juan_cinefilo');
    const f = TestBed.createComponent(BarraNavegacion);
    f.detectChanges();
    expect(textoDe(f.nativeElement)).not.toContain('Moderación');
    expect(textoDe(f.nativeElement)).not.toContain('Administración');
  });
});

describe('PiePagina (estado de la conexion)', () => {
  it('muestra si hay conexion con los microservicios y permite recargar', async () => {
    const { foro, api } = await prepararForo();
    const f = TestBed.createComponent(PiePagina);
    f.detectChanges();
    expect(textoDe(f.nativeElement)).toContain('Conectado a los microservicios');

    api.caido = true;
    boton(f.nativeElement, 'Recargar datos').click();
    await foro.sincronizar();
    await refrescar(f);
    expect(textoDe(f.nativeElement)).toContain('Sin conexión con los microservicios');

    foro.modo.set('conectando');
    await refrescar(f);
    expect(textoDe(f.nativeElement)).toContain('Conectando');
  });
});

describe('App (raiz)', () => {
  it('arma la pagina y refresca los datos al navegar', async () => {
    const { foro } = await prepararForo({ rutas: [{ path: '**', component: PiePagina }] });
    const refrescarDatos = spyOn(foro, 'refrescar');
    const f = TestBed.createComponent(App);
    f.detectChanges();
    await TestBed.inject(Router).navigateByUrl('/cualquier-pagina');
    expect(refrescarDatos).toHaveBeenCalled();
    expect(f.nativeElement.querySelector('app-barra-navegacion')).not.toBeNull();
  });
});

