import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { ICONO_POR_DEFECTO, ICONOS_CATEGORIA } from '../datos/datos-iniciales';
import {
  Categoria, Comentario, NombreRol, Resultado, Sancion, Tema, TipoContenido, Usuario,
} from '../modelos/modelos';
import { AlmacenService } from './almacen.service';
import { ApiService, CategoriaApi, ComentarioApi, ErrorApi, SancionApi, TemaApi, UsuarioApi } from './api.service';
import { SesionService } from './sesion.service';

export const MENSAJE_SIN_CONEXION =
  'No se pudo conectar con los microservicios. Revisa que usuarios-ms, foro-ms y moderacion-ms esten encendidos.';

/**
 * PATRON DE DISENO: FACADE (estructural).
 *
 * Es la unica puerta de entrada que usan las paginas. Oculta la comunicacion con los
 * 3 microservicios (ApiService), el almacenamiento en arreglos de Angular (AlmacenService)
 * y la sesion (SesionService), y concentra las reglas de permisos por rol:
 *  - USUARIO: publica, comenta, y edita o elimina solo su propio contenido.
 *  - MODERADOR: ademas banea y restaura temas o comentarios, y edita o elimina cualquier contenido.
 *  - ADMINISTRADOR: ademas gestiona usuarios (rol, estado, eliminacion) y categorias.
 *
 * Fuente de los datos: SIEMPRE los microservicios (Oracle Cloud). Cada operacion se envia al
 * microservicio que corresponde y, con su respuesta, se actualizan los arreglos de Angular.
 * Si los microservicios no responden, la operacion se informa como error: no se inventan datos
 * ni se guardan cambios locales que despues se pierdan.
 */
@Injectable({ providedIn: 'root' })
export class ForoFacade {

  private readonly almacen = inject(AlmacenService);
  private readonly api = inject(ApiService);
  readonly sesion = inject(SesionService);

  /** Estado de la conexion con los microservicios. */
  readonly modo = signal<'conectando' | 'conectado' | 'sin-conexion'>('conectando');
  private readonly rolesId = new Map<NombreRol, number>([['USUARIO', 1], ['MODERADOR', 2], ['ADMINISTRADOR', 3]]);
  private sincronizando: Promise<void> | null = null;
  private ultimaSincronizacion = 0;
  /** Cuenta los cambios confirmados por los microservicios (sirve para descartar recargas desactualizadas). */
  private cambios = 0;

  constructor() {
    // La primera carga la inicia app.config.ts (provideAppInitializer), fuera del constructor.
    // Al iniciar sesion como MODERADOR o ADMINISTRADOR se carga tambien el contenido baneado
    effect(() => {
      if (this.sesion.puedeModerar()) {
        void this.cargarBaneados();
      }
    });
  }

  // ===================== Lecturas (arreglos de Angular) =====================
  readonly categorias = this.almacen.categorias.asReadonly();
  readonly usuarios = this.almacen.usuarios.asReadonly();
  readonly temasBaneados = this.almacen.temasBaneados.asReadonly();
  readonly comentariosBaneados = this.almacen.comentariosBaneados.asReadonly();
  readonly sanciones = computed(() =>
    [...this.almacen.sanciones()].sort((a, b) => b.fecha.localeCompare(a.fecha)));

  readonly temasActivos = computed(() =>
    [...this.almacen.temas()].sort((a, b) => b.fecha.localeCompare(a.fecha)));

  readonly comentariosActivos = computed(() =>
    [...this.almacen.comentarios()].sort((a, b) => b.fecha.localeCompare(a.fecha)));

  readonly estadisticas = computed(() => ({
    usuarios: this.almacen.usuarios().length,
    temas: this.almacen.temas().length,
    comentarios: this.almacen.comentarios().length,
  }));

  categoria(id: number): Categoria | undefined {
    return this.almacen.categorias().find(c => c.id === id);
  }

