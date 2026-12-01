"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ApiClientError } from "@/lib/api/client";
import {
  createProductAttributeDefinition,
  listProductCategories,
  type ProductCategory,
} from "@/lib/api/products";

export function ProductAttributeDefinitionForm({
  onSuccess,
  onCancel,
}: {
  onSuccess: () => void;
  onCancel: () => void;
}) {
  const [categories, setCategories] = useState<ProductCategory[]>([]);
  const [categoryCode, setCategoryCode] = useState("");
  const [key, setKey] = useState("");
  const [label, setLabel] = useState("");
  const [valueType, setValueType] = useState<"TEXT" | "NUMBER" | "BOOLEAN">(
    "TEXT",
  );
  const [required, setRequired] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void listProductCategories()
      .then(setCategories)
      .catch(() => setError("No se pudieron cargar las categorías."));
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await createProductAttributeDefinition({
        categoryCode: categoryCode || null,
        key: key.trim().toLowerCase(),
        label: label.trim(),
        valueType,
        required,
      });
      onSuccess();
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "No se pudo guardar el atributo.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="admin-form" onSubmit={(event) => void submit(event)}>
      <label>
        Alcance
        <select
          value={categoryCode}
          onChange={(event) => setCategoryCode(event.target.value)}
        >
          <option value="">Todos los rubros</option>
          {categories.map((category) => (
            <option key={category.code} value={category.code}>
              {category.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Clave (sin espacios)
        <input
          value={key}
          onChange={(event) => setKey(event.target.value)}
          required
          pattern="[a-z][a-z0-9_]{0,63}"
          maxLength={64}
        />
      </label>
      <label>
        Nombre visible
        <input
          value={label}
          onChange={(event) => setLabel(event.target.value)}
          required
          maxLength={120}
        />
      </label>
      <label>
        Tipo de dato
        <select
          value={valueType}
          onChange={(event) =>
            setValueType(event.target.value as typeof valueType)
          }
        >
          <option value="TEXT">Texto</option>
          <option value="NUMBER">Número</option>
          <option value="BOOLEAN">Sí / No</option>
        </select>
      </label>
      <label className="checkbox-label">
        <input
          type="checkbox"
          checked={required}
          onChange={(event) => setRequired(event.target.checked)}
        />
        Obligatorio para productos de este alcance
      </label>
      <p className="muted small">
        La clave queda reservada para este tenant y no se puede reutilizar.
      </p>
      {error ? <p className="error">{error}</p> : null}
      <div className="form-actions">
        <button type="button" className="btn ghost" onClick={onCancel}>
          Cancelar
        </button>
        <button type="submit" className="primary" disabled={busy}>
          {busy ? "Guardando…" : "Crear atributo"}
        </button>
      </div>
    </form>
  );
}
