/**
 * Constantes del FrontEnd. Los datos del foro (usuarios, temas, comentarios, sanciones)
 * ya NO viven aqui: se leen siempre desde los microservicios (Oracle Cloud).
 */

/** Icono de Bootstrap Icons para cada categoria (por ID); las nuevas usan ICONO_POR_DEFECTO. */
export const ICONOS_CATEGORIA: Record<number, string> = {
  1: 'bi-film',
  2: 'bi-tv',
  3: 'bi-stars',
  4: 'bi-pencil-square',
  5: 'bi-lightbulb',
};

export const ICONO_POR_DEFECTO = 'bi-collection-play';

export const GENEROS = ['Acción', 'Animación', 'Ciencia ficción', 'Comedia', 'Documental', 'Drama', 'Fantasía', 'Terror', 'Thriller'];
