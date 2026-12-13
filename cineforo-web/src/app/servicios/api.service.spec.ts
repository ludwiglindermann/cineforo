import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ApiService, ErrorApi, SinConexion } from './api.service';

describe('ApiService (comunicacion con los 3 microservicios)', () => {
  let api: ApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(ApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  /** Llama al metodo, comprueba metodo HTTP, URL y cuerpo, y responde. */
  async function probar<T>(promesa: Promise<T>, metodo: string, url: string, cuerpo: unknown = null, respuesta: object | null = {}): Promise<T> {
    const req = http.expectOne(url);
    expect(req.request.method).toBe(metodo);
    if (cuerpo !== null) {
      expect(req.request.body).toEqual(cuerpo);
    }
    req.flush(respuesta);
    return promesa;
  }

  it('usuarios-ms: login, roles, usuarios, crear, actualizar y eliminar', async () => {
    const login = await probar(api.login('juan', 'x'), 'POST', '/api/auth/login', { usuario: 'juan', password: 'x' }, { mensaje: 'ok' });
    expect(login.mensaje).toBe('ok');
    await probar(api.roles(), 'GET', '/api/roles', null, []);
    await probar(api.usuarios(), 'GET', '/api/usuarios', null, []);
    await probar(api.crearUsuario({ nombreUsuario: 'a', email: 'b', password: 'c' }), 'POST', '/api/usuarios', { nombreUsuario: 'a', email: 'b', password: 'c' });
    await probar(api.actualizarUsuario(3, { activo: false }), 'PUT', '/api/usuarios/3', { activo: false });
    await probar(api.eliminarUsuario(3), 'DELETE', '/api/usuarios/3');
  });

  it('envia X-Usuario-Id solo cuando se indica el actor (recuperar contrasena)', async () => {
    const p = api.actualizarUsuario(3, { password: 'N' }, 3);
    const req = http.expectOne('/api/usuarios/3');
    expect(req.request.headers.get('X-Usuario-Id')).toBe('3');
    req.flush({});
    await p;
    const p2 = api.actualizarUsuario(3, { email: 'e' });
    const req2 = http.expectOne('/api/usuarios/3');
    expect(req2.request.headers.has('X-Usuario-Id')).toBeFalse();
    req2.flush({});
    await p2;
  });

  it('foro-ms: categorias', async () => {
    await probar(api.categorias(), 'GET', '/api/categorias', null, []);
    await probar(api.crearCategoria('N', 'D'), 'POST', '/api/categorias', { nombre: 'N', descripcion: 'D' });
    await probar(api.actualizarCategoria(2, 'N', 'D'), 'PUT', '/api/categorias/2', { nombre: 'N', descripcion: 'D' });
    await probar(api.eliminarCategoria(2), 'DELETE', '/api/categorias/2');
  });

  it('foro-ms: temas, incluidos los baneados', async () => {
    await probar(api.temas(), 'GET', '/api/temas', null, []);
    await probar(api.temasBaneados(), 'GET', '/api/temas/baneados', null, []);
    await probar(api.publicarTema('T', 'C', 1), 'POST', '/api/temas', { titulo: 'T', contenido: 'C', categoriaId: 1 });
    await probar(api.actualizarTema(4, 'T', 'C', 1), 'PUT', '/api/temas/4', { titulo: 'T', contenido: 'C', categoriaId: 1 });
    await probar(api.eliminarTema(4), 'DELETE', '/api/temas/4');
  });

  it('foro-ms: comentarios, incluidos los baneados', async () => {
    await probar(api.comentarios(4), 'GET', '/api/temas/4/comentarios', null, []);
    await probar(api.comentar(4, 'Hola'), 'POST', '/api/temas/4/comentarios', { contenido: 'Hola' });
    await probar(api.actualizarComentario(7, 'Editado'), 'PUT', '/api/comentarios/7', { contenido: 'Editado' });
    await probar(api.comentariosBaneados(), 'GET', '/api/comentarios/baneados', null, []);
    await probar(api.eliminarComentario(7), 'DELETE', '/api/comentarios/7');
  });

  it('moderacion-ms: sanciones', async () => {
    await probar(api.sanciones(), 'GET', '/api/sanciones', null, []);
    await probar(api.sancionar('TEMA', 5, 'Spam'), 'POST', '/api/sanciones', { tipoContenido: 'TEMA', contenidoId: 5, motivo: 'Spam' });
    await probar(api.revocarSancion(9), 'DELETE', '/api/sanciones/9');
  });

  describe('traduccion de errores', () => {
    it('convierte un error de negocio en ErrorApi con el mensaje del microservicio', async () => {
      const p = api.temas();
      http.expectOne('/api/temas').flush({ error: 'No autorizado' }, { status: 403, statusText: 'Forbidden' });
      await expectAsync(p).toBeRejectedWith(new ErrorApi(403, 'No autorizado'));
    });

    it('une los mensajes de validacion por campo (400)', async () => {
      const p = api.crearCategoria('', '');
      http.expectOne('/api/categorias').flush({ error: 'Validacion', campos: { nombre: 'Nombre obligatorio.', descripcion: 'Descripción obligatoria.' } }, { status: 400, statusText: 'Bad Request' });
      const e = await p.catch(err => err as ErrorApi);
      expect(e).toBeInstanceOf(ErrorApi);
      expect((e as ErrorApi).message).toBe('Nombre obligatorio. Descripción obligatoria.');
    });

    it('usa "Error <codigo>" si la respuesta no trae mensaje (respuesta inesperada)', async () => {
      const p = api.temas();
      http.expectOne('/api/temas').flush(null, { status: 500, statusText: 'Server Error' });
      await expectAsync(p).toBeRejectedWith(new ErrorApi(500, 'Error 500'));
    });

    it('trata como sin conexion: red caida, 502, 504 y 404 en texto (sin microservicio detras)', async () => {
      const casos: [number, string][] = [[502, 'Bad Gateway'], [504, 'Timeout'], [404, 'Cannot GET /api/temas']];
      for (const [status, cuerpo] of casos) {
        const p = api.temas();
        http.expectOne('/api/temas').flush(cuerpo, { status, statusText: 'x' });
        await expectAsync(p).toBeRejectedWithError(SinConexion);
      }
      const p = api.temas();
      http.expectOne('/api/temas').error(new ProgressEvent('error'), { status: 0 });
      await expectAsync(p).toBeRejectedWithError(SinConexion);
    });

    it('trata como sin conexion una respuesta 200 que no es JSON (HTML)', async () => {
      const p = api.temas();
      // HttpClient no puede leer el HTML como JSON y lo informa como error con status 200
      http.expectOne('/api/temas').error(new ProgressEvent('error'), { status: 200, statusText: 'OK' });
      await expectAsync(p).toBeRejectedWithError(SinConexion);
    });
  });
});
