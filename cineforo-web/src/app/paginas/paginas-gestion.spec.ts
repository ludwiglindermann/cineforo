import { TestBed } from '@angular/core/testing';
import { ForoFacade } from '../servicios/foro-facade.service';
import { ApiFalsa, boton, entrarComo, prepararForo, refrescar, textoDe } from '../testing/api-falsa';
import { Administracion } from './administracion';
import { Moderacion } from './moderacion';

describe('Paginas de gestion', () => {
  let foro: ForoFacade;
  let api: ApiFalsa;

  beforeEach(async () => {
    ({ foro, api } = await prepararForo());
  });

  describe('Moderacion', () => {
    beforeEach(async () => {
      await entrarComo(foro, 'ana_moderadora');
      await foro.sincronizar();
    });

    it('lista temas, comentarios, contenido baneado e historial en pestanas', async () => {
      const f = TestBed.createComponent(Moderacion);
      f.detectChanges();
      expect(textoDe(f.nativeElement)).toContain('Anime para principiantes');
      for (const [pestana, texto] of [['comentarios', 'Comentario número 1'], ['baneado', 'LINKS PARA VER'], ['historial', 'Revocada']] as const) {
        f.componentInstance.pestana.set(pestana);
        await refrescar(f);
        expect(textoDe(f.nativeElement)).toContain(texto);
      }
    });

    it('exige un motivo de al menos 5 caracteres para banear', async () => {
      const f = TestBed.createComponent(Moderacion);
      f.detectChanges();
      await f.componentInstance.banear('TEMA', 1);
      expect(f.componentInstance.mensaje()).toContain('al menos 5 caracteres');
      expect(api.llamadas).not.toContain('sancionar');
    });

    it('banea un tema y luego lo restaura', async () => {
      const f = TestBed.createComponent(Moderacion);
      f.detectChanges();
      f.componentInstance.motivo = 'Contenido duplicado';
      await f.componentInstance.banear('TEMA', 1);
      expect(f.componentInstance.mensaje()).toBe('Tema baneado.');
      expect(f.componentInstance.motivo).toBe('');
      await f.componentInstance.restaurar('TEMA', 1);
      expect(f.componentInstance.mensaje()).toBe('Contenido restaurado.');
    });

    it('no banea ni restaura dos veces por un doble clic', async () => {
      const m = TestBed.createComponent(Moderacion).componentInstance;
      m.motivo = 'Contenido duplicado';
      const primero = m.banear('TEMA', 1);
      expect(m.procesando()).toBeTrue();
      await m.banear('TEMA', 1);
      await primero;
      const restaurar = m.restaurar('TEMA', 1);
      await m.restaurar('TEMA', 1);
      await restaurar;
      expect(api.llamadas.filter(l => l === 'sancionar').length).toBe(1);
      expect(api.llamadas.filter(l => l === 'revocarSancion').length).toBe(1);
      expect(m.mensaje()).toBe('Contenido restaurado.');
    });

    it('banea un comentario desde la tabla y conserva el motivo si falla', async () => {
      const f = TestBed.createComponent(Moderacion);
      f.componentInstance.pestana.set('comentarios');
      f.detectChanges();
      f.componentInstance.motivo = 'Lenguaje ofensivo';
      api.caido = true;
      await f.componentInstance.banear('COMENTARIO', 1);
      expect(f.componentInstance.motivo).toBe('Lenguaje ofensivo');
      api.caido = false;
      boton(f.nativeElement, 'Banear').click();
      await foro.sincronizar();
      expect(api.sancionesBd.length).toBe(4);
    });
  });

  describe('Administracion', () => {
    beforeEach(async () => entrarComo(foro, 'admin_cineforo'));

    it('lista usuarios y categorias; la propia cuenta no se puede modificar', () => {
      const f = TestBed.createComponent(Administracion);
      f.detectChanges();
      expect(textoDe(f.nativeElement)).toContain('Usuarios (6)');
      expect(f.nativeElement.querySelector('[aria-label="Eliminar admin_cineforo"]').disabled).toBeTrue();
      expect(f.nativeElement.querySelector('[aria-label="Eliminar juan_cinefilo"]').disabled).toBeFalse();
    });

    it('cambia el rol y el estado de un usuario', async () => {
      const a = TestBed.createComponent(Administracion).componentInstance;
      await a.cambiarRol(3, 'MODERADOR');
      expect(a.mensaje()).toBe('Rol actualizado.');
      await a.alternarActivo(3);
      expect(a.mensaje()).toBe('Estado de la cuenta actualizado.');
    });

    it('elimina un usuario despues de confirmar', async () => {
      const f = TestBed.createComponent(Administracion);
      f.detectChanges();
      (f.nativeElement.querySelector('[aria-label="Eliminar camila_resenas"]') as HTMLButtonElement).click();
      await refrescar(f);
      boton(f.nativeElement, 'No').click();
      expect(f.componentInstance.confirmarEliminarId()).toBeNull();
      f.componentInstance.confirmarEliminarId.set(6);
      await refrescar(f);
      await f.componentInstance.eliminarUsuario(6);
      await refrescar(f);
      expect(textoDe(f.nativeElement)).toContain('Usuario eliminado.');
      expect(textoDe(f.nativeElement)).toContain('Usuarios (5)');
    });

    it('crea una categoria validando el formulario', async () => {
      const f = TestBed.createComponent(Administracion);
      f.detectChanges();
      await f.componentInstance.crearCategoria();
      await refrescar(f);
      expect(textoDe(f.nativeElement)).toContain('El nombre es obligatorio.');
      f.componentInstance.form.setValue({ nombre: 'Documentales', descripcion: 'Cine documental y no ficción' });
      await f.componentInstance.crearCategoria();
      expect(f.componentInstance.mensaje()).toBe('Categoría creada.');
      expect(f.componentInstance.form.controls.nombre.value).toBe('');
    });

    it('edita una categoria en linea', async () => {
      const f = TestBed.createComponent(Administracion);
      f.detectChanges();
      (f.nativeElement.querySelector('[aria-label="Editar Series"]') as HTMLButtonElement).click();
      await refrescar(f);
      expect(f.componentInstance.formEdicion.controls.nombre.value).toBe('Series');
      f.componentInstance.formEdicion.controls.nombre.setValue('');
      await f.componentInstance.guardarCategoria(2);
      expect(api.llamadas).not.toContain('actualizarCategoria');
      f.componentInstance.formEdicion.controls.nombre.setValue('Estrenos');
      await f.componentInstance.guardarCategoria(2);
      expect(f.componentInstance.mensaje()).toBe('Ya existe una categoría con ese nombre.');
      f.componentInstance.formEdicion.controls.nombre.setValue('Series y miniseries');
      await f.componentInstance.guardarCategoria(2);
      await refrescar(f);
      expect(textoDe(f.nativeElement)).toContain('Series y miniseries');
      expect(f.componentInstance.editandoCategoriaId()).toBeNull();
      f.componentInstance.editarCategoria(1, 'Estrenos', 'Descripción de Estrenos');
      await refrescar(f);
      boton(f.nativeElement, 'Cancelar').click();
      expect(f.componentInstance.editandoCategoriaId()).toBeNull();
    });

    it('no elimina una categoria con temas', async () => {
      const a = TestBed.createComponent(Administracion).componentInstance;
      await a.eliminarCategoria(1);
      expect(a.mensaje()).toBe('No se puede eliminar una categoría que tiene temas.');
    });
  });
});
