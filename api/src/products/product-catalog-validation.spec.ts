import { BadRequestException } from '@nestjs/common';
import { assertCompleteDimensions } from './product-catalog-validation';

describe('assertCompleteDimensions', () => {
  it('allows dimensions to be omitted or supplied together', () => {
    expect(() => assertCompleteDimensions(null, null, null)).not.toThrow();
    expect(() => assertCompleteDimensions(100, 200, 300)).not.toThrow();
  });

  it('rejects partial package dimensions', () => {
    expect(() => assertCompleteDimensions(100, null, null)).toThrow(
      BadRequestException,
    );
  });
});
