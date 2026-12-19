import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';

export const BRAND_IMAGE_SIZE = { width: 1200, height: 630 };
export const BRAND_IMAGE_ALT =
  'Faciliter — software de afiliaciones para gyms, clubes y estudios';

const BG = '#0a0a0a';

/**
 * Preview al compartir (Open Graph / Twitter), 1200×630 a sangre.
 *
 * @remarks Se genera en el build con el lockup (mark + wordmark + slogan) que
 * se recorta al contenido del PNG original para que no quede un marco vacío.
 */
export async function renderBrandImage(): Promise<ImageResponse> {
  const lockup = await readFile(
    join(process.cwd(), 'assets', 'faciliter-logo-slogan.png'),
  );
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: BG,
        }}
      >
        <img
          height={480}
          src={`data:image/png;base64,${lockup.toString('base64')}`}
        />
      </div>
    ),
    BRAND_IMAGE_SIZE,
  );
}
