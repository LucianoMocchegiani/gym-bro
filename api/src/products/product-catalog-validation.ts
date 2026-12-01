import { BadRequestException } from '@nestjs/common';

export function assertCompleteDimensions(
  lengthMm: number | null | undefined,
  widthMm: number | null | undefined,
  heightMm: number | null | undefined,
): void {
  const provided = [lengthMm, widthMm, heightMm].filter(
    (value) => value !== undefined && value !== null,
  ).length;
  if (provided !== 0 && provided !== 3) {
    throw new BadRequestException(
      'Indicá largo, ancho y alto juntos para las dimensiones.',
    );
  }
}
