import { inject, Injectable, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Routes, withComponentInputBinding } from '@angular/router';
import { NombreRol, TipoContenido } from '../modelos/modelos';
import {
  ApiService, CategoriaApi, ComentarioApi, ErrorApi, LoginApi, RolApi, SancionApi, SinConexion, TemaApi, UsuarioApi,
} from '../servicios/api.service';
import { ForoFacade } from '../servicios/foro-facade.service';
import { SesionService } from '../servicios/sesion.service';

/** Clave de los usuarios de ejemplo (la misma de los scripts SQL). */
export const CLAVE = 'Cine2026!';

const ROLES: RolApi[] = [
  { id: 1, nombre: 'USUARIO', descripcion: 'Usuario' },
  { id: 2, nombre: 'MODERADOR', descripcion: 'Moderador' },
  { id: 3, nombre: 'ADMINISTRADOR', descripcion: 'Administrador' },
];

type MetodoApi = keyof ApiService;

/**
 * Doble de prueba de ApiService: simula usuarios-ms, foro-ms y moderacion-ms en memoria,
 * con los mismos datos de los scripts SQL y las mismas reglas basicas (401, 403, 404, 409).
 * Permite simular que un microservicio falla (falla) o que no responde (caido).
 */
@Injectable()
export class ApiFalsa {
  private readonly sesion = inject(SesionService);

  /** true: ningun microservicio responde (SinConexion) */
  caido = false;
  /** Fuerza un error en un metodo especifico */
  readonly falla = new Map<MetodoApi, Error>();
  /** Registro de las llamadas, para comprobar que se uso el endpoint correcto */
  readonly llamadas: string[] = [];

  usuariosBd: (UsuarioApi & { clave: string })[] = [
    ['admin_cineforo', 3], ['ana_moderadora', 2], ['juan_cinefilo', 1],
    ['maria_series', 1], ['pedro_anime', 1], ['camila_resenas', 1],
  ].map(([n, rol], i) => ({
    id: i + 1, nombreUsuario: n as string, email: `${(n as string).split('_')[0]}@cineforo.cl`,
    rol: ROLES[(rol as number) - 1], fechaRegistro: '2026-11-02T10:00:00', activo: true, clave: CLAVE,
  }));

  categoriasBd: CategoriaApi[] = ['Estrenos', 'Series', 'Animación y Anime', 'Reseñas', 'Teorías y Spoilers']
    .map((nombre, i) => ({ id: i + 1, nombre, descripcion: `Descripción de ${nombre}` }));

  temasBd: TemaApi[] = [
    [1, 3, '¿Qué película esperan más?'], [1, 6, '¿Vale la pena el IMAX?'], [2, 4, 'Series cortas para el fin de semana'],
    [2, 3, 'Severance, la mejor serie'], [3, 5, 'Anime para principiantes'], [3, 5, 'La animación de Spider-Verse'],
    [4, 6, 'Reseña: Oppenheimer'], [4, 4, 'Reseña: Arcane'], [5, 3, '[SPOILERS] El final de Interstellar'],
    [1, 5, 'LINKS PARA VER PELÍCULAS GRATIS'],
  ].map(([cat, autor, titulo], i) => ({
    id: i + 1, titulo: titulo as string, contenido: `Contenido del tema ${i + 1}, con texto suficiente.`,
    categoria: this.categoriasBd[(cat as number) - 1], autorId: autor as number,
    fechaCreacion: `2026-11-02T11:${String(10 + i).padStart(2, '0')}:00`, estado: i === 9 ? 'BANEADO' : 'ACTIVO',
  }));

  comentariosBd: ComentarioApi[] = [[2, 3], [2, 4], [3, 6], [3, 3], [4, 4], [5, 6], [6, 3], [7, 5], [9, 4], [8, 5]]
    .map(([tema, autor], i) => ({
      id: i + 1, contenido: `Comentario número ${i + 1}`, temaId: tema, autorId: autor,
      fechaCreacion: `2026-11-02T13:${String(10 + i).padStart(2, '0')}:00`, estado: i === 9 ? 'BANEADO' : 'ACTIVO',
    }));

  sancionesBd: SancionApi[] = [
    { id: 1, tipoContenido: 'TEMA', contenidoId: 10, motivo: 'Piratería', moderadorId: 2, fecha: '2026-11-02T14:00:00', vigente: true },
    { id: 2, tipoContenido: 'COMENTARIO', contenidoId: 10, motivo: 'Lenguaje ofensivo', moderadorId: 2, fecha: '2026-11-02T14:05:00', vigente: true },
    { id: 3, tipoContenido: 'COMENTARIO', contenidoId: 3, motivo: 'Spoiler revisado', moderadorId: 1, fecha: '2026-11-02T14:10:00', vigente: false },
  ];

