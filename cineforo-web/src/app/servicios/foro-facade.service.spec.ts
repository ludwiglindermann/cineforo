import { TestBed } from '@angular/core/testing';
import { CLAVE, entrarComo, prepararForo, ApiFalsa } from '../testing/api-falsa';
import { ErrorApi, SinConexion } from './api.service';
import { ForoFacade, MENSAJE_SIN_CONEXION } from './foro-facade.service';

describe('ForoFacade (patron Facade sobre los 3 microservicios)', () => {
  let foro: ForoFacade;
  let api: ApiFalsa;

  beforeEach(async () => {
    ({ foro, api } = await prepararForo());
  });

  describe('carga desde los microservicios', () => {
    it('carga usuarios, categorias, temas activos, comentarios y sanciones', () => {
      expect(foro.modo()).toBe('conectado');
      expect(foro.usuarios().length).toBe(6);
      expect(foro.categorias().length).toBe(5);
      expect(foro.temasActivos().length).toBe(9);           // el tema 10 esta baneado
      expect(foro.comentariosActivos().length).toBe(9);     // el comentario 10 esta baneado
      expect(foro.sanciones().length).toBe(3);
      expect(foro.estadisticas()).toEqual({ usuarios: 6, temas: 9, comentarios: 9 });
    });

    it('ordena temas y sanciones del mas reciente al mas antiguo', () => {
      expect(foro.temasActivos()[0].id).toBe(9);
      expect(foro.sanciones()[0].id).toBe(3);
    });

    it('nunca guarda contrasenas en los usuarios del FrontEnd', () => {
      foro.usuarios().forEach(u => expect(Object.keys(u)).not.toContain('password'));
      expect(JSON.stringify(localStorage)).not.toContain(CLAVE);
      expect(JSON.stringify(sessionStorage)).not.toContain(CLAVE);
    });

    it('asigna iconos a las categorias (y uno por defecto a las nuevas)', async () => {
      expect(foro.categoria(1)?.icono).toBe('bi-film');
      await entrarComo(foro, 'admin_cineforo');
      await foro.crearCategoria('Documentales', 'Cine documental y no ficción');
      expect(foro.categorias().at(-1)?.icono).toBe('bi-collection-play');
    });

    it('marca como spoiler los temas con "spoiler" en el titulo', () => {
      expect(foro.tema(9)?.spoiler).toBeTrue();
      expect(foro.tema(1)?.spoiler).toBeFalse();
    });

    it('queda "sin-conexion" si los microservicios no responden', async () => {
      api.caido = true;
      await foro.sincronizar();
      expect(foro.modo()).toBe('sin-conexion');
    });

    it('queda "sin-conexion" ante una respuesta inesperada del servidor (500)', async () => {
      api.falla.set('temas', new ErrorApi(500, 'Error interno'));
      await foro.sincronizar();
      expect(foro.modo()).toBe('sin-conexion');
    });

    it('no repite la carga si ya hay una en curso', async () => {
      api.llamadas.length = 0;
      await Promise.all([foro.sincronizar(), foro.sincronizar()]);
      expect(api.llamadas.filter(l => l === 'usuarios').length).toBe(1);
    });

    it('refrescar solo vuelve a cargar si paso el tiempo indicado', async () => {
      api.llamadas.length = 0;
      foro.refrescar(60);
      expect(api.llamadas).toEqual([]);
      foro.refrescar(-1);
      await foro.sincronizar();
      expect(api.llamadas).toContain('usuarios');
    });

    it('carga el contenido baneado al entrar como moderador y lo limpia al salir', async () => {
      expect(foro.temasBaneados()).toEqual([]);
      await entrarComo(foro, 'ana_moderadora');
      await foro.sincronizar();
      expect(foro.temasBaneados().map(t => t.id)).toEqual([10]);
      expect(foro.comentariosBaneados().map(c => c.id)).toEqual([10]);
      foro.cerrarSesion();
      expect(foro.temasBaneados()).toEqual([]);
      expect(foro.comentariosBaneados()).toEqual([]);
    });

    it('un usuario comun no recibe contenido baneado (foro-ms responde 403)', async () => {
      await entrarComo(foro, 'juan_cinefilo');
      await foro.sincronizar();
      expect(foro.temasBaneados()).toEqual([]);
    });
  });

  describe('consultas', () => {
    it('busca temas por texto sin importar tildes ni mayusculas', () => {
      expect(foro.buscarTemas({ texto: 'ANIMACION' }).map(t => t.id)).toEqual([6]);
      expect(foro.buscarTemas({ texto: 'reseña' }).length).toBe(2);
    });

    it('filtra temas por categoria y por autor', () => {
      expect(foro.buscarTemas({ categoriaId: 2 }).length).toBe(2);
      expect(foro.buscarTemas({ autorId: 3 }).length).toBe(3);
      expect(foro.buscarTemas({}).length).toBe(9);
    });

    it('lista comentarios de un tema en orden cronologico y los cuenta', () => {
      expect(foro.comentariosDe(2).map(c => c.id)).toEqual([1, 2]);
      expect(foro.contarComentarios(2)).toBe(2);
      expect(foro.contarTemas(1)).toBe(2);
    });

    it('muestra el nombre del autor o "usuario eliminado"', () => {
      expect(foro.nombreAutor(3)).toBe('juan_cinefilo');
      expect(foro.nombreAutor(99)).toBe('usuario eliminado');
    });

    it('detecta nombres y emails ocupados (excepto el propio)', () => {
      expect(foro.existeNombreUsuario('JUAN_CINEFILO')).toBeTrue();
      expect(foro.existeNombreUsuario('juan_cinefilo', 3)).toBeFalse();
      expect(foro.existeEmail(' juan@cineforo.cl ')).toBeTrue();
      expect(foro.existeEmail('nadie@cineforo.cl')).toBeFalse();
    });

    it('puedeGestionar: el autor, un moderador o un administrador', async () => {
      expect(foro.puedeGestionar(3)).toBeFalse();            // sin sesion
      await entrarComo(foro, 'juan_cinefilo');
      expect(foro.puedeGestionar(3)).toBeTrue();
      expect(foro.puedeGestionar(4)).toBeFalse();
      await entrarComo(foro, 'ana_moderadora');
      expect(foro.puedeGestionar(4)).toBeTrue();
    });
  });

  describe('sesion y cuenta', () => {
    it('inicia sesion con nombre de usuario o con email', async () => {
      const r = await foro.iniciarSesion('juan@cineforo.cl', CLAVE);
      expect(r.ok).toBeTrue();
      expect(r.mensaje).toContain('juan_cinefilo');
      expect(foro.sesion.usuario()?.id).toBe(3);
    });

    it('rechaza una contrasena incorrecta (401) con un mensaje claro', async () => {
      const r = await foro.iniciarSesion('juan_cinefilo', 'Otra2026!');
      expect(r).toEqual({ ok: false, mensaje: 'Usuario o contraseña incorrectos.' });
      expect(foro.sesion.conectado()).toBeFalse();
    });

    it('muestra el mensaje del microservicio para otros errores (cuenta desactivada)', async () => {
      api.usuariosBd[2].activo = false;
      const r = await foro.iniciarSesion('juan_cinefilo', CLAVE);
      expect(r.mensaje).toBe('La cuenta esta desactivada');
    });

    it('informa sin conexion si usuarios-ms no responde', async () => {
      api.caido = true;
      const r = await foro.iniciarSesion('juan_cinefilo', CLAVE);
      expect(r).toEqual({ ok: false, mensaje: MENSAJE_SIN_CONEXION });
      expect(foro.modo()).toBe('sin-conexion');
    });

    it('registra un usuario: la contrasena va solo a la API y el perfil extra al navegador', async () => {
      const r = await foro.registrar({ nombreUsuario: 'lucia_cine', email: 'Lucia@Correo.cl', password: 'Lucia2026!', fechaNacimiento: '2000-05-10', generoFavorito: 'Drama' });
      expect(r.ok).toBeTrue();
      expect(api.usuariosBd.at(-1)?.email).toBe('lucia@correo.cl');
      expect(foro.sesion.usuario()?.generoFavorito).toBe('Drama');
      expect(localStorage.getItem('cineforo-preferencias-v2')).not.toContain('Lucia2026!');
    });

    it('no registra nombres ni emails repetidos', async () => {
      const base = { password: 'Lucia2026!', fechaNacimiento: '2000-05-10', generoFavorito: 'Drama' };
      expect((await foro.registrar({ ...base, nombreUsuario: 'juan_cinefilo', email: 'x@x.cl' })).mensaje).toBe('Ese nombre de usuario ya está en uso.');
      expect((await foro.registrar({ ...base, nombreUsuario: 'nuevo_user', email: 'juan@cineforo.cl' })).mensaje).toBe('Ese email ya está registrado.');
    });

    it('muestra el conflicto (409) que informa usuarios-ms', async () => {
      api.falla.set('crearUsuario', new ErrorApi(409, 'El email ya existe'));
      const r = await foro.registrar({ nombreUsuario: 'otro_user', email: 'otro@correo.cl', password: 'Otro2026!', fechaNacimiento: '2000-01-01', generoFavorito: 'Drama' });
      expect(r).toEqual({ ok: false, mensaje: 'El email ya existe' });
    });

    it('simula el envio del codigo de recuperacion (6 digitos)', () => {
      const r = foro.solicitarRecuperacion('juan@cineforo.cl');
      expect(r.ok).toBeTrue();
      expect(r.dato).toMatch(/^\d{6}$/);
      expect(foro.solicitarRecuperacion('nadie@correo.cl').ok).toBeFalse();
    });

    it('restablece la contrasena en usuarios-ms', async () => {
      expect((await foro.restablecerPassword('juan@cineforo.cl', 'Nueva2026!')).ok).toBeTrue();
      expect((await foro.iniciarSesion('juan_cinefilo', 'Nueva2026!')).ok).toBeTrue();
      expect((await foro.restablecerPassword('nadie@correo.cl', 'Nueva2026!')).ok).toBeFalse();
    });

    it('actualiza el perfil (email en la API, bio y genero en el navegador)', async () => {
      expect((await foro.actualizarPerfil({ email: 'a@b.cl', bio: '', generoFavorito: '' })).mensaje).toBe('Debes iniciar sesión.');
      await entrarComo(foro, 'juan_cinefilo');
      expect((await foro.actualizarPerfil({ email: 'maria@cineforo.cl', bio: '', generoFavorito: '' })).mensaje).toBe('Ese email ya lo usa otra cuenta.');
      const r = await foro.actualizarPerfil({ email: 'juan.nuevo@cineforo.cl', bio: ' Fan del cine ', generoFavorito: 'Terror' });
      expect(r.ok).toBeTrue();
      expect(foro.sesion.usuario()).toEqual(jasmine.objectContaining({ email: 'juan.nuevo@cineforo.cl', bio: 'Fan del cine', generoFavorito: 'Terror' }));
    });

    it('cambia la contrasena solo si la actual es correcta', async () => {
      expect((await foro.cambiarPassword(CLAVE, 'Nueva2026!')).ok).toBeFalse();
      await entrarComo(foro, 'juan_cinefilo');
      expect((await foro.cambiarPassword('Mala2026!', 'Nueva2026!')).mensaje).toBe('La contraseña actual no es correcta.');
      expect((await foro.cambiarPassword(CLAVE, 'Nueva2026!')).mensaje).toBe('Contraseña actualizada.');
    });
  });

  describe('temas y comentarios', () => {
    const datos = { titulo: 'Mi tema nuevo', contenido: 'Contenido suficiente', categoriaId: 2, spoiler: true };

    it('exige sesion para publicar y comentar', async () => {
      expect((await foro.publicarTema(datos)).ok).toBeFalse();
      expect((await foro.comentar(1, 'Hola')).ok).toBeFalse();
    });

    it('publica un tema en foro-ms y guarda la marca de spoiler', async () => {
      await entrarComo(foro, 'juan_cinefilo');
      const r = await foro.publicarTema(datos);
      expect(r.ok).toBeTrue();
      expect(foro.tema(r.dato!.id)).toEqual(jasmine.objectContaining({ titulo: 'Mi tema nuevo', autorId: 3, spoiler: true }));
    });

    it('edita un tema propio y rechaza editar uno ajeno', async () => {
      await entrarComo(foro, 'juan_cinefilo');
      const r = await foro.editarTema(1, { ...datos, titulo: 'Título editado', spoiler: false });
      expect(r.ok).toBeTrue();
      expect(foro.tema(1)?.titulo).toBe('Título editado');
      expect(api.temasBd[0].titulo).toBe('Título editado');
      expect((await foro.editarTema(3, datos)).mensaje).toBe('No tienes permiso para editar este tema.');
      expect((await foro.editarTema(999, datos)).ok).toBeFalse();
    });

    it('un moderador puede editar el tema de otro usuario', async () => {
      await entrarComo(foro, 'ana_moderadora');
      expect((await foro.editarTema(3, datos)).ok).toBeTrue();
    });

    it('elimina un tema propio junto con sus comentarios', async () => {
      await entrarComo(foro, 'juan_cinefilo');
      expect((await foro.eliminarTema(2)).mensaje).toBe('No tienes permiso para eliminar este tema.');
      expect((await foro.eliminarTema(1)).ok).toBeTrue();
      expect(foro.tema(1)).toBeUndefined();
      await entrarComo(foro, 'maria_series');
      expect((await foro.eliminarTema(3)).ok).toBeTrue();
      expect(foro.comentariosDe(3)).toEqual([]);
    });

    it('comenta, edita y elimina un comentario', async () => {
      await entrarComo(foro, 'juan_cinefilo');
      expect((await foro.comentar(1, '  Buen tema  ')).ok).toBeTrue();
      const nuevo = foro.comentariosDe(1)[0];
      expect(nuevo.contenido).toBe('Buen tema');
      expect((await foro.editarComentario(nuevo.id, 'Editado')).ok).toBeTrue();
      expect(foro.comentariosDe(1)[0].contenido).toBe('Editado');
      expect((await foro.eliminarComentario(nuevo.id)).ok).toBeTrue();
      expect(foro.comentariosDe(1)).toEqual([]);
    });

    it('no permite editar ni eliminar comentarios ajenos', async () => {
      await entrarComo(foro, 'juan_cinefilo');
      expect((await foro.editarComentario(2, 'x')).mensaje).toBe('No tienes permiso para editar este comentario.');
      expect((await foro.eliminarComentario(2)).mensaje).toBe('No tienes permiso para eliminar este comentario.');
    });

    it('si foro-ms no responde, no cambia nada en pantalla', async () => {
      await entrarComo(foro, 'juan_cinefilo');
      api.caido = true;
      const r = await foro.editarTema(1, datos);
      expect(r.mensaje).toBe(MENSAJE_SIN_CONEXION);
      expect(foro.tema(1)?.titulo).toBe('¿Qué película esperan más?');
    });

    it('muestra el error 404 si el contenido ya no existe en el servidor', async () => {
      await entrarComo(foro, 'juan_cinefilo');
      api.temasBd = api.temasBd.filter(t => t.id !== 1);
      expect((await foro.eliminarTema(1)).mensaje).toContain('No se encontro');
    });
  });

  describe('moderacion', () => {
    it('solo moderadores y administradores banean o restauran', async () => {
      await entrarComo(foro, 'juan_cinefilo');
      expect((await foro.banear('TEMA', 1, 'Spam')).ok).toBeFalse();
      expect((await foro.restaurar('TEMA', 10)).ok).toBeFalse();
    });

    it('banea un tema: crea la sancion y lo mueve a baneados', async () => {
      await entrarComo(foro, 'ana_moderadora');
      const r = await foro.banear('TEMA', 1, ' Spam ');
      expect(r.mensaje).toBe('Tema baneado.');
      expect(foro.tema(1)).toBeUndefined();
      expect(foro.temasBaneados().some(t => t.id === 1)).toBeTrue();
      expect(foro.sanciones()[0]).toEqual(jasmine.objectContaining({ contenidoId: 1, motivo: 'Spam', vigente: true }));
    });

    it('banea y restaura un comentario; la sancion queda en el historial como revocada', async () => {
      await entrarComo(foro, 'ana_moderadora');
      await foro.sincronizar();
      expect((await foro.banear('COMENTARIO', 1, 'Ofensivo')).mensaje).toBe('Comentario baneado.');
      expect(foro.comentariosDe(2).map(c => c.id)).toEqual([2]);
      const r = await foro.restaurar('COMENTARIO', 1);
      expect(r.mensaje).toBe('Contenido restaurado.');
      expect(foro.comentariosDe(2).map(c => c.id)).toEqual([1, 2]);
      const historial = foro.sanciones().filter(s => s.tipoContenido === 'COMENTARIO' && s.contenidoId === 1);
      expect(historial.length).toBe(1);
      expect(historial[0].vigente).toBeFalse();
    });

    it('una recarga que estaba en curso no pisa una restauracion recien hecha', async () => {
      await entrarComo(foro, 'ana_moderadora');
      await foro.sincronizar();
      await foro.banear('COMENTARIO', 1, 'Ofensivo');
      const recarga = foro.sincronizar();                 // p. ej. al cambiar de pagina
      expect((await foro.restaurar('COMENTARIO', 1)).ok).toBeTrue();
      await recarga;
      const sancion = foro.sanciones().find(x => x.tipoContenido === 'COMENTARIO' && x.contenidoId === 1);
      expect(sancion?.vigente).toBeFalse();
      expect(foro.comentariosDe(2).map(c => c.id)).toContain(1);
      expect(foro.comentariosBaneados().some(c => c.id === 1)).toBeFalse();
    });

    it('restaura un tema baneado', async () => {
      await entrarComo(foro, 'admin_cineforo');
      await foro.sincronizar();
      expect((await foro.restaurar('TEMA', 10)).ok).toBeTrue();
      expect(foro.tema(10)).toBeDefined();
      expect(foro.temasBaneados()).toEqual([]);
    });

    it('no restaura contenido sin sancion vigente', async () => {
      await entrarComo(foro, 'ana_moderadora');
      expect((await foro.restaurar('COMENTARIO', 3)).mensaje).toBe('No se encontró la sanción vigente de este contenido.');
    });

    it('muestra el conflicto (409) si el contenido ya estaba sancionado', async () => {
      await entrarComo(foro, 'ana_moderadora');
      api.falla.set('sancionar', new ErrorApi(409, 'El contenido ya tiene una sancion vigente'));
      expect((await foro.banear('TEMA', 1, 'Spam')).mensaje).toBe('El contenido ya tiene una sancion vigente');
      expect(foro.tema(1)).toBeDefined();
    });
  });

  describe('administracion', () => {
    beforeEach(async () => entrarComo(foro, 'admin_cineforo'));

    it('cambia el rol de un usuario en usuarios-ms', async () => {
      expect((await foro.cambiarRol(3, 'MODERADOR')).mensaje).toBe('Rol actualizado.');
      expect(foro.usuarios().find(u => u.id === 3)?.rol).toBe('MODERADOR');
    });

    it('activa y desactiva cuentas', async () => {
      expect((await foro.alternarActivo(3)).ok).toBeTrue();
      expect(foro.usuarios().find(u => u.id === 3)?.activo).toBeFalse();
      await foro.alternarActivo(3);
      expect(foro.usuarios().find(u => u.id === 3)?.activo).toBeTrue();
    });

    it('elimina un usuario', async () => {
      expect((await foro.eliminarUsuario(6)).mensaje).toBe('Usuario eliminado.');
      expect(foro.usuarios().length).toBe(5);
      expect(api.usuariosBd.length).toBe(5);
    });

    it('no permite acciones sobre la propia cuenta ni sobre usuarios inexistentes', async () => {
      expect((await foro.cambiarRol(1, 'USUARIO')).mensaje).toBe('No puedes cambiar tu propio rol.');
      expect((await foro.alternarActivo(1)).mensaje).toBe('No puedes desactivar tu propia cuenta.');
      expect((await foro.eliminarUsuario(1)).mensaje).toBe('No puedes eliminar tu propia cuenta.');
      expect((await foro.eliminarUsuario(99)).mensaje).toBe('El usuario no existe.');
    });

    it('un moderador no puede gestionar usuarios ni categorias', async () => {
      await entrarComo(foro, 'ana_moderadora');
      expect((await foro.eliminarUsuario(3)).mensaje).toBe('Solo un administrador puede gestionar usuarios.');
      expect((await foro.crearCategoria('Nueva', 'Descripción larga')).ok).toBeFalse();
      expect((await foro.editarCategoria(1, 'Nueva', 'Descripción larga')).ok).toBeFalse();
      expect((await foro.eliminarCategoria(1)).ok).toBeFalse();
    });

    it('crea, edita y elimina categorias', async () => {
      expect((await foro.crearCategoria('estrenos', 'Repetida')).mensaje).toBe('Ya existe una categoría con ese nombre.');
      expect((await foro.crearCategoria('Documentales', 'Cine documental')).ok).toBeTrue();
      const id = foro.categorias().at(-1)!.id;
      expect((await foro.editarCategoria(id, 'Series', 'x')).mensaje).toBe('Ya existe una categoría con ese nombre.');
      expect((await foro.editarCategoria(id, 'Documentales y más', 'Nueva descripción')).mensaje).toBe('Categoría actualizada.');
      expect(foro.categoria(id)?.nombre).toBe('Documentales y más');
      expect((await foro.eliminarCategoria(id)).mensaje).toBe('Categoría eliminada.');
    });

    it('no elimina categorias que tienen temas', async () => {
      expect((await foro.eliminarCategoria(1)).mensaje).toBe('No se puede eliminar una categoría que tiene temas.');
    });

    it('trata un error que no es de la API como sin conexion', async () => {
      api.falla.set('actualizarUsuario', new SinConexion('caido'));
      expect((await foro.cambiarRol(3, 'MODERADOR')).mensaje).toBe(MENSAJE_SIN_CONEXION);
    });
  });

  it('es un singleton: toda la app comparte la misma instancia', () => {
    expect(TestBed.inject(ForoFacade)).toBe(foro);
  });
});