  buscarTemas(filtro: { categoriaId?: number; texto?: string; autorId?: number }): Tema[] {
    const texto = normalizar(filtro.texto ?? '');
    return this.temasActivos().filter(t =>
      (filtro.categoriaId === undefined || t.categoriaId === filtro.categoriaId) &&
      (filtro.autorId === undefined || t.autorId === filtro.autorId) &&
      (texto === '' || normalizar(`${t.titulo} ${t.contenido}`).includes(texto)));
  }

  tema(id: number): Tema | undefined {
    return this.almacen.temas().find(t => t.id === id);
  }

  comentariosDe(temaId: number): Comentario[] {
    return this.almacen.comentarios()
      .filter(c => c.temaId === temaId)
      .sort((a, b) => a.fecha.localeCompare(b.fecha));
  }

  contarComentarios(temaId: number): number {
    return this.almacen.comentarios().filter(c => c.temaId === temaId).length;
  }

  contarTemas(categoriaId: number): number {
    return this.almacen.temas().filter(t => t.categoriaId === categoriaId).length;
  }

  nombreAutor(id: number): string {
    return this.almacen.usuarios().find(u => u.id === id)?.nombreUsuario ?? 'usuario eliminado';
  }

  existeNombreUsuario(nombre: string, excepto?: number): boolean {
    return this.almacen.usuarios().some(u => u.nombreUsuario.toLowerCase() === nombre.trim().toLowerCase() && u.id !== excepto);
  }

  existeEmail(email: string, excepto?: number): boolean {
    return this.almacen.usuarios().some(u => u.email.toLowerCase() === email.trim().toLowerCase() && u.id !== excepto);
  }

  /** El autor del contenido, un MODERADOR o un ADMINISTRADOR pueden editarlo o eliminarlo. */
  puedeGestionar(autorId: number): boolean {
    const u = this.sesion.usuario();
    return u !== null && (u.id === autorId || this.sesion.puedeModerar());
  }

  // ===================== Carga desde los microservicios =====================
  /** Carga roles, usuarios, categorias, temas, comentarios y sanciones desde los 3 microservicios. */
  sincronizar(): Promise<void> {
    this.sincronizando ??= this.cargarDesdeMicroservicios().finally(() => {
      this.sincronizando = null;
      this.ultimaSincronizacion = Date.now();
    });
    return this.sincronizando;
  }

  /** Vuelve a cargar si pasaron mas de 'segundos' desde la ultima vez (se llama al navegar). */
  refrescar(segundos = 10): void {
    if (Date.now() - this.ultimaSincronizacion > segundos * 1000) {
      void this.sincronizar();
    }
  }

  private async cargarDesdeMicroservicios(): Promise<void> {
    const cambiosAlEmpezar = this.cambios;
    try {
      const [roles, usuarios, categorias, temas, sanciones] = await Promise.all([
        this.api.roles(), this.api.usuarios(), this.api.categorias(), this.api.temas(), this.api.sanciones(),
      ]);
      const comentariosPorTema = await Promise.all(temas.map(t => this.api.comentarios(t.id)));
      if (this.cambios !== cambiosAlEmpezar) {
        // Mientras se leia, se confirmo un cambio (p. ej. restaurar): estos datos ya estan viejos, se lee de nuevo
        return this.cargarDesdeMicroservicios();
      }
      roles.forEach(r => this.rolesId.set(r.nombre, r.id));
      this.almacen.usuarios.set(usuarios.map(u => this.aUsuario(u)));
      this.almacen.categorias.set(categorias.map(c => this.aCategoria(c)));
      this.almacen.temas.set(temas.map(t => this.aTema(t)));
      this.almacen.comentarios.set(comentariosPorTema.flat().map(c => this.aComentario(c)));
      this.almacen.sanciones.set(sanciones.map(s => this.aSancion(s)));
      this.modo.set('conectado');
      if (this.sesion.puedeModerar()) {
        await this.cargarBaneados();
      }
    } catch {
      this.modo.set('sin-conexion');
    }
  }

