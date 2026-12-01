import { BadRequestException } from '@nestjs/common';

type Definition = {
  id: string;
  key: string;
  label: string;
  value_type: 'TEXT' | 'NUMBER' | 'BOOLEAN';
  required: boolean;
};

export type ProductAttributeValue = {
  definitionId: string;
  value: string | number | boolean;
};

export function validateProductAttributes(
  definitions: Definition[],
  values: Record<string, unknown>,
): ProductAttributeValue[] {
  if (
    !values ||
    typeof values !== 'object' ||
    Array.isArray(values) ||
    Object.keys(values).length > 100
  ) {
    throw new BadRequestException('Los atributos del producto no son válidos.');
  }
  const byKey = new Map(
    definitions.map((definition) => [definition.key, definition]),
  );
  const unknown = Object.keys(values).find((key) => !byKey.has(key));
  if (unknown) {
    throw new BadRequestException(`El atributo "${unknown}" no está definido.`);
  }

  const result: ProductAttributeValue[] = [];
  for (const definition of definitions) {
    const raw = values[definition.key];
    const value = typeof raw === 'string' ? raw.trim() : raw;
    if (value === undefined || value === null || value === '') {
      if (definition.required) {
        throw new BadRequestException(
          `El atributo "${definition.label}" es obligatorio.`,
        );
      }
      continue;
    }
    const valid =
      (definition.value_type === 'TEXT' &&
        typeof value === 'string' &&
        value.length <= 2000) ||
      (definition.value_type === 'NUMBER' &&
        typeof value === 'number' &&
        Number.isFinite(value)) ||
      (definition.value_type === 'BOOLEAN' && typeof value === 'boolean');
    if (!valid) {
      throw new BadRequestException(
        `El valor del atributo "${definition.label}" no es válido.`,
      );
    }
    result.push({ definitionId: definition.id, value });
  }
  return result;
}
