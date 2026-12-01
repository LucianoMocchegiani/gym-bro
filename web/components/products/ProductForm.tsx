"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ImageUpload } from "@/components/ImageUpload";
import { ApiClientError } from "@/lib/api/client";
import {
  createProduct,
  listProductAttributeDefinitions,
  listProductCategories,
  updateProduct,
  uploadProductImage,
  type ProductAttributeDefinition,
  type ProductCategory,
  type ProductDetail,
} from "@/lib/api/products";

const asNumber = (value: string) => (value === "" ? null : Number(value));

export function ProductForm({
  product,
  onSuccess,
  onCancel,
}: {
  product?: ProductDetail;
  onSuccess: () => void;
  onCancel: () => void;
}) {
  const [categories, setCategories] = useState<ProductCategory[]>([]);
  const [definitions, setDefinitions] = useState<ProductAttributeDefinition[]>(
    [],
  );
  const [categoryCode, setCategoryCode] = useState(product?.categoryCode ?? "");
  const [name, setName] = useState(product?.name ?? "");
  const [description, setDescription] = useState(product?.description ?? "");
  const [price, setPrice] = useState(product ? String(product.price) : "");
  const [sku, setSku] = useState(product?.sku ?? "");
  const [brand, setBrand] = useState(product?.brand ?? "");
  const [model, setModel] = useState(product?.model ?? "");
  const [gtin, setGtin] = useState(product?.gtin ?? "");
  const [weightGrams, setWeightGrams] = useState(
    product?.weightGrams ? String(product.weightGrams) : "",
  );
  const [lengthMm, setLengthMm] = useState(
    product?.lengthMm ? String(product.lengthMm) : "",
  );
  const [widthMm, setWidthMm] = useState(
    product?.widthMm ? String(product.widthMm) : "",
  );
  const [heightMm, setHeightMm] = useState(
    product?.heightMm ? String(product.heightMm) : "",
  );
  const [attributes, setAttributes] = useState<
    Record<string, string | number | boolean>
  >(product?.attributes ?? {});
  const [imageUrl, setImageUrl] = useState<string | null>(
    product?.imageUrl ?? null,
  );
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [active, setActive] = useState(product?.active ?? true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadingDefinitions, setLoadingDefinitions] = useState(true);

  useEffect(() => {
    void listProductCategories()
      .then(setCategories)
      .catch((err: unknown) =>
        setError(
          err instanceof ApiClientError
            ? err.message
            : "No se pudieron cargar las categorías.",
        ),
      );
  }, []);

  useEffect(() => {
    let cancelled = false;
    void listProductAttributeDefinitions(categoryCode || undefined)
      .then((items) => {
        if (cancelled) return;
        setDefinitions(items);
        const keys = new Set(items.map((item) => item.key));
        setAttributes((current) => {
          const next = Object.fromEntries(
            Object.entries(current).filter(([key]) => keys.has(key)),
          );
          for (const definition of items) {
            if (
              definition.valueType === "BOOLEAN" &&
              next[definition.key] === undefined
            ) {
              next[definition.key] = false;
            }
          }
          return next;
        });
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(
            err instanceof ApiClientError
              ? err.message
              : "No se pudieron cargar los atributos.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingDefinitions(false);
      });
    return () => {
      cancelled = true;
    };
  }, [categoryCode]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const finalImageUrl = imageFile
        ? await uploadProductImage(imageFile)
        : imageUrl;
      const input = {
        categoryCode,
        name: name.trim(),
        description: description.trim() || null,
        price: Number(price),
        imageUrl: finalImageUrl,
        sku: sku.trim() || null,
        brand: brand.trim() || null,
        model: model.trim() || null,
        gtin: gtin.trim() || null,
        weightGrams: asNumber(weightGrams),
        lengthMm: asNumber(lengthMm),
        widthMm: asNumber(widthMm),
        heightMm: asNumber(heightMm),
        attributes,
      };
      if (product) {
        await updateProduct(product.id, {
          ...input,
          categoryCode: categoryCode || null,
          active,
        });
      } else {
        await createProduct(input);
      }
      onSuccess();
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "No se pudo guardar el producto.",
      );
    } finally {
      setBusy(false);
    }
  }

  function setAttribute(key: string, value: string | number | boolean | null) {
    setAttributes((current) => {
      const next = { ...current };
      if (value === null) delete next[key];
      else next[key] = value;
      return next;
    });
  }

  return (
    <form className="admin-form" onSubmit={(event) => void submit(event)}>
      <label>
        Categoría
        <select
          value={categoryCode}
          onChange={(event) => {
            setLoadingDefinitions(true);
            setCategoryCode(event.target.value);
          }}
          required={!product}
        >
          <option value="">
            {product ? "Sin categoría" : "Elegí una categoría"}
          </option>
          {categories.map((category) => (
            <option key={category.code} value={category.code}>
              {category.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Nombre
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          required
          minLength={2}
          maxLength={120}
        />
      </label>
      <label>
        Descripción
        <textarea
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          rows={3}
          maxLength={1000}
        />
      </label>
      <ImageUpload
        value={imageUrl}
        onFileSelect={setImageFile}
        onClear={() => {
          setImageUrl(null);
          setImageFile(null);
        }}
        label="Imagen del producto"
      />
      <label>
        Precio (ARS)
        <input
          type="number"
          min={0}
          step={1}
          value={price}
          onChange={(event) => setPrice(event.target.value)}
          required
        />
      </label>
      <label>
        SKU interno
        <input
          value={sku}
          onChange={(event) => setSku(event.target.value)}
          maxLength={64}
        />
      </label>
      <label>
        Marca
        <input
          value={brand}
          onChange={(event) => setBrand(event.target.value)}
          maxLength={120}
        />
      </label>
      <label>
        Modelo
        <input
          value={model}
          onChange={(event) => setModel(event.target.value)}
          maxLength={120}
        />
      </label>
      <label>
        Código de barras (GTIN)
        <input
          inputMode="numeric"
          value={gtin}
          onChange={(event) => setGtin(event.target.value)}
          pattern="(\\d{8}|\\d{12,14})"
          maxLength={14}
        />
      </label>
      <label>
        Peso (gramos)
        <input
          type="number"
          min={1}
          step={1}
          value={weightGrams}
          onChange={(event) => setWeightGrams(event.target.value)}
        />
      </label>
      <fieldset>
        <legend>Dimensiones del paquete (milímetros)</legend>
        <label>
          Largo
          <input
            type="number"
            min={1}
            value={lengthMm}
            onChange={(e) => setLengthMm(e.target.value)}
          />
        </label>
        <label>
          Ancho
          <input
            type="number"
            min={1}
            value={widthMm}
            onChange={(e) => setWidthMm(e.target.value)}
          />
        </label>
        <label>
          Alto
          <input
            type="number"
            min={1}
            value={heightMm}
            onChange={(e) => setHeightMm(e.target.value)}
          />
        </label>
      </fieldset>
      {definitions.length ? (
        <fieldset>
          <legend>Atributos del producto</legend>
          {definitions.map((definition) => (
            <label key={definition.id}>
              {definition.label}
              {definition.valueType === "BOOLEAN" ? (
                <input
                  type="checkbox"
                  checked={attributes[definition.key] === true}
                  onChange={(event) =>
                    setAttribute(definition.key, event.target.checked)
                  }
                />
              ) : (
                <input
                  type={definition.valueType === "NUMBER" ? "number" : "text"}
                  value={String(attributes[definition.key] ?? "")}
                  onChange={(event) =>
                    setAttribute(
                      definition.key,
                      event.target.value === ""
                        ? null
                        : definition.valueType === "NUMBER"
                          ? Number(event.target.value)
                          : event.target.value,
                    )
                  }
                  required={definition.required}
                />
              )}
            </label>
          ))}
        </fieldset>
      ) : loadingDefinitions ? (
        <p className="muted small">Cargando atributos…</p>
      ) : null}
      {product ? (
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={active}
            onChange={(event) => setActive(event.target.checked)}
          />
          Producto activo
        </label>
      ) : null}
      <p className="muted small">
        El stock inicial es 0. Cargá existencias desde el historial de stock.
      </p>
      {error ? <p className="error">{error}</p> : null}
      <div className="form-actions">
        <button type="button" className="btn ghost" onClick={onCancel}>
          Cancelar
        </button>
        <button
          type="submit"
          className="primary"
          disabled={busy || loadingDefinitions}
        >
          {busy ? "Guardando…" : product ? "Guardar cambios" : "Crear producto"}
        </button>
      </div>
    </form>
  );
}