  /** Contenido baneado (solo MODERADOR o ADMINISTRADOR; foro-ms valida el rol con X-Usuario-Id). */
  private async cargarBaneados(): Promise<void> {
    try {
      const [temas, comentarios] = await Promise.all([this.api.temasBaneados(), this.api.comentariosBaneados()]);
      this.almacen.temasBaneados.set(temas.map(t => this.aTema(t)));
      this.almacen.comentariosBaneados.set(comentarios.map(c => this.aComentario(c)));
    } catch {
      // Sin permiso o sin conexion: el panel de moderacion queda sin contenido baneado
    }
  }

  // ===================== Sesion y cuenta =====================
  iniciarSesion(usuarioOEmail: string, password: string): Promise<Resultado<Usuario>> {
    return this.ejecutar(
      () => this.api.login(usuarioOEmail.trim(), password),
      r => {
        const u = this.guardarUsuario(this.aUsuario(r.usuario));
        this.sesion.iniciar(u);
        return { ok: true, mensaje: `¡Bienvenido/a, ${u.nombreUsuario}!`, dato: u };
      },
      e => (e.estado === 401 ? 'Usuario o contraseña incorrectos.' : e.message),
    );
  }

  cerrarSesion(): void {
    this.sesion.cerrar();
    this.almacen.temasBaneados.set([]);
    this.almacen.comentariosBaneados.set([]);
  }

  registrar(datos: { nombreUsuario: string; email: string; password: string; fechaNacimiento: string; generoFavorito: string }): Promise<Resultado<Usuario>> {
    if (this.existeNombreUsuario(datos.nombreUsuario)) {
      return Promise.resolve({ ok: false, mensaje: 'Ese nombre de usuario ya está en uso.' });
    }
    if (this.existeEmail(datos.email)) {
      return Promise.resolve({ ok: false, mensaje: 'Ese email ya está registrado.' });
    }
    return this.ejecutar(
      () => this.api.crearUsuario({ nombreUsuario: datos.nombreUsuario.trim(), email: datos.email.trim().toLowerCase(), password: datos.password }),
      creado => {
        // La contrasena solo viaja a usuarios-ms (que la guarda con BCrypt); aqui se guarda el perfil extra
        this.almacen.guardarPerfil(creado.id, { fechaNacimiento: datos.fechaNacimiento, generoFavorito: datos.generoFavorito });
        const nuevo = this.guardarUsuario(this.aUsuario(creado));
        this.sesion.iniciar(nuevo);
        return { ok: true, mensaje: 'Cuenta creada con éxito.', dato: nuevo };
      },
    );
  }

  /** Simula el envio de un codigo de recuperacion por email (no hay servidor de correo). */
  solicitarRecuperacion(email: string): Resultado<string> {
    if (!this.existeEmail(email)) {
      return { ok: false, mensaje: 'No hay ninguna cuenta registrada con ese email.' };
    }
    const codigo = String(Math.floor(100000 + Math.random() * 900000));
    return { ok: true, mensaje: 'Código enviado.', dato: codigo };
  }

  restablecerPassword(email: string, nueva: string): Promise<Resultado> {
    const u = this.almacen.usuarios().find(x => x.email.toLowerCase() === email.trim().toLowerCase());
    if (!u) {
      return Promise.resolve({ ok: false, mensaje: 'No hay ninguna cuenta registrada con ese email.' });
    }
    return this.ejecutar(
      // el codigo ya fue verificado: se actua en nombre del propio usuario
      () => this.api.actualizarUsuario(u.id, { password: nueva }, u.id),
      () => ({ ok: true, mensaje: 'Tu contraseña fue actualizada. Ya puedes iniciar sesión.' }),
    );
  }

