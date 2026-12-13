import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, ActivatedRouteSnapshot, convertToParamMap, Router } from '@angular/router';
import { ErrorApi } from '../servicios/api.service';
import { MENSAJE_SIN_CONEXION } from '../servicios/foro-facade.service';
import { ApiFalsa, CLAVE, entrarComo, escribir, prepararForo, refrescar, textoDe } from '../testing/api-falsa';
import { ForoFacade } from '../servicios/foro-facade.service';
import { Login } from './login';
import { Perfil } from './perfil';
import { Recuperar } from './recuperar';
import { Registro } from './registro';

describe('Paginas de cuenta', () => {
  let foro: ForoFacade;
  let api: ApiFalsa;
  let navegar: jasmine.Spy;

  beforeEach(async () => {
    ({ foro, api } = await prepararForo());
    const router = TestBed.inject(Router);
    navegar = spyOn(router, 'navigateByUrl').and.resolveTo(true);
    spyOn(router, 'navigate').and.resolveTo(true);
  });

  describe('Login', () => {
    function crear(volver: string | null = null) {
      // simula la URL /login?volver=... (la pone authGuard al exigir sesion)
      TestBed.inject(ActivatedRoute).snapshot = { queryParamMap: convertToParamMap(volver ? { volver } : {}) } as ActivatedRouteSnapshot;
      const f = TestBed.createComponent(Login);
      f.detectChanges();
      return f;
    }

    it('muestra los errores de validacion si se envia vacio', async () => {
      const f = crear();
      f.nativeElement.querySelector('form').dispatchEvent(new Event('submit'));
      await refrescar(f);
      expect(textoDe(f.nativeElement)).toContain('El usuario es obligatorio.');
      expect(textoDe(f.nativeElement)).toContain('La contraseña es obligatorio.');
      expect(api.llamadas).not.toContain('login');
    });

    it('inicia sesion y vuelve a la pagina pedida', async () => {
      const f = crear('/perfil');
      escribir(f.nativeElement, '#usuario', 'juan_cinefilo');
      escribir(f.nativeElement, '#password', CLAVE);
      await f.componentInstance.enviar();
      expect(foro.sesion.usuario()?.nombreUsuario).toBe('juan_cinefilo');
      expect(navegar).toHaveBeenCalledWith('/perfil');
    });

    it('va al inicio si no hay pagina de retorno', async () => {
      const f = crear();
      f.componentInstance.form.setValue({ usuario: 'juan_cinefilo', password: CLAVE });
      await f.componentInstance.enviar();
      expect(navegar).toHaveBeenCalledWith('/');
    });

    it('muestra el error 401 de usuarios-ms', async () => {
      const f = crear();
      f.componentInstance.form.setValue({ usuario: 'juan_cinefilo', password: 'Mala2026!' });
      await f.componentInstance.enviar();
      await refrescar(f);
      expect(textoDe(f.nativeElement)).toContain('Usuario o contraseña incorrectos.');
    });

    it('muestra un aviso claro si el servidor no responde', async () => {
      const f = crear();
      api.caido = true;
      f.componentInstance.form.setValue({ usuario: 'juan_cinefilo', password: CLAVE });
      await f.componentInstance.enviar();
      expect(f.componentInstance.error()).toBe(MENSAJE_SIN_CONEXION);
    });

    it('no envia dos veces si se hace doble clic mientras procesa', async () => {
      const f = crear();
      f.componentInstance.form.setValue({ usuario: 'juan_cinefilo', password: CLAVE });
      const primero = f.componentInstance.enviar();
      expect(f.componentInstance.enviando()).toBeTrue();
      await f.componentInstance.enviar();          // segundo clic: se ignora
      await primero;
      expect(api.llamadas.filter(l => l === 'login').length).toBe(1);
      expect(f.componentInstance.enviando()).toBeFalse();
    });

    it('permite mostrar u ocultar la contrasena', () => {
      const f = crear();
      const ojo = f.nativeElement.querySelector('[aria-label="Mostrar"]') as HTMLButtonElement;
      ojo.click();
      f.detectChanges();
      expect(f.nativeElement.querySelector('#password').type).toBe('text');
    });
  });

  describe('Registro', () => {
    const valido = {
      nombreUsuario: 'lucia_cine', email: 'lucia@correo.cl', fechaNacimiento: '2000-05-10', generoFavorito: 'Drama',
      password: 'Lucia2026!', confirmar: 'Lucia2026!', terminos: true,
    };

    it('valida formato, nombre ocupado, email ocupado y que las contrasenas coincidan', async () => {
      const f = TestBed.createComponent(Registro);
      f.detectChanges();
      const c = f.componentInstance.c;
      c.nombreUsuario.setValue('juan cinefilo');
      expect(c.nombreUsuario.hasError('pattern')).toBeTrue();
      c.nombreUsuario.setValue('juan_cinefilo');
      expect(c.nombreUsuario.hasError('nombreOcupado')).toBeTrue();
      c.email.setValue('juan@cineforo.cl');
      expect(c.email.hasError('emailOcupado')).toBeTrue();
      f.componentInstance.form.patchValue({ password: 'Lucia2026!', confirmar: 'Otra2026!' });
      f.componentInstance.form.markAllAsTouched();
      await refrescar(f);
      expect(textoDe(f.nativeElement)).toContain('Las contraseñas no coinciden.');
      await f.componentInstance.enviar();
      expect(api.llamadas).not.toContain('crearUsuario');
    });

    it('crea la cuenta en usuarios-ms y entra al foro', async () => {
      const f = TestBed.createComponent(Registro);
      f.componentInstance.form.setValue(valido);
      await f.componentInstance.enviar();
      expect(foro.sesion.usuario()?.nombreUsuario).toBe('lucia_cine');
      expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['/']);
    });

    it('muestra el error del microservicio y evita el doble envio', async () => {
      api.falla.set('crearUsuario', new ErrorApi(409, 'El email ya existe'));
      const f = TestBed.createComponent(Registro);
      f.componentInstance.form.setValue(valido);
      const primero = f.componentInstance.enviar();
      await f.componentInstance.enviar();
      await primero;
      expect(api.llamadas.filter(l => l === 'crearUsuario').length).toBe(1);
      expect(f.componentInstance.error()).toBe('El email ya existe');
    });
  });

  describe('Recuperar contrasena (3 pasos)', () => {
    it('recorre email -> codigo -> nueva contrasena', async () => {
      const f = TestBed.createComponent(Recuperar);
      const r = f.componentInstance;
      f.detectChanges();

      r.enviarEmail();
      expect(r.paso()).toBe(1);
      r.formEmail.setValue({ email: 'nadie@correo.cl' });
      expect(r.formEmail.controls.email.hasError('emailNoExiste')).toBeTrue();
      r.formEmail.setValue({ email: 'juan@cineforo.cl' });
      r.enviarEmail();
      await refrescar(f);
      expect(r.paso()).toBe(2);
      expect(textoDe(f.nativeElement)).toContain(r.codigo());

      r.formCodigo.setValue({ codigo: r.codigo() === '111111' ? '222222' : '111111' });
      expect(r.formCodigo.controls.codigo.hasError('codigoIncorrecto')).toBeTrue();
      r.validarCodigo();
      expect(r.paso()).toBe(2);
      r.formCodigo.setValue({ codigo: r.codigo() });
      r.validarCodigo();
      expect(r.paso()).toBe(3);

      await r.cambiar();
      expect(api.llamadas).not.toContain('actualizarUsuario');
      r.formPassword.setValue({ nueva: 'Nueva2026!', confirmar: 'Nueva2026!' });
      await r.cambiar();
      await refrescar(f);
      expect(textoDe(f.nativeElement)).toContain('Tu contraseña fue actualizada');
      expect((await foro.iniciarSesion('juan_cinefilo', 'Nueva2026!')).ok).toBeTrue();
    });

    it('muestra el error si usuarios-ms no responde al guardar', async () => {
      const f = TestBed.createComponent(Recuperar);
      const r = f.componentInstance;
      r.email.set('juan@cineforo.cl');
      r.paso.set(3);
      r.formPassword.setValue({ nueva: 'Nueva2026!', confirmar: 'Nueva2026!' });
      api.caido = true;
      await r.cambiar();
      await refrescar(f);
      expect(r.exito()).toBe('');
      expect(textoDe(f.nativeElement)).toContain('No se pudo conectar');
    });
  });

  describe('Perfil', () => {
    beforeEach(async () => entrarComo(foro, 'juan_cinefilo'));

    it('muestra los datos del usuario y sus temas', () => {
      const f = TestBed.createComponent(Perfil);
      f.detectChanges();
      const texto = textoDe(f.nativeElement);
      expect(texto).toContain('juan_cinefilo');
      expect(texto).toContain('USUARIO');
      expect(texto).toContain('Severance, la mejor serie');
    });

    it('actualiza el perfil', async () => {
      const f = TestBed.createComponent(Perfil);
      const p = f.componentInstance;
      p.formPerfil.setValue({ email: 'nuevo@cineforo.cl', generoFavorito: 'Terror', bio: 'Me gusta el cine' });
      await p.guardarPerfil();
      expect(p.okPerfil()).toBeTrue();
      expect(foro.sesion.usuario()?.bio).toBe('Me gusta el cine');
      p.formPerfil.controls.email.setValue('maria@cineforo.cl');
      expect(p.formPerfil.controls.email.hasError('emailOcupado')).toBeTrue();
      await p.guardarPerfil();
      expect(p.msgPerfil()).toBe('Perfil actualizado.');
    });

    it('cambia la contrasena y limpia el formulario; informa si la actual es incorrecta', async () => {
      const f = TestBed.createComponent(Perfil);
      const p = f.componentInstance;
      await p.cambiarPassword();
      expect(api.llamadas).not.toContain('actualizarUsuario');
      p.formPass.setValue({ actual: 'Mala2026!', nueva: 'Nueva2026!', confirmar: 'Nueva2026!' });
      await p.cambiarPassword();
      expect(p.msgPass()).toBe('La contraseña actual no es correcta.');
      p.formPass.setValue({ actual: CLAVE, nueva: 'Nueva2026!', confirmar: 'Nueva2026!' });
      await p.cambiarPassword();
      expect(p.okPass()).toBeTrue();
      expect(p.formPass.controls.actual.value).toBe('');
    });

    it('no envia el perfil dos veces mientras procesa', async () => {
      const p = TestBed.createComponent(Perfil).componentInstance;
      const primero = p.guardarPerfil();
      await p.guardarPerfil();
      await primero;
      expect(api.llamadas.filter(l => l === 'actualizarUsuario').length).toBe(1);
    });
  });
});
