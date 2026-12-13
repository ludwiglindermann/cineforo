import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { ForoFacade, MENSAJE_SIN_CONEXION } from '../servicios/foro-facade.service';
import { ApiFalsa, boton, entrarComo, escribir, prepararForo, refrescar, textoDe } from '../testing/api-falsa';
import { CategoriaPagina } from './categoria';
import { AccesoDenegado, NoEncontrada } from './errores';
import { Inicio } from './inicio';
import { NuevoTema } from './nuevo-tema';
import { TemaDetalle } from './tema-detalle';

describe('Paginas del foro', () => {
  let foro: ForoFacade;
  let api: ApiFalsa;
  let navegar: jasmine.Spy;

  beforeEach(async () => {
    ({ foro, api } = await prepararForo());
    navegar = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
  });

  describe('Inicio', () => {
    it('muestra estadisticas, categorias y temas recientes', () => {
      const f = TestBed.createComponent(Inicio);
      f.detectChanges();
      const texto = textoDe(f.nativeElement);
      expect(texto).toContain('Únete gratis');
      expect(texto).toContain('Teorías y Spoilers');
      expect(f.nativeElement.querySelectorAll('app-tarjeta-tema').length).toBe(9);
      expect(texto).toContain('1 tema');
    });

    it('filtra los temas al escribir en el buscador', async () => {
      const f = TestBed.createComponent(Inicio);
      f.detectChanges();
      escribir(f.nativeElement, 'input[type=search]', 'arcane');
      await refrescar(f);
      expect(f.nativeElement.querySelectorAll('app-tarjeta-tema').length).toBe(1);
      escribir(f.nativeElement, 'input[type=search]', 'zzz');
      await refrescar(f);
      expect(textoDe(f.nativeElement)).toContain('No hay temas que coincidan con "zzz"');
    });

    it('con sesion ofrece publicar un tema', async () => {
      await entrarComo(foro, 'juan_cinefilo');
      const f = TestBed.createComponent(Inicio);
      f.detectChanges();
      expect(textoDe(f.nativeElement)).toContain('Publicar un tema');
    });
  });

  describe('Categoria', () => {
    it('lista y filtra los temas de la categoria', async () => {
      const f = TestBed.createComponent(CategoriaPagina);
      f.componentRef.setInput('id', '2');
      f.detectChanges();
      expect(textoDe(f.nativeElement)).toContain('Series');
      expect(f.nativeElement.querySelectorAll('app-tarjeta-tema').length).toBe(2);
      escribir(f.nativeElement, 'input[type=search]', 'severance');
      await refrescar(f);
      expect(f.nativeElement.querySelectorAll('app-tarjeta-tema').length).toBe(1);
    });

    it('avisa si la categoria no existe o no tiene temas', async () => {
      const f = TestBed.createComponent(CategoriaPagina);
      f.componentRef.setInput('id', '99');
      f.detectChanges();
      expect(textoDe(f.nativeElement)).toContain('La categoría no existe.');
      await entrarComo(foro, 'admin_cineforo');
      await foro.crearCategoria('Documentales', 'Cine documental');
      f.componentRef.setInput('id', String(foro.categorias().at(-1)!.id));
      await refrescar(f);
      expect(textoDe(f.nativeElement)).toContain('No hay temas en esta categoría todavía.');
    });
  });

  describe('TemaDetalle', () => {
    function abrir(id: number) {
      const f = TestBed.createComponent(TemaDetalle);
      f.componentRef.setInput('id', String(id));
      f.detectChanges();
      return f;
    }

    it('muestra el tema con sus comentarios; sin sesion invita a iniciarla', () => {
      const f = abrir(2);
      const texto = textoDe(f.nativeElement);
      expect(texto).toContain('¿Vale la pena el IMAX?');
      expect(texto).toContain('2 comentarios');
      expect(texto).toContain('Inicia sesión para comentar.');
      expect(texto).not.toContain('Editar tema');
    });

    it('oculta los spoilers hasta que el lector decide verlos', async () => {
      const f = abrir(9);
      expect(textoDe(f.nativeElement)).toContain('Este tema contiene spoilers.');
      boton(f.nativeElement, 'Mostrar de todas formas').click();
      await refrescar(f);
      expect(textoDe(f.nativeElement)).toContain('Contenido del tema 9');
    });

    it('avisa si el tema no existe o fue baneado', () => {
      expect(textoDe(abrir(10).nativeElement)).toContain('no existe o fue retirado');
    });

    it('el autor ve los botones para editar y eliminar su tema', async () => {
      await entrarComo(foro, 'juan_cinefilo');
      const f = abrir(1);
      expect(f.nativeElement.querySelector('a[href="/tema/1/editar"]')).not.toBeNull();
      boton(f.nativeElement, 'Eliminar tema').click();
      await f.componentInstance.eliminarTema();
      expect(navegar).toHaveBeenCalledWith(['/']);
      expect(foro.tema(1)).toBeUndefined();
    });

    it('valida y publica un comentario', async () => {
      await entrarComo(foro, 'juan_cinefilo');
      const f = abrir(1);
      await f.componentInstance.comentar();
      await refrescar(f);
      expect(textoDe(f.nativeElement)).toContain('El comentario es obligatorio.');
      escribir(f.nativeElement, '#comentario', 'Gran pregunta, espero Dune 3');
      await f.componentInstance.comentar();
      await refrescar(f);
      expect(textoDe(f.nativeElement)).toContain('Gran pregunta, espero Dune 3');
      expect(f.componentInstance.form.controls.contenido.value).toBe('');
    });

    it('no publica el comentario dos veces por un doble clic', async () => {
      await entrarComo(foro, 'juan_cinefilo');
      const f = abrir(1);
      f.componentInstance.form.setValue({ contenido: 'Doble clic' });
      const primero = f.componentInstance.comentar();
      await f.componentInstance.comentar();
      await primero;
      expect(foro.comentariosDe(1).length).toBe(1);
    });

    it('edita un comentario propio en linea y permite cancelar', async () => {
      await entrarComo(foro, 'juan_cinefilo');
      const f = abrir(3);                                     // comentario 4 es de juan
      boton(f.nativeElement, 'Editar').click();
      await refrescar(f);
      expect(f.componentInstance.editandoId()).toBe(4);
      boton(f.nativeElement, 'Cancelar').click();
      await refrescar(f);
      expect(f.componentInstance.editandoId()).toBeNull();

      f.componentInstance.editarComentario(foro.comentariosDe(3)[1]);
      f.componentInstance.formEdicion.setValue({ contenido: '' });
      await f.componentInstance.guardarComentario(4);
      expect(f.componentInstance.editandoId()).toBe(4);       // invalido: no se guarda
      f.componentInstance.formEdicion.setValue({ contenido: 'Comentario corregido' });
      await f.componentInstance.guardarComentario(4);
      await refrescar(f);
      expect(textoDe(f.nativeElement)).toContain('Comentario corregido');
      expect(f.componentInstance.editandoId()).toBeNull();
    });

    it('muestra el error si foro-ms no responde al editar o eliminar', async () => {
      await entrarComo(foro, 'juan_cinefilo');
      const f = abrir(3);
      api.caido = true;
      f.componentInstance.editarComentario(foro.comentariosDe(3)[1]);
      await f.componentInstance.guardarComentario(4);
      expect(f.componentInstance.error()).toBe(MENSAJE_SIN_CONEXION);
      f.componentInstance.error.set('');
      await f.componentInstance.eliminarComentario(4);
      await refrescar(f);
      expect(textoDe(f.nativeElement)).toContain('No se pudo conectar');
      expect(foro.comentariosDe(3).length).toBe(2);
    });

    it('elimina un comentario propio', async () => {
      await entrarComo(foro, 'juan_cinefilo');
      const f = abrir(3);
      await f.componentInstance.eliminarComentario(4);
      await refrescar(f);
      expect(textoDe(f.nativeElement)).toContain('1 comentarios');
    });
  });

  describe('NuevoTema (publicar y editar)', () => {
    const datos = { titulo: 'Mejores películas de 2026', categoriaId: 1, contenido: 'Comparto mi lista y espero la suya.', spoiler: false };

    it('valida los campos antes de publicar', async () => {
      await entrarComo(foro, 'juan_cinefilo');
      const f = TestBed.createComponent(NuevoTema);
      f.detectChanges();
      await f.componentInstance.guardar();
      await refrescar(f);
      expect(textoDe(f.nativeElement)).toContain('El título es obligatorio.');
      expect(textoDe(f.nativeElement)).toContain('Debes seleccionar una opción.');
      expect(api.llamadas).not.toContain('publicarTema');
    });

    it('publica un tema y abre su pagina', async () => {
      await entrarComo(foro, 'juan_cinefilo');
      const f = TestBed.createComponent(NuevoTema);
      f.detectChanges();
      expect(textoDe(f.nativeElement)).toContain('Publicar un tema');
      f.componentInstance.form.setValue(datos);
      await f.componentInstance.guardar();
      expect(navegar).toHaveBeenCalledWith(['/tema', 11]);
    });

    it('no publica dos veces si se hace doble clic', async () => {
      await entrarComo(foro, 'juan_cinefilo');
      const f = TestBed.createComponent(NuevoTema);
      f.componentInstance.form.setValue(datos);
      const primero = f.componentInstance.guardar();
      expect(f.componentInstance.guardando()).toBeTrue();
      await f.componentInstance.guardar();
      await primero;
      expect(api.llamadas.filter(l => l === 'publicarTema').length).toBe(1);
    });

    it('muestra el error si foro-ms no responde', async () => {
      await entrarComo(foro, 'juan_cinefilo');
      const f = TestBed.createComponent(NuevoTema);
      f.componentInstance.form.setValue(datos);
      api.caido = true;
      await f.componentInstance.guardar();
      expect(f.componentInstance.error()).toBe(MENSAJE_SIN_CONEXION);
      expect(navegar).not.toHaveBeenCalled();
    });

    it('en modo edicion carga el tema y guarda los cambios', async () => {
      await entrarComo(foro, 'juan_cinefilo');
      const f = TestBed.createComponent(NuevoTema);
      f.componentRef.setInput('id', '1');
      f.detectChanges();
      expect(textoDe(f.nativeElement)).toContain('Editar tema');
      expect(f.componentInstance.form.controls.titulo.value).toBe('¿Qué película esperan más?');
      f.componentInstance.form.controls.titulo.setValue('¿Qué estreno esperan más?');
      await f.componentInstance.guardar();
      expect(foro.tema(1)?.titulo).toBe('¿Qué estreno esperan más?');
      expect(navegar).toHaveBeenCalledWith(['/tema', 1]);
    });

    it('bloquea el formulario si el tema es ajeno o no existe', async () => {
      await entrarComo(foro, 'juan_cinefilo');
      const f = TestBed.createComponent(NuevoTema);
      f.componentRef.setInput('id', '3');
      f.detectChanges();
      expect(textoDe(f.nativeElement)).toContain('no tienes permiso para editarlo');
      expect(f.componentInstance.form.disabled).toBeTrue();
    });
  });

  it('paginas de error: no encontrada y acceso denegado', () => {
    const a = TestBed.createComponent(NoEncontrada);
    a.detectChanges();
    expect(textoDe(a.nativeElement)).toContain('Esta escena no existe');
    const b = TestBed.createComponent(AccesoDenegado);
    b.detectChanges();
    expect(textoDe(b.nativeElement)).toContain('Acceso restringido');
  });
});