  // ===================== usuarios-ms =====================
  login(usuario: string, password: string): Promise<LoginApi> {
    return this.responder('login', () => {
      const u = this.usuariosBd.find(x => x.nombreUsuario === usuario || x.email === usuario);
      if (!u || u.clave !== password) throw new ErrorApi(401, 'Usuario o contrasena incorrectos');
      if (!u.activo) throw new ErrorApi(403, 'La cuenta esta desactivada');
      return { mensaje: 'ok', usuario: this.publico(u) };
    });
  }
  roles() { return this.responder('roles', () => ROLES); }
  usuarios() { return this.responder('usuarios', () => this.usuariosBd.map(u => this.publico(u))); }
  crearUsuario(d: { nombreUsuario: string; email: string; password: string }) {
    return this.responder('crearUsuario', () => {
      if (this.usuariosBd.some(u => u.nombreUsuario === d.nombreUsuario)) throw new ErrorApi(409, 'El nombre de usuario ya existe');
      const u = { id: this.siguiente(this.usuariosBd), nombreUsuario: d.nombreUsuario, email: d.email, rol: ROLES[0], fechaRegistro: '2026-12-13T10:00:00', activo: true, clave: d.password };
      this.usuariosBd.push(u);
      return this.publico(u);
    });
  }
  eliminarUsuario(id: number) {
    return this.responder('eliminarUsuario', () => {
      this.exigirRol('ADMINISTRADOR');
      this.usuariosBd = this.usuariosBd.filter(u => u.id !== this.buscar(this.usuariosBd, id).id);
    });
  }
  actualizarUsuario(id: number, c: { email?: string; password?: string; rolId?: number; activo?: boolean }, _actor?: number) {
    return this.responder('actualizarUsuario', () => {
      const u = this.buscar(this.usuariosBd, id);
      if (c.email) u.email = c.email;
      if (c.password) u.clave = c.password;
      if (c.rolId) u.rol = ROLES[c.rolId - 1];
      if (c.activo !== undefined) u.activo = c.activo;
      return this.publico(u);
    });
  }

  // ===================== foro-ms =====================
  categorias() { return this.responder('categorias', () => [...this.categoriasBd]); }
  crearCategoria(nombre: string, descripcion: string) {
    return this.responder('crearCategoria', () => {
      const c = { id: this.siguiente(this.categoriasBd), nombre, descripcion };
      this.categoriasBd.push(c);
      return c;
    });
  }
  actualizarCategoria(id: number, nombre: string, descripcion: string) {
    return this.responder('actualizarCategoria', () => Object.assign(this.buscar(this.categoriasBd, id), { nombre, descripcion }));
  }
  eliminarCategoria(id: number) {
    return this.responder('eliminarCategoria', () => { this.categoriasBd = this.categoriasBd.filter(c => c.id !== id); });
  }
  temas() { return this.responder('temas', () => this.temasBd.filter(t => t.estado === 'ACTIVO')); }
  temasBaneados() {
    return this.responder('temasBaneados', () => { this.exigirRol('MODERADOR', 'ADMINISTRADOR'); return this.temasBd.filter(t => t.estado === 'BANEADO'); });
  }
  publicarTema(titulo: string, contenido: string, categoriaId: number) {
    return this.responder('publicarTema', () => {
      const t: TemaApi = { id: this.siguiente(this.temasBd), titulo, contenido, categoria: this.buscar(this.categoriasBd, categoriaId), autorId: this.actor(), fechaCreacion: '2026-12-13T12:00:00', estado: 'ACTIVO' };
      this.temasBd.push(t);
      return t;
    });
  }
  actualizarTema(id: number, titulo: string, contenido: string, categoriaId: number) {
    return this.responder('actualizarTema', () =>
      Object.assign(this.buscar(this.temasBd, id), { titulo, contenido, categoria: this.buscar(this.categoriasBd, categoriaId) }));
  }
  eliminarTema(id: number) {
    return this.responder('eliminarTema', () => { this.temasBd = this.temasBd.filter(t => t.id !== this.buscar(this.temasBd, id).id); });
  }
  comentarios(temaId: number) {
    return this.responder('comentarios', () => this.comentariosBd.filter(c => c.temaId === temaId && c.estado === 'ACTIVO'));
  }
  comentariosBaneados() {
    return this.responder('comentariosBaneados', () => { this.exigirRol('MODERADOR', 'ADMINISTRADOR'); return this.comentariosBd.filter(c => c.estado === 'BANEADO'); });
  }
  comentar(temaId: number, contenido: string) {
    return this.responder('comentar', () => {
      const c: ComentarioApi = { id: this.siguiente(this.comentariosBd), contenido, temaId, autorId: this.actor(), fechaCreacion: '2026-12-13T12:30:00', estado: 'ACTIVO' };
      this.comentariosBd.push(c);
      return c;
    });
  }
  actualizarComentario(id: number, contenido: string) {
    return this.responder('actualizarComentario', () => Object.assign(this.buscar(this.comentariosBd, id), { contenido }));
  }
  eliminarComentario(id: number) {
    return this.responder('eliminarComentario', () => { this.comentariosBd = this.comentariosBd.filter(c => c.id !== this.buscar(this.comentariosBd, id).id); });
  }

