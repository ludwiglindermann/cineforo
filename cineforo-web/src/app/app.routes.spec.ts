import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from './app.routes';
import { entrarComo, prepararForo, textoDe } from './testing/api-falsa';

describe('Rutas de la aplicacion (con guards y carga diferida)', () => {
  let harness: RouterTestingHarness | undefined;

  beforeEach(() => (harness = undefined));

  /** Navega con el router real (un solo harness por prueba) y devuelve el texto y la URL final. */
  async function ir(url: string): Promise<{ texto: string; url: string }> {
    harness ??= await RouterTestingHarness.create();
    await harness.navigateByUrl(url);
    harness.detectChanges();
    return { texto: textoDe(harness.routeNativeElement!), url: TestBed.inject(Router).url };
  }

  it('cada ruta carga su pagina', async () => {
    const { foro } = await prepararForo({ rutas: routes });
    await entrarComo(foro, 'admin_cineforo');
    const casos: [string, string][] = [
      ['/', 'Temas recientes'], ['/recuperar', 'Recuperar contraseña'], ['/perfil', 'Mis temas'],
      ['/categoria/1', 'Estrenos'], ['/tema/1', '¿Qué película esperan más?'], ['/tema/1/editar', 'Editar tema'],
      ['/nuevo-tema', 'Publicar un tema'], ['/moderacion', 'Moderación'], ['/admin', 'Administración'],
      ['/acceso-denegado', 'Acceso restringido'], ['/no-existe', 'Esta escena no existe'],
    ];
    for (const [url, texto] of casos) {
      expect((await ir(url)).texto).withContext(url).toContain(texto);
    }
  });

  it('sin sesion, las rutas protegidas llevan al login', async () => {
    await prepararForo({ rutas: routes });
    const r = await ir('/perfil');
    expect(r.url).toBe('/login?volver=%2Fperfil');
    expect(r.texto).toContain('Iniciar sesión');
    expect((await ir('/registro')).texto).toContain('Crear cuenta');
  });

  it('un usuario comun no entra a moderacion; con sesion no vuelve al login', async () => {
    const { foro } = await prepararForo({ rutas: routes });
    await entrarComo(foro, 'juan_cinefilo');
    expect((await ir('/moderacion')).url).toBe('/acceso-denegado');
    expect((await ir('/login')).url).toBe('/');
  });
});