  actualizarPerfil(datos: { email: string; bio: string; generoFavorito: string }): Promise<Resultado> {
    const yo = this.sesion.usuario();
    if (!yo) {
      return Promise.resolve({ ok: false, mensaje: 'Debes iniciar sesión.' });
    }
    if (this.existeEmail(datos.email, yo.id)) {
      return Promise.resolve({ ok: false, mensaje: 'Ese email ya lo usa otra cuenta.' });
    }
    return this.ejecutar(
      () => this.api.actualizarUsuario(yo.id, { email: datos.email.trim().toLowerCase() }),
      actualizado => {
        this.almacen.guardarPerfil(yo.id, { bio: datos.bio.trim(), generoFavorito: datos.generoFavorito });
        this.guardarUsuario(this.aUsuario(actualizado));
        return { ok: true, mensaje: 'Perfil actualizado.' };
      },
    );
  }

  cambiarPassword(actual: string, nueva: string): Promise<Resultado> {
    const yo = this.sesion.usuario();
    if (!yo) {
      return Promise.resolve({ ok: false, mensaje: 'Debes iniciar sesión.' });
    }
    return this.ejecutar(
      async () => {
        await this.api.login(yo.nombreUsuario, actual);   // usuarios-ms verifica la clave actual
        return this.api.actualizarUsuario(yo.id, { password: nueva });
      },
      () => ({ ok: true, mensaje: 'Contraseña actualizada.' }),
      e => (e.estado === 401 ? 'La contraseña actual no es correcta.' : e.message),
    );
  }

  // ===================== Foro =====================
  publicarTema(datos: { titulo: string; contenido: string; categoriaId: number; spoiler: boolean }): Promise<Resultado<Tema>> {
    if (!this.sesion.usuario()) {
      return Promise.resolve({ ok: false, mensaje: 'Debes iniciar sesión para publicar.' });
    }
    return this.ejecutar(
      () => this.api.publicarTema(datos.titulo.trim(), datos.contenido.trim(), datos.categoriaId),
      creado => {
        this.almacen.marcarSpoiler(creado.id, datos.spoiler);
        const tema = this.aTema(creado);
        this.almacen.temas.update(l => [...l, tema]);
        return { ok: true, mensaje: 'Tema publicado.', dato: tema };
      },
    );
  }

  editarTema(id: number, datos: { titulo: string; contenido: string; categoriaId: number; spoiler: boolean }): Promise<Resultado<Tema>> {
    const tema = this.tema(id);
    if (!tema || !this.puedeGestionar(tema.autorId)) {
      return Promise.resolve({ ok: false, mensaje: 'No tienes permiso para editar este tema.' });
    }
    return this.ejecutar(
      () => this.api.actualizarTema(id, datos.titulo.trim(), datos.contenido.trim(), datos.categoriaId),
      actualizado => {
        this.almacen.marcarSpoiler(id, datos.spoiler);
        const nuevo = this.aTema(actualizado);
        this.almacen.temas.update(l => l.map(t => (t.id === id ? nuevo : t)));
        return { ok: true, mensaje: 'Tema actualizado.', dato: nuevo };
      },
    );
  }

  eliminarTema(id: number): Promise<Resultado> {
    const tema = this.tema(id);
    if (!tema || !this.puedeGestionar(tema.autorId)) {
      return Promise.resolve({ ok: false, mensaje: 'No tienes permiso para eliminar este tema.' });
    }
    return this.ejecutar(
      () => this.api.eliminarTema(id),
      () => {
        this.almacen.temas.update(l => l.filter(t => t.id !== id));
        this.almacen.comentarios.update(l => l.filter(c => c.temaId !== id));
        return { ok: true, mensaje: 'Tema eliminado.' };
      },
    );
  }

  comentar(temaId: number, contenido: string): Promise<Resultado> {
    if (!this.sesion.usuario()) {
      return Promise.resolve({ ok: false, mensaje: 'Debes iniciar sesión para comentar.' });
    }
    return this.ejecutar(
      () => this.api.comentar(temaId, contenido.trim()),
      creado => {
        this.almacen.comentarios.update(l => [...l, this.aComentario(creado)]);
        return { ok: true, mensaje: 'Comentario publicado.' };
      },
    );
  }

