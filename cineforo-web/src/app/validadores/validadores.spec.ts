import { FormControl, FormGroup } from '@angular/forms';
import { camposIguales, edadMinima, noDebeExistir, passwordSegura, REGLAS_PASSWORD, sinSoloEspacios } from './validadores';

describe('Validadores personalizados', () => {
  describe('passwordSegura', () => {
    const validar = (v: string | null) => passwordSegura()(new FormControl(v));

    it('acepta una contrasena que cumple las 7 reglas', () => {
      expect(validar('Cine2026!')).toBeNull();
    });

    it('deja el campo vacio a "required"', () => {
      expect(validar('')).toBeNull();
      expect(validar(null)).toBeNull();
    });

    it('informa cada regla que no se cumple', () => {
      expect(validar('abc')?.['passwordDebil']).toEqual(['minimo', 'mayuscula', 'numero', 'especial']);
      expect(validar('ABCDEFGH1!')?.['passwordDebil']).toEqual(['minuscula']);
      expect(validar('Cine 2026!')?.['passwordDebil']).toEqual(['espacios']);
      expect(validar('Cine2026!Cine2026!Cine')?.['passwordDebil']).toEqual(['maximo']);
    });

    it('tiene 7 reglas visibles para el usuario', () => {
      expect(REGLAS_PASSWORD.length).toBe(7);
      expect(REGLAS_PASSWORD.every(r => r.texto.length > 0)).toBeTrue();
    });
  });

  it('camposIguales compara contrasena y confirmacion', () => {
    const grupo = new FormGroup({ a: new FormControl('Uno1!'), b: new FormControl('Dos2!') }, { validators: camposIguales('a', 'b') });
    expect(grupo.errors).toEqual({ noCoinciden: true });
    grupo.controls.b.setValue('Uno1!');
    expect(grupo.errors).toBeNull();
    grupo.controls.b.setValue('');
    expect(grupo.errors).toBeNull();
  });

  it('sinSoloEspacios rechaza textos en blanco', () => {
    const validar = (v: unknown) => sinSoloEspacios()(new FormControl(v));
    expect(validar('   ')).toEqual({ soloEspacios: true });
    expect(validar(' hola ')).toBeNull();
    expect(validar('')).toBeNull();
    expect(validar(5)).toBeNull();
  });

  describe('edadMinima', () => {
    const validar = (v: string) => edadMinima(13)(new FormControl(v));
    const haceAnios = (n: number, dias = 0) => {
      const d = new Date();
      d.setFullYear(d.getFullYear() - n);
      d.setDate(d.getDate() + dias);
      return d.toISOString().slice(0, 10);
    };

    it('acepta a quien cumple la edad y rechaza a quien no', () => {
      expect(validar('')).toBeNull();
      expect(validar(haceAnios(20))).toBeNull();
      expect(validar(haceAnios(10))).toEqual({ edadMinima: { requerida: 13 } });
      expect(validar(haceAnios(13, 2))).toEqual({ edadMinima: { requerida: 13 } }); // cumple en 2 dias
    });

    it('rechaza fechas futuras o invalidas', () => {
      expect(validar(haceAnios(-1))).toEqual({ fechaFutura: true });
      expect(validar('no-es-fecha')).toEqual({ fechaInvalida: true });
    });
  });

  it('noDebeExistir usa la funcion de busqueda indicada', () => {
    const validador = noDebeExistir(v => v === 'ocupado', 'nombreOcupado');
    expect(validador(new FormControl('ocupado'))).toEqual({ nombreOcupado: true });
    expect(validador(new FormControl('libre'))).toBeNull();
    expect(validador(new FormControl(''))).toBeNull();
  });
});
