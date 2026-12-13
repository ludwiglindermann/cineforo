import { Injectable, signal } from '@angular/core';
import { Categoria, Comentario, PerfilExtra, Sancion, Tema, Usuario } from '../modelos/modelos';

const CLAVE_PREFERENCIAS = 'cineforo-preferencias-v2';
/** Clave de la version 2 (guardaba usuarios con contrasena en el navegador): se borra al iniciar. */
const CLAVE_ANTIGUA = 'cineforo-datos-v1';

interface Preferencias {
  /** Datos extra del perfil por ID de usuario (bio, genero favorito, fecha de nacimiento) */
  perfiles: Record<number, PerfilExtra>;
  /** IDs de los temas marcados como spoiler (foro-ms no guarda esa marca) */
  spoilers: number[];
}

/**
 * Almacen de datos del FrontEnd.
 * PATRON SINGLETON: Angular crea una unica instancia (providedIn: 'root') compartida por toda la app.
 *
 * - Los datos del foro viven en arreglos (listas) dentro de signals de Angular, SOLO en memoria:
 *   son una copia de lo que respondieron los microservicios y se recargan desde Oracle.
 * - En localStorage solo se guardan preferencias no sensibles (perfil extra y marcas de spoiler).
 *   Nunca se guardan contrasenas ni datos del foro en el navegador.
 */
@Injectable({ providedIn: 'root' })
export class AlmacenService {

  readonly usuarios = signal<Usuario[]>([]);
  readonly categorias = signal<Categoria[]>([]);
  readonly temas = signal<Tema[]>([]);
  readonly comentarios = signal<Comentario[]>([]);
  readonly sanciones = signal<Sancion[]>([]);
  readonly temasBaneados = signal<Tema[]>([]);
  readonly comentariosBaneados = signal<Comentario[]>([]);

  private preferencias: Preferencias = this.leerPreferencias();

  perfilDe(usuarioId: number): PerfilExtra {
    return this.preferencias.perfiles[usuarioId] ?? {};
  }

  guardarPerfil(usuarioId: number, perfil: PerfilExtra): void {
    this.preferencias.perfiles[usuarioId] = { ...this.perfilDe(usuarioId), ...perfil };
    this.escribirPreferencias();
  }

  esSpoiler(temaId: number): boolean {
    return this.preferencias.spoilers.includes(temaId);
  }

  marcarSpoiler(temaId: number, spoiler: boolean): void {
    const resto = this.preferencias.spoilers.filter(id => id !== temaId);
    this.preferencias.spoilers = spoiler ? [...resto, temaId] : resto;
    this.escribirPreferencias();
  }

  private leerPreferencias(): Preferencias {
    try {
      localStorage.removeItem(CLAVE_ANTIGUA);   // limpia los datos que dejo la version anterior
      const texto = localStorage.getItem(CLAVE_PREFERENCIAS);
      if (texto) {
        const p = JSON.parse(texto) as Partial<Preferencias>;
        return { perfiles: p.perfiles ?? {}, spoilers: p.spoilers ?? [] };
      }
    } catch {
      // sin acceso o datos corruptos: se parte sin preferencias
    }
    return { perfiles: {}, spoilers: [] };
  }

  private escribirPreferencias(): void {
    try {
      localStorage.setItem(CLAVE_PREFERENCIAS, JSON.stringify(this.preferencias));
    } catch {
      // sin localStorage (modo privado): las preferencias duran mientras la pagina este abierta
    }
  }
}