  // ===================== moderacion-ms =====================
  sanciones() { return this.responder('sanciones', () => [...this.sancionesBd]); }
  sancionar(tipoContenido: TipoContenido, contenidoId: number, motivo: string) {
    return this.responder('sancionar', () => {
      this.exigirRol('MODERADOR', 'ADMINISTRADOR');
      if (this.sancionesBd.some(s => s.tipoContenido === tipoContenido && s.contenidoId === contenidoId && s.vigente)) {
        throw new ErrorApi(409, 'El contenido ya tiene una sancion vigente');
      }
      this.contenido(tipoContenido, contenidoId).estado = 'BANEADO';
      const s: SancionApi = { id: this.siguiente(this.sancionesBd), tipoContenido, contenidoId, motivo, moderadorId: this.actor(), fecha: '2026-12-13T13:00:00', vigente: true };
      this.sancionesBd.push(s);
      return s;
    });
  }
  revocarSancion(id: number) {
    return this.responder('revocarSancion', () => {
      const s = this.buscar(this.sancionesBd, id);
      s.vigente = false;
      this.contenido(s.tipoContenido, s.contenidoId).estado = 'ACTIVO';
    });
  }

  // ===================== auxiliares =====================
  private responder<T>(metodo: MetodoApi, accion: () => T): Promise<T> {
    this.llamadas.push(metodo);
    if (this.caido) return Promise.reject(new SinConexion('Sin respuesta del microservicio (0)'));
    const error = this.falla.get(metodo);
    if (error) return Promise.reject(error);
    try {
      return Promise.resolve(structuredClone(accion()));
    } catch (e) {
      return Promise.reject(e);
    }
  }

  private publico(u: UsuarioApi & { clave: string }): UsuarioApi {
    const { clave: _clave, ...resto } = u;
    return resto;
  }

  private actor(): number {
    const id = this.sesion.usuario()?.id;
    if (!id) throw new ErrorApi(401, 'Debe enviar el header X-Usuario-Id');
    return id;
  }

  private exigirRol(...roles: NombreRol[]): void {
    if (!this.sesion.tieneRol(roles)) throw new ErrorApi(403, 'No tiene permisos para esta accion');
  }

  private contenido(tipo: TipoContenido, id: number): TemaApi | ComentarioApi {
    return tipo === 'TEMA' ? this.buscar(this.temasBd, id) : this.buscar(this.comentariosBd, id);
  }

  private buscar<T extends { id: number }>(lista: T[], id: number): T {
    const x = lista.find(e => e.id === id);
    if (!x) throw new ErrorApi(404, `No se encontro el recurso con ID ${id}`);
    return x;
  }

  private siguiente(lista: { id: number }[]): number {
    return lista.reduce((m, x) => Math.max(m, x.id), 0) + 1;
  }
}

/**
 * Prepara TestBed con la API falsa, el router y el almacenamiento limpio.
 * Devuelve la fachada ya cargada con los datos de los "microservicios".
 */
export async function prepararForo(opciones: { imports?: unknown[]; rutas?: Routes } = {}): Promise<{ foro: ForoFacade; api: ApiFalsa }> {
  localStorage.clear();
  sessionStorage.clear();
  TestBed.configureTestingModule({
    imports: opciones.imports ?? [],
    providers: [
      provideZonelessChangeDetection(),
      provideRouter(opciones.rutas ?? [], withComponentInputBinding()),
      ApiFalsa,
      { provide: ApiService, useExisting: ApiFalsa },
    ],
  });
  const foro = TestBed.inject(ForoFacade);
  await foro.sincronizar();
  return { foro, api: TestBed.inject(ApiFalsa) };
}

/** Inicia sesion con un usuario de ejemplo. */
export async function entrarComo(foro: ForoFacade, usuario: string): Promise<void> {
  const r = await foro.iniciarSesion(usuario, CLAVE);
  if (!r.ok) throw new Error(`No se pudo iniciar sesion como ${usuario}: ${r.mensaje}`);
}

/** Refresca la vista una sola vez (despues de esperar con await la accion del componente). */
export async function refrescar(fixture: { detectChanges(): void; whenStable(): Promise<unknown> }): Promise<void> {
  fixture.detectChanges();
  await fixture.whenStable();
}

/** Texto visible de un elemento, sin espacios repetidos. */
export function textoDe(el: Element): string {
  return (el.textContent ?? '').replace(/\s+/g, ' ').trim();
}

/** Busca un boton o enlace por su texto. */
export function boton(el: HTMLElement, texto: string): HTMLElement {
  const b = Array.from(el.querySelectorAll<HTMLElement>('button, a')).find(x => textoDe(x).includes(texto));
  if (!b) throw new Error(`No se encontro el boton "${texto}"`);
  return b;
}

/** Escribe en un input o textarea y avisa a Angular. */
export function escribir(el: HTMLElement, selector: string, valor: string): void {
  const campo = el.querySelector(selector) as HTMLInputElement | HTMLTextAreaElement;
  campo.value = valor;
  campo.dispatchEvent(new Event('input'));
}