  editarComentario(id: number, contenido: string): Promise<Resultado> {
    const comentario = this.almacen.comentarios().find(c => c.id === id);
    if (!comentario || !this.puedeGestionar(comentario.autorId)) {
      return Promise.resolve({ ok: false, mensaje: 'No tienes permiso para editar este comentario.' });
    }
    return this.ejecutar(
      () => this.api.actualizarComentario(id, contenido.trim()),
      actualizado => {
        const nuevo = this.aComentario(actualizado);
        this.almacen.comentarios.update(l => l.map(c => (c.id === id ? nuevo : c)));
        return { ok: true, mensaje: 'Comentario actualizado.' };
      },
    );
  }

  eliminarComentario(id: number): Promise<Resultado> {
    const comentario = this.almacen.comentarios().find(c => c.id === id);
    if (!comentario || !this.puedeGestionar(comentario.autorId)) {
      return Promise.resolve({ ok: false, mensaje: 'No tienes permiso para eliminar este comentario.' });
    }
    return this.ejecutar(
      () => this.api.eliminarComentario(id),
      () => {
        this.almacen.comentarios.update(l => l.filter(c => c.id !== id));
        return { ok: true, mensaje: 'Comentario eliminado.' };
      },
    );
  }

  // ===================== Moderacion (MODERADOR / ADMINISTRADOR) =====================
  banear(tipo: TipoContenido, contenidoId: number, motivo: string): Promise<Resultado> {
    if (!this.sesion.puedeModerar()) {
      return Promise.resolve({ ok: false, mensaje: 'Solo un moderador o administrador puede banear contenido.' });
    }
    return this.ejecutar(
      () => this.api.sancionar(tipo, contenidoId, motivo.trim()),
      creada => {
        this.almacen.sanciones.update(l => [...l, this.aSancion(creada)]);
        this.moverABaneados(tipo, contenidoId);
        return { ok: true, mensaje: `${tipo === 'TEMA' ? 'Tema' : 'Comentario'} baneado.` };
      },
    );
  }

  restaurar(tipo: TipoContenido, contenidoId: number): Promise<Resultado> {
    if (!this.sesion.puedeModerar()) {
      return Promise.resolve({ ok: false, mensaje: 'Solo un moderador o administrador puede restaurar contenido.' });
    }
    const sancion = this.almacen.sanciones().find(s => s.tipoContenido === tipo && s.contenidoId === contenidoId && s.vigente);
    if (!sancion) {
      return Promise.resolve({ ok: false, mensaje: 'No se encontró la sanción vigente de este contenido.' });
    }
    return this.ejecutar(
      () => this.api.revocarSancion(sancion.id),   // moderacion-ms restaura el contenido en foro-ms
      () => {
        // la sancion queda en el historial como revocada
        this.almacen.sanciones.update(l => l.map(s => (s.id === sancion.id ? { ...s, vigente: false } : s)));
        this.moverAActivos(tipo, contenidoId);
        return { ok: true, mensaje: 'Contenido restaurado.' };
      },
    );
  }

  // ===================== Administracion (ADMINISTRADOR) =====================
  cambiarRol(usuarioId: number, rol: NombreRol): Promise<Resultado> {
    const permiso = this.validarAdminSobre(usuarioId, 'cambiar tu propio rol');
    if (permiso) {
      return Promise.resolve(permiso);
    }
    return this.ejecutar(
      () => this.api.actualizarUsuario(usuarioId, { rolId: this.rolesId.get(rol) }),
      actualizado => {
        this.guardarUsuario(this.aUsuario(actualizado));
        return { ok: true, mensaje: 'Rol actualizado.' };
      },
    );
  }

  alternarActivo(usuarioId: number): Promise<Resultado> {
    const permiso = this.validarAdminSobre(usuarioId, 'desactivar tu propia cuenta');
    if (permiso) {
      return Promise.resolve(permiso);
    }
    const actual = this.almacen.usuarios().find(u => u.id === usuarioId)!;
    return this.ejecutar(
      () => this.api.actualizarUsuario(usuarioId, { activo: !actual.activo }),
      actualizado => {
        this.guardarUsuario(this.aUsuario(actualizado));
        return { ok: true, mensaje: 'Estado de la cuenta actualizado.' };
      },
    );
  }

