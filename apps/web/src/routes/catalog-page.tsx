import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api";

interface ReferenceItem {
  id: string;
  code: string;
  name: string;
  is_active: boolean;
  decimal_places?: number;
}

interface ProductItem {
  id: string;
  sku: string;
  name: string;
  product_type: string;
  tracking_mode: string;
  sale_price: string;
  minimum_stock: string;
  is_active: boolean;
  category: { id: string; code: string; name: string } | null;
  brand: { id: string; name: string } | null;
  unit: {
    id: string;
    code: string;
    name: string;
    decimal_places: number;
  } | null;
}

interface Collection<T> {
  items: T[];
  total?: number;
}

function ReferenceForm({
  title,
  endpoint,
  hasDescription = false,
}: {
  title: string;
  endpoint: string;
  hasDescription?: boolean;
}) {
  const queryClient = useQueryClient();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const create = useMutation({
    mutationFn: () =>
      apiRequest<{ item: ReferenceItem }>(`catalog/${endpoint}`, {
        method: "POST",
        body: JSON.stringify({ code, name, description: description || null }),
      }),
    onSuccess: async () => {
      setCode("");
      setName("");
      setDescription("");
      await queryClient.invalidateQueries({ queryKey: ["catalog", endpoint] });
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    create.mutate();
  }

  return (
    <form className="reference-form" onSubmit={submit}>
      <h3>{title}</h3>
      <label>
        Código
        <input
          value={code}
          onChange={(event) => setCode(event.target.value)}
          maxLength={64}
          required
        />
      </label>
      <label>
        Nombre
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={120}
          required
        />
      </label>
      {hasDescription && (
        <label>
          Descripción
          <input
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={1000}
          />
        </label>
      )}
      {create.isError && (
        <p className="form-error" role="alert">
          {create.error.message}
        </p>
      )}
      <Button type="submit" disabled={create.isPending}>
        <Plus size={15} />{" "}
        {create.isPending ? "Guardando…" : `Crear ${title.toLowerCase()}`}
      </Button>
    </form>
  );
}

export function CatalogPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [form, setForm] = useState({
    sku: "",
    name: "",
    description: "",
    categoryId: "",
    brandId: "",
    unitId: "",
    productType: "SALEABLE",
    trackingMode: "QUANTITY",
    salePrice: "0.00",
    minimumStock: "0",
  });
  const query = useQuery({
    queryKey: ["catalog", "products", search],
    queryFn: () =>
      apiRequest<Collection<ProductItem>>(
        `catalog/products?limit=100&search=${encodeURIComponent(search)}`,
      ),
  });
  const categories = useQuery({
    queryKey: ["catalog", "categories"],
    queryFn: () => apiRequest<Collection<ReferenceItem>>("catalog/categories"),
  });
  const brands = useQuery({
    queryKey: ["catalog", "brands"],
    queryFn: () => apiRequest<Collection<ReferenceItem>>("catalog/brands"),
  });
  const units = useQuery({
    queryKey: ["catalog", "units"],
    queryFn: () => apiRequest<Collection<ReferenceItem>>("catalog/units"),
  });
  const createProduct = useMutation({
    mutationFn: () =>
      apiRequest<{ item: ProductItem }>("catalog/products", {
        method: "POST",
        body: JSON.stringify({
          ...form,
          brandId: form.brandId || null,
        }),
      }),
    onSuccess: async () => {
      setForm((current) => ({
        ...current,
        sku: "",
        name: "",
        description: "",
      }));
      await queryClient.invalidateQueries({
        queryKey: ["catalog", "products"],
      });
    },
  });

  function update<K extends keyof typeof form>(
    key: K,
    value: (typeof form)[K],
  ) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function submitProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    createProduct.mutate();
  }

  const referenceError = categories.error || brands.error || units.error;

  return (
    <div className="page-content">
      <span className="eyebrow">CATÁLOGO</span>
      <h1>Productos</h1>
      <p className="page-lede">
        Administra los artículos reales que maneja el negocio y define su forma
        de seguimiento.
      </p>

      <div className="section-heading">
        <h2>Referencias de catálogo</h2>
        <span>DATOS BASE</span>
      </div>
      <div className="reference-grid">
        <ReferenceForm title="Categoría" endpoint="categories" hasDescription />
        <ReferenceForm title="Marca" endpoint="brands" />
        <ReferenceForm title="Unidad" endpoint="units" />
      </div>

      <div className="section-heading">
        <h2>Registrar producto</h2>
        <span>CATÁLOGO COMERCIAL</span>
      </div>
      {referenceError && (
        <div className="notice notice-error" role="alert">
          {referenceError.message}
        </div>
      )}
      {(!categories.data?.items.length || !units.data?.items.length) && (
        <div className="notice notice-warning">
          Primero crea al menos una categoría y una unidad para registrar
          productos.
        </div>
      )}
      <form className="product-form" onSubmit={submitProduct}>
        <label>
          SKU
          <input
            value={form.sku}
            onChange={(event) => update("sku", event.target.value)}
            maxLength={64}
            required
          />
        </label>
        <label>
          Nombre
          <input
            value={form.name}
            onChange={(event) => update("name", event.target.value)}
            maxLength={180}
            required
          />
        </label>
        <label>
          Descripción
          <input
            value={form.description}
            onChange={(event) => update("description", event.target.value)}
            maxLength={2000}
          />
        </label>
        <label>
          Categoría
          <select
            value={form.categoryId}
            onChange={(event) => update("categoryId", event.target.value)}
            required
          >
            <option value="">Selecciona categoría</option>
            {categories.data?.items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Marca
          <select
            value={form.brandId}
            onChange={(event) => update("brandId", event.target.value)}
          >
            <option value="">Sin marca</option>
            {brands.data?.items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Unidad
          <select
            value={form.unitId}
            onChange={(event) => update("unitId", event.target.value)}
            required
          >
            <option value="">Selecciona unidad</option>
            {units.data?.items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Tipo
          <select
            value={form.productType}
            onChange={(event) => update("productType", event.target.value)}
          >
            <option value="SALEABLE">Mercancía vendible</option>
            <option value="MATERIAL">Material / insumo</option>
            <option value="REBUILT">Producto reconstruido</option>
          </select>
        </label>
        <label>
          Seguimiento
          <select
            value={form.trackingMode}
            onChange={(event) => update("trackingMode", event.target.value)}
          >
            <option value="QUANTITY">Por cantidad</option>
            <option value="SERIAL">Por número de serie</option>
            <option value="LOT">Por lote</option>
          </select>
        </label>
        <label>
          Precio de venta
          <input
            inputMode="decimal"
            value={form.salePrice}
            onChange={(event) => update("salePrice", event.target.value)}
            pattern="(?:0|[1-9][0-9]{0,11})(?:\.[0-9]{1,2})?"
            required
          />
        </label>
        <label>
          Stock mínimo
          <input
            inputMode="decimal"
            value={form.minimumStock}
            onChange={(event) => update("minimumStock", event.target.value)}
            pattern="(?:0|[1-9][0-9]{0,9})(?:\.[0-9]{1,4})?"
            required
          />
        </label>
        {createProduct.isError && (
          <p className="form-error form-wide" role="alert">
            {createProduct.error.message}
          </p>
        )}
        <div className="form-actions form-wide">
          <Button
            type="submit"
            disabled={
              createProduct.isPending ||
              !categories.data?.items.length ||
              !units.data?.items.length
            }
          >
            <Plus size={15} />
            {createProduct.isPending ? "Guardando…" : "Registrar producto"}
          </Button>
        </div>
      </form>

      <div className="section-heading">
        <h2>Productos registrados</h2>
        <span>
          {query.data
            ? `${query.data.total ?? query.data.items.length} ARTÍCULOS`
            : ""}
        </span>
      </div>
      <div className="table-toolbar">
        <label className="search-field">
          <Search size={16} />
          <input
            aria-label="Buscar SKU"
            placeholder="Buscar por SKU"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
      </div>
      {query.isPending && <div className="notice">Cargando productos…</div>}
      {query.isError && (
        <div className="notice notice-error" role="alert">
          {query.error.message}
        </div>
      )}
      {query.data && query.data.items.length === 0 && (
        <div className="empty-state">
          No hay productos registrados con estos criterios.
        </div>
      )}
      {query.data && query.data.items.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>SKU</th>
                <th>Producto</th>
                <th>Categoría</th>
                <th>Seguimiento</th>
                <th>Precio</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {query.data.items.map((item) => (
                <tr key={item.id}>
                  <td className="code-cell">{item.sku}</td>
                  <td>
                    <strong>{item.name}</strong>
                    <small>
                      {item.brand?.name ?? "Sin marca"} ·{" "}
                      {item.unit?.name ?? "—"}
                    </small>
                  </td>
                  <td>{item.category?.name ?? "—"}</td>
                  <td>
                    {item.tracking_mode === "QUANTITY"
                      ? "Cantidad"
                      : item.tracking_mode === "SERIAL"
                        ? "Serie"
                        : "Lote"}
                  </td>
                  <td>{item.sale_price} MXN</td>
                  <td>
                    <span
                      className={
                        item.is_active
                          ? "status-pill"
                          : "status-pill status-inactive"
                      }
                    >
                      {item.is_active ? "Activo" : "Inactivo"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
