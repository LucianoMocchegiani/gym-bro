'use client';

import { FormEvent, useState } from 'react';
import { ApiClientError } from '@/lib/api/client';
import { createCustomer, createMember } from '@/lib/api/members';
import type { CustomerSummary, MemberDetail } from '@/lib/api/members';
import { ImageUpload, uploadImageToApi } from '@/components/ImageUpload';

/**
 * Formulario compartido de alta para afiliados y clientes, usable en modal.
 */
export function MemberCreateForm({
  onSuccess,
  onCancel,
  mode = 'member',
}: {
  onSuccess: (created: MemberDetail | CustomerSummary) => void;
  onCancel?: () => void;
  mode?: 'member' | 'customer';
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [document, setDocument] = useState('');
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [imageWarning, setImageWarning] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setImageWarning(null);
    try {
      let finalImageUrl = imageUrl;
      if (imageFile) {
        try {
          finalImageUrl = await uploadImageToApi(imageFile, 'members');
        } catch (imgErr) {
          finalImageUrl = null;
          setImageWarning(
            imgErr instanceof Error
              ? `Imagen no subida: ${imgErr.message}`
              : 'Imagen no subida',
          );
        }
      }
      const input = {
        name: name.trim(),
        email: email.trim(),
        password: password || undefined,
        phone: phone.trim() || undefined,
      };
      const created = mode === 'customer'
        ? await createCustomer(input)
        : await createMember({
            ...input,
            document: document.trim() || undefined,
            imageUrl: finalImageUrl ?? undefined,
          });
      onSuccess(created);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : `No se pudo crear el ${mode === 'customer' ? 'cliente' : 'afiliado'}`,
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="admin-form" onSubmit={(e) => void onSubmit(e)}>
      <label>
        Nombre
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          minLength={2}
        />
      </label>
      <label>
        Email
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
      </label>
      <label>
        Contraseña inicial (opcional)
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          minLength={8}
          autoComplete="new-password"
        />
        <span className="muted small">
          Vacío: entra con ChangeMe123! y la app le avisa que la cambie. Si
          ya tiene cuenta Faciliter, conserva la suya.
        </span>
      </label>
      <label>
        Teléfono
        <input value={phone} onChange={(e) => setPhone(e.target.value)} />
      </label>
      {mode === 'member' ? (
        <>
          <label>
            Documento
            <input
              value={document}
              onChange={(e) => setDocument(e.target.value)}
            />
          </label>
          <ImageUpload
            value={imageUrl}
            onFileSelect={setImageFile}
            onClear={() => { setImageUrl(null); setImageFile(null); }}
            label="Foto de perfil"
          />
          {imageWarning ? <p className="warn">{imageWarning}</p> : null}
        </>
      ) : null}
      {error ? <p className="error">{error}</p> : null}

      <div className="admin-modal-actions">
        {onCancel ? (
          <button
            type="button"
            className="btn ghost"
            onClick={onCancel}
            disabled={busy}
          >
            Cancelar
          </button>
        ) : null}
        <button type="submit" className="btn" disabled={busy}>
          {busy ? 'Guardando…' : `Crear ${mode === 'customer' ? 'cliente' : 'afiliado'}`}
        </button>
      </div>
    </form>
  );
}