  eliminarUsuario(usuarioId: number): Promise<Resultado> {
    const permiso = this.validarAdminSobre(usuarioId, 'eliminar tu propia cuenta');
    if (permiso) {
      return Promise.resolve(permiso);
    }
    return this.ejecutar(
      () => this.api.eliminarUsuario(usuarioId),
      () => {
        this.almacen.usuarios.update(l => l.filter(u => u.id !== usuarioId));
        return { ok: true, mensaje: 'Usuario eliminado.' };
      },
    );
  }

  crearCategoria(nombre: string, descripcion: string): Promise<Resultado> {
    if (!this.sesion.esAdministrador()) {
      return Promise.resolve({ ok: false, mensaje: 'Solo un administrador puede crear categorías.' });
    }
    if (this.nombreCategoriaOcupado(nombre)) {
      return Promise.resolve({ ok: false, mensaje: 'Ya existe una categoría con ese nombre.' });
    }
    return this.ejecutar(
      () => this.api.crearCategoria(nombre.trim(), descripcion.trim()),
      creada => {
        this.almacen.categorias.update(l => [...l, this.aCategoria(creada)]);
        return { ok: true, mensaje: 'Categoría creada.' };
      },
    );
  }

  editarCategoria(id: number, nombre: string, descripcion: string): Promise<Resultado> {
    if (!this.sesion.esAdministrador()) {
      return Promise.resolve({ ok: false, mensaje: 'Solo un administrador puede editar categorías.' });
    }
    if (this.nombreCategoriaOcupado(nombre, id)) {
      return Promise.resolve({ ok: false, mensaje: 'Ya existe una categoría con ese nombre.' });
    }
    return this.ejecutar(
      () => this.api.actualizarCategoria(id, nombre.trim(), descripcion.trim()),
      actualizada => {
        const nueva = this.aCategoria(actualizada);
        this.almacen.categorias.update(l => l.map(c => (c.id === id ? nueva : c)));
        return { ok: true, mensaje: 'Categoría actualizada.' };
      },
    );
  }

  eliminarCategoria(id: number): Promise<Resultado> {
    if (!this.sesion.esAdministrador()) {
      return Promise.resolve({ ok: false, mensaje: 'Solo un administrador puede eliminar categorías.' });
    }
    if (this.contarTemas(id) > 0) {
      return Promise.resolve({ ok: false, mensaje: 'No se puede eliminar una categoría que tiene temas.' });
    }
    return this.ejecutar(
      () => this.api.eliminarCategoria(id),
      () => {
        this.almacen.categorias.update(l => l.filter(c => c.id !== id));
        return { ok: true, mensaje: 'Categoría eliminada.' };
      },
    );
  }

  // ===================== Auxiliares =====================
  /**
   * Ejecuta una operacion en el microservicio y, con su respuesta, actualiza los arreglos.
   * - Error de negocio (400, 401, 403, 404, 409...): se devuelve el mensaje del microservicio.
   * - Sin respuesta: se informa que no hay conexion (no se hacen cambios locales).
   */
  private async ejecutar<T, R>(
    remota: () => Promise<T>,
    alResponder: (valor: T) => Resultado<R>,
    mensajeError: (e: ErrorApi) => string = e => e.message,
  ): Promise<Resultado<R>> {
    try {
      const respuesta = await remota();
      this.cambios++;
      const resultado = alResponder(respuesta);
      this.modo.set('conectado');
      return resultado;
    } catch (e) {
      if (e instanceof ErrorApi) {
        return { ok: false, mensaje: mensajeError(e) };
      }
      this.modo.set('sin-conexion');
      return { ok: false, mensaje: MENSAJE_SIN_CONEXION };
    }
  }

