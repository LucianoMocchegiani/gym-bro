import { BadRequestException } from '@nestjs/common';
import { validateProductAttributes } from './product-attributes';

const definitions = [
  {
    id: 'text-id',
    key: 'material',
    label: 'Material',
    value_type: 'TEXT' as const,
    required: true,
  },
  {
    id: 'number-id',
    key: 'capacity',
    label: 'Capacidad',
    value_type: 'NUMBER' as const,
    required: false,
  },
  {
    id: 'boolean-id',
    key: 'waterproof',
    label: 'Impermeable',
    value_type: 'BOOLEAN' as const,
    required: false,
  },
];

describe('validateProductAttributes', () => {
  it('normalizes valid values and preserves false and zero', () => {
    expect(
      validateProductAttributes(definitions, {
        material: '  acero  ',
        capacity: 0,
        waterproof: false,
      }),
    ).toEqual([
      { definitionId: 'text-id', value: 'acero' },
      { definitionId: 'number-id', value: 0 },
      { definitionId: 'boolean-id', value: false },
    ]);
  });

  it('rejects unknown keys and values with the wrong type', () => {
    expect(() =>
      validateProductAttributes(definitions, { material: 'Acero', other: 'x' }),
    ).toThrow(BadRequestException);
    expect(() =>
      validateProductAttributes(definitions, {
        material: 'Acero',
        capacity: 'large',
      }),
    ).toThrow(BadRequestException);
  });

  it('requires configured values and caps text length', () => {
    expect(() => validateProductAttributes(definitions, {})).toThrow(
      BadRequestException,
    );
    expect(() =>
      validateProductAttributes(definitions, {
        material: 'x'.repeat(2001),
      }),
    ).toThrow(BadRequestException);
  });
});