  private validarAdminSobre(usuarioId: number, accionPropia: string): Resultado | null {
    if (!this.sesion.esAdministrador()) {
      return { ok: false, mensaje: 'Solo un administrador puede gestionar usuarios.' };
    }
    if (usuarioId === this.sesion.usuario()?.id) {
      return { ok: false, mensaje: `No puedes ${accionPropia}.` };
    }
    if (!this.almacen.usuarios().some(u => u.id === usuarioId)) {
      return { ok: false, mensaje: 'El usuario no existe.' };
    }
    return null;
  }

  private nombreCategoriaOcupado(nombre: string, excepto?: number): boolean {
    return this.almacen.categorias().some(c => c.nombre.toLowerCase() === nombre.trim().toLowerCase() && c.id !== excepto);
  }

  private moverABaneados(tipo: TipoContenido, id: number): void {
    if (tipo === 'TEMA') {
      const tema = this.almacen.temas().find(t => t.id === id);
      this.almacen.temas.update(l => l.filter(t => t.id !== id));
      if (tema) {
        this.almacen.temasBaneados.update(l => [{ ...tema, estado: 'BANEADO' }, ...l]);
      }
    } else {
      const comentario = this.almacen.comentarios().find(c => c.id === id);
      this.almacen.comentarios.update(l => l.filter(c => c.id !== id));
      if (comentario) {
        this.almacen.comentariosBaneados.update(l => [{ ...comentario, estado: 'BANEADO' }, ...l]);
      }
    }
  }

  private moverAActivos(tipo: TipoContenido, id: number): void {
    if (tipo === 'TEMA') {
      const tema = this.almacen.temasBaneados().find(t => t.id === id);
      this.almacen.temasBaneados.update(l => l.filter(t => t.id !== id));
      if (tema) {
        this.almacen.temas.update(l => [...l, { ...tema, estado: 'ACTIVO' }]);
      }
    } else {
      const comentario = this.almacen.comentariosBaneados().find(c => c.id === id);
      this.almacen.comentariosBaneados.update(l => l.filter(c => c.id !== id));
      if (comentario) {
        this.almacen.comentarios.update(l => [...l, { ...comentario, estado: 'ACTIVO' }]);
      }
    }
  }

  private guardarUsuario(u: Usuario): Usuario {
    const otros = this.almacen.usuarios().filter(x => x.id !== u.id);
    this.almacen.usuarios.set([...otros, u].sort((a, b) => a.id - b.id));
    return u;
  }

  private aUsuario(u: UsuarioApi): Usuario {
    return {
      id: u.id,
      nombreUsuario: u.nombreUsuario,
      email: u.email,
      rol: u.rol.nombre,
      activo: u.activo,
      fechaRegistro: (u.fechaRegistro ?? '').slice(0, 10),
      ...this.almacen.perfilDe(u.id),
    };
  }

  private aCategoria(c: CategoriaApi): Categoria {
    return { id: c.id, nombre: c.nombre, descripcion: c.descripcion, icono: ICONOS_CATEGORIA[c.id] ?? ICONO_POR_DEFECTO };
  }

  private aTema(t: TemaApi): Tema {
    return {
      id: t.id,
      titulo: t.titulo,
      contenido: t.contenido,
      categoriaId: t.categoria.id,
      autorId: t.autorId,
      fecha: t.fechaCreacion,
      estado: t.estado,
      // foro-ms no guarda la marca de spoiler: se usa la del navegador o se deduce del titulo
      spoiler: this.almacen.esSpoiler(t.id) || /spoiler/i.test(t.titulo),
    };
  }

  private aComentario(c: ComentarioApi): Comentario {
    return { id: c.id, contenido: c.contenido, temaId: c.temaId, autorId: c.autorId, fecha: c.fechaCreacion, estado: c.estado };
  }

  private aSancion(s: SancionApi): Sancion {
    return { ...s };
  }
}

function normalizar(texto: string): string {
  return texto.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
}
