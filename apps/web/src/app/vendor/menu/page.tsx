"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  CheckCircle2,
  ClipboardList,
  Loader2,
  Package,
  Pencil,
  Plus,
  Search,
  Trash2,
  XCircle,
} from "lucide-react";
import { RoleGuard } from "@/components/RoleGuard";
import { VendorProductEditor, type VendorProductRecord } from "@/components/VendorProductEditor";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import {
  WorkspaceEmpty,
  WorkspaceError,
  WorkspaceLoading,
  WorkspaceStat,
  WorkspaceStatus,
} from "@/components/WorkspaceUi";
import { api } from "@/lib/api";
import { vendorCategoryLabel, type VendorCategory } from "@/lib/marketplace";
import { errorMessage, formatPesewas, statusLabel } from "@/lib/workspace";

type VendorProfile = {
  id: string;
  name: string;
  category: VendorCategory;
  slug: string;
  description: string | null;
  image_url: string | null;
  address: string | null;
  commission_rate: number | string;
  is_active: boolean;
  is_verified: boolean;
};

type VendorProduct = VendorProductRecord & {
  is_active: boolean;
};

type AvailabilityUpdate = {
  id: string;
  productName: string;
  is_available: boolean;
};

type AvailabilityResponse = {
  id: string;
  is_available: boolean;
};

type InventoryResponse = {
  id: string;
  stock_quantity: number | null;
};

type FulfillmentDraft = {
  weight: string;
  packageSize: string;
  isFragile: string;
};

type FulfillmentValues = Pick<VendorProduct, "weight_kg" | "package_size" | "is_fragile">;

type FulfillmentUpdate = FulfillmentValues & {
  id: string;
  productName: string;
};

export default function VendorMenuPage() {
  return (
    <RoleGuard role="vendor">
      <WorkspaceShell role="vendor">
        <VendorMenuContent />
      </WorkspaceShell>
    </RoleGuard>
  );
}

function VendorMenuContent() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [stockDrafts, setStockDrafts] = useState<Record<string, string>>({});
  const [fulfillmentDrafts, setFulfillmentDrafts] = useState<Record<string, FulfillmentDraft>>({});
  const [editor, setEditor] = useState<{ product: VendorProductRecord | null } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const profileQuery = useQuery({
    queryKey: ["vendor-profile"],
    queryFn: async () => {
      const { data } = await api.get<VendorProfile>("/vendor/profile");
      return data;
    },
    staleTime: 60_000,
  });

  const productsQuery = useQuery({
    queryKey: ["vendor-products"],
    queryFn: async () => {
      const { data } = await api.get<VendorProduct[]>("/vendor/products");
      return data;
    },
    staleTime: 30_000,
  });

  const updateAvailability = useMutation({
    mutationFn: async ({ id, is_available }: AvailabilityUpdate) => {
      const { data } = await api.patch<AvailabilityResponse>(`/vendor/products/${id}/availability`, {
        is_available,
      });
      return data;
    },
    onMutate: () => setNotice(null),
    onSuccess: (data, variables) => {
      queryClient.setQueryData<VendorProduct[]>(["vendor-products"], (current) =>
        current?.map((product) =>
          product.id === data.id ? { ...product, is_available: data.is_available } : product,
        ),
      );
      setNotice(
        `${variables.productName} is now ${statusLabel(data.is_available ? "available" : "unavailable")}.`,
      );
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: ["vendor-products"] }),
        queryClient.invalidateQueries({ queryKey: ["products"] }),
        queryClient.invalidateQueries({ queryKey: ["checkout-products"] }),
      ]);
    },
  });

  const updateInventory = useMutation({
    mutationFn: async ({ id, stockQuantity }: { id: string; stockQuantity: number | null }) => {
      const { data } = await api.patch<InventoryResponse>(`/vendor/products/${id}/inventory`, {
        stock_quantity: stockQuantity,
      });
      return data;
    },
    onMutate: () => setNotice(null),
    onSuccess: (data) => {
      queryClient.setQueryData<VendorProduct[]>(["vendor-products"], (current) =>
        current?.map((product) =>
          product.id === data.id ? { ...product, stock_quantity: data.stock_quantity } : product,
        ),
      );
      setStockDrafts((current) => {
        const next = { ...current };
        delete next[data.id];
        return next;
      });
      setNotice(data.stock_quantity === null ? "Inventory is now uncapped." : `Inventory updated to ${data.stock_quantity}.`);
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: ["vendor-products"] }),
        queryClient.invalidateQueries({ queryKey: ["products"] }),
        queryClient.invalidateQueries({ queryKey: ["checkout-products"] }),
      ]);
    },
  });

  const updateFulfillment = useMutation({
    mutationFn: async ({ id, weight_kg, package_size, is_fragile }: FulfillmentUpdate) => {
      const { data } = await api.patch<VendorProduct>(`/vendor/products/${id}/fulfillment`, {
        weight_kg,
        package_size,
        is_fragile,
      });
      return data;
    },
    onMutate: () => setNotice(null),
    onSuccess: (data, variables) => {
      queryClient.setQueryData<VendorProduct[]>(["vendor-products"], (current) =>
        current?.map((product) => product.id === data.id ? { ...product, ...data } : product),
      );
      setFulfillmentDrafts((current) => {
        const next = { ...current };
        delete next[data.id];
        return next;
      });
      setNotice(`${variables.productName} fulfilment details saved.`);
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: ["vendor-products"] }),
        queryClient.invalidateQueries({ queryKey: ["products"] }),
        queryClient.invalidateQueries({ queryKey: ["checkout-products"] }),
      ]);
    },
  });

  const deleteProduct = useMutation({
    mutationFn: async (product: VendorProduct) => {
      await api.delete(`/vendor/products/${product.id}`);
      return product;
    },
    onMutate: () => setActionError(null),
    onSuccess: (product) => {
      queryClient.setQueryData<VendorProduct[]>(["vendor-products"], (current) =>
        current?.filter((candidate) => candidate.id !== product.id),
      );
      setNotice(`${product.name} was removed from your catalog.`);
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: ["vendor-products"] }),
        queryClient.invalidateQueries({ queryKey: ["products"] }),
        queryClient.invalidateQueries({ queryKey: ["checkout-products"] }),
      ]);
    },
    onError: (requestError) => setActionError(errorMessage(requestError)),
  });

  const requestDelete = (product: VendorProduct) => {
    if (
      window.confirm(
        `Remove "${product.name}" from your public catalog? Existing orders are not affected.`,
      )
    ) {
      deleteProduct.mutate(product);
    }
  };

  const handleSaved = (saved: VendorProductRecord, created: boolean) => {
    setEditor(null);
    setNotice(created ? `${saved.name} was added to your catalog.` : `${saved.name} was updated.`);
    queryClient.setQueryData<VendorProduct[]>(["vendor-products"], (current) => {
      if (!current) return current;
      return created
        ? [{ ...saved, is_active: true }, ...current]
        : current.map((product) =>
            product.id === saved.id ? { ...product, ...saved, is_active: product.is_active } : product,
          );
    });
    queryClient.invalidateQueries({ queryKey: ["vendor-products"] });
    queryClient.invalidateQueries({ queryKey: ["products"] });
    queryClient.invalidateQueries({ queryKey: ["checkout-products"] });
  };

  const heading = (
    <header className="workspace-heading">
      <div>
        <div className="workspace-eyebrow">Vendor workspace</div>
        <h1>Catalog &amp; availability</h1>
        <p>
          {profileQuery.data
            ? `${profileQuery.data.name} · Keep your catalog, stock, fulfilment details and availability ready for orders.`
            : "Keep your catalog, stock, fulfilment details and availability ready for orders."}
        </p>
      </div>
      <div className="workspace-heading-actions">
        {profileQuery.data && (
          <>
            <span className="status-badge">{vendorCategoryLabel(profileQuery.data.category)}</span>
            <WorkspaceStatus status={profileQuery.data.is_verified ? "verified" : "unverified"} />
          </>
        )}
        <Link href="/vendor" className="role-secondary-button">
          <ArrowLeft size={16} aria-hidden="true" /> Overview
        </Link>
      </div>
    </header>
  );

  if (profileQuery.isLoading || productsQuery.isLoading) {
    return <>{heading}<WorkspaceLoading /></>;
  }

  const products = productsQuery.data ?? [];
  const normalizedSearch = search.trim().toLowerCase();
  const filteredProducts = products.filter((product) =>
    [product.name, product.category, product.description, product.package_size].some((value) =>
      value?.toLowerCase().includes(normalizedSearch),
    ),
  );
  const availableCount = products.filter((product) => product.is_available).length;
  const unavailableCount = products.length - availableCount;
  const productsReady = productsQuery.isSuccess;

  return (
    <>
      {heading}
      {profileQuery.isError && (
        <WorkspaceError message={`Could not load your store profile. ${errorMessage(profileQuery.error)}`} />
      )}
      {notice && <div className="success-banner" role="status">{notice}</div>}

      <section className="stat-grid" aria-label="Listing statistics">
        <WorkspaceStat
          label="Total listings"
          value={productsReady ? products.length : "—"}
          detail="All products and services"
          icon={ClipboardList}
        />
        <WorkspaceStat
          label="Available"
          value={productsReady ? availableCount : "—"}
          detail="Marked available"
          icon={CheckCircle2}
        />
        <WorkspaceStat
          label="Unavailable"
          value={productsReady ? unavailableCount : "—"}
          detail="Marked unavailable"
          icon={XCircle}
        />
        <WorkspaceStat
          label="Active listings"
          value={productsReady ? products.filter((product) => product.is_active).length : "—"}
          detail="Currently active in the catalog"
          icon={Package}
        />
      </section>

      <section className="panel" aria-labelledby="products-heading">
        <div className="panel-header flex-wrap">
          <div>
            <h2 id="products-heading">Products &amp; services</h2>
            <p>
              {productsReady
                ? `${filteredProducts.length} of ${products.length} listings`
                : "Your store catalog"}
            </p>
          </div>
          {productsQuery.isSuccess && (
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
              <label className="relative w-full sm:w-72">
                <span className="sr-only">Search listings</span>
                <Search
                  size={15}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[color:var(--text-muted)]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  className="auth-input w-full pl-9"
                  placeholder="Search listings or categories"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </label>
              <button
                type="button"
                className="roadman-btn-primary px-4 py-2.5 text-xs"
                onClick={() => setEditor({ product: null })}
              >
                <Plus size={15} /> Add listing
              </button>
            </div>
          )}
        </div>

        {actionError && <div className="error-banner mx-6 mb-4" role="alert">{actionError}</div>}

        {productsQuery.isError ? (
          <div className="panel-body">
            <WorkspaceError message={`Could not load listings. ${errorMessage(productsQuery.error)}`} />
          </div>
        ) : products.length === 0 ? (
          <WorkspaceEmpty
            icon={Package}
            title="No listings yet"
            description="Products and services added to your store will appear here with inventory, fulfilment and availability controls."
          />
        ) : filteredProducts.length === 0 ? (
          <WorkspaceEmpty
            icon={Search}
            title="No matching listings"
            description="Try a different listing name or category."
          />
        ) : (
          <div
            className="data-table-wrap"
            role="region"
            aria-label="Vendor listings table"
            tabIndex={0}
          >
            <table className="data-table">
              <caption className="sr-only">Listings, pricing, status, inventory, fulfilment and availability</caption>
              <thead>
                <tr>
                  <th scope="col">Listing</th>
                  <th scope="col">Category</th>
                  <th scope="col">Price</th>
                  <th scope="col">Status</th>
                  <th scope="col">Inventory</th>
                  <th scope="col">Fulfilment</th>
                  <th scope="col">Availability</th>
                </tr>
              </thead>
              <tbody>
                {filteredProducts.map((product) => {
                  const isMutating =
                    updateAvailability.isPending && updateAvailability.variables?.id === product.id;
                  const availabilityLabel = statusLabel(
                    product.is_available ? "available" : "unavailable",
                  );
                  const stockDraft = stockDrafts[product.id] ?? (product.stock_quantity?.toString() ?? "");
                  const parsedStock = stockDraft.trim() === "" ? null : Number(stockDraft);
                  const inventoryPending = updateInventory.isPending && updateInventory.variables?.id === product.id;
                  const inventoryChanged = parsedStock !== product.stock_quantity;

                  const fulfillmentDraft = fulfillmentDrafts[product.id] ?? {
                    weight: product.weight_kg?.toString() ?? "",
                    packageSize: product.package_size ?? "",
                    isFragile: product.is_fragile ? "true" : "false",
                  };
                  const parsedWeight = fulfillmentDraft.weight.trim() === "" ? null : Number(fulfillmentDraft.weight);
                  const parsedFragile = fulfillmentDraft.isFragile === "" ? null : fulfillmentDraft.isFragile === "true";
                  const savedFulfillment: FulfillmentValues = {
                    weight_kg: product.weight_kg,
                    package_size: product.package_size,
                    is_fragile: product.is_fragile,
                  };
                  const fulfillmentChanged = parsedWeight !== savedFulfillment.weight_kg
                    || (fulfillmentDraft.packageSize.trim() || null) !== savedFulfillment.package_size
                    || parsedFragile !== savedFulfillment.is_fragile;
                  const fulfillmentPending = updateFulfillment.isPending && updateFulfillment.variables?.id === product.id;
                  const fulfillmentInvalid = parsedWeight !== null
                    && (!Number.isFinite(parsedWeight) || parsedWeight < 0 || parsedWeight > 500)
                    || fulfillmentDraft.packageSize.length > 24
                    || parsedFragile === null;
                  const savedWeightLabel = product.weight_kg === null ? "Not set" : `${product.weight_kg} kg`;
                  const submitFulfillment = (event: React.FormEvent<HTMLFormElement>) => {
                    event.preventDefault();
                    updateFulfillment.mutate({
                      id: product.id,
                      productName: product.name,
                      weight_kg: parsedWeight,
                      package_size: fulfillmentDraft.packageSize.trim() || null,
                      is_fragile: parsedFragile ?? product.is_fragile,
                    });
                  };

                  return (
                    <tr key={product.id}>
                      <td>
                        <div className="flex min-w-[220px] items-center gap-3">
                          {product.image_url ? (
                            <span className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-[color:var(--bg-soft)]">
                              <Image
                                src={product.image_url}
                                alt={product.name}
                                width={40}
                                height={40}
                                sizes="40px"
                                unoptimized
                                className="h-full w-full object-cover"
                              />
                            </span>
                          ) : (
                            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[color:var(--bg-soft)] text-[color:var(--text-muted)]">
                              <Package size={18} aria-hidden="true" />
                            </span>
                          )}
                          <div className="min-w-0">
                            <strong>{product.name}</strong>
                            <span className="mt-1 block max-w-[240px] truncate text-[10px] text-[color:var(--text-muted)]">
                              {product.description || "No description"}
                            </span>
                            <div className="mt-2 flex items-center gap-1.5">
                              <button
                                type="button"
                                className="table-action inline-flex items-center gap-1"
                                onClick={() => setEditor({ product })}
                              >
                                <Pencil size={11} aria-hidden="true" /> Edit
                              </button>
                              <button
                                type="button"
                                className="table-action inline-flex items-center gap-1 text-[color:var(--roadman-red)]"
                                disabled={deleteProduct.isPending && deleteProduct.variables?.id === product.id}
                                onClick={() => requestDelete(product)}
                              >
                                {deleteProduct.isPending && deleteProduct.variables?.id === product.id ? (
                                  <Loader2 size={11} className="animate-spin" aria-hidden="true" />
                                ) : (
                                  <Trash2 size={11} aria-hidden="true" />
                                )}
                                Remove
                              </button>
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>{product.category || "Uncategorised"}</td>
                      <td><strong>{formatPesewas(product.price_pesewas)}</strong></td>
                      <td>
                        <WorkspaceStatus status={product.is_active ? "active" : "inactive"} />
                      </td>
                      <td>
                        <div className="flex min-w-[190px] items-center gap-2">
                          <input
                            type="number"
                            min="0"
                            step="1"
                            value={stockDraft}
                            aria-label={`${product.name} stock quantity`}
                            placeholder="Uncapped"
                            className="auth-input !w-24 !py-2"
                            onChange={(event) => setStockDrafts((current) => ({ ...current, [product.id]: event.target.value }))}
                          />
                          <button
                            type="button"
                            className="role-secondary-button"
                            disabled={inventoryPending || !inventoryChanged || parsedStock !== null && (!Number.isInteger(parsedStock) || parsedStock < 0)}
                            onClick={() => updateInventory.mutate({ id: product.id, stockQuantity: parsedStock })}
                          >
                            {inventoryPending ? <Loader2 size={13} className="animate-spin" aria-hidden="true" /> : "Save"}
                          </button>
                        </div>
                        <p className="mt-1 text-[10px] text-[color:var(--text-muted)]">{product.stock_quantity === null ? "No stock cap" : `${product.stock_quantity} remaining`}</p>
                        {updateInventory.isError && updateInventory.variables?.id === product.id && <WorkspaceError message={errorMessage(updateInventory.error)} />}
                      </td>
                      <td>
                        <form onSubmit={submitFulfillment} className="min-w-[220px]">
                          <div className="grid grid-cols-2 gap-2">
                            <label>
                              <span className="sr-only">{product.name} weight in kilograms</span>
                              <input
                                type="number"
                                min="0"
                                max="500"
                                step="any"
                                value={fulfillmentDraft.weight}
                                placeholder="Weight kg"
                                aria-label={`${product.name} weight in kilograms`}
                                className="auth-input !min-h-0 !py-2 text-[11px]"
                                onChange={(event) =>
                                  setFulfillmentDrafts((current) => ({
                                    ...current,
                                    [product.id]: {
                                      weight: event.target.value,
                                      packageSize: current[product.id]?.packageSize ?? product.package_size ?? "",
                                      isFragile: current[product.id]?.isFragile ?? (product.is_fragile ? "true" : "false"),
                                    },
                                  }))
                                }
                              />
                            </label>
                            <label>
                              <span className="sr-only">{product.name} package size</span>
                              <input
                                type="text"
                                maxLength={24}
                                value={fulfillmentDraft.packageSize}
                                placeholder="Package size"
                                aria-label={`${product.name} package size`}
                                className="auth-input !min-h-0 !py-2 text-[11px]"
                                onChange={(event) =>
                                  setFulfillmentDrafts((current) => ({
                                    ...current,
                                    [product.id]: {
                                      weight: current[product.id]?.weight ?? product.weight_kg?.toString() ?? "",
                                      packageSize: event.target.value,
                                      isFragile: current[product.id]?.isFragile ?? (product.is_fragile ? "true" : "false"),
                                    },
                                  }))
                                }
                              />
                            </label>
                            <label className="col-span-2 flex items-center gap-2 text-[10px] font-bold text-[color:var(--text-secondary)]">
                              <input
                                type="checkbox"
                                checked={fulfillmentDraft.isFragile === "true"}
                                disabled={fulfillmentPending}
                                onChange={(event) =>
                                  setFulfillmentDrafts((current) => ({
                                    ...current,
                                    [product.id]: {
                                      weight: current[product.id]?.weight ?? product.weight_kg?.toString() ?? "",
                                      packageSize: current[product.id]?.packageSize ?? product.package_size ?? "",
                                      isFragile: event.target.checked ? "true" : "false",
                                    },
                                  }))
                                }
                              />
                              Fragile item
                            </label>
                          </div>
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <button
                              type="submit"
                              className="role-secondary-button"
                              disabled={!fulfillmentChanged || fulfillmentPending || fulfillmentInvalid}
                            >
                              {fulfillmentPending ? <Loader2 size={13} className="animate-spin" aria-hidden="true" /> : null}
                              {fulfillmentPending ? "Saving…" : "Save fulfilment"}
                            </button>
                            {fulfillmentDraft.weight.trim() === "" && product.weight_kg !== null && (
                              <button
                                type="button"
                                className="table-action"
                                disabled={fulfillmentPending}
                                onClick={() =>
                                  setFulfillmentDrafts((current) => ({
                                    ...current,
                                    [product.id]: {
                                      weight: "",
                                      packageSize: current[product.id]?.packageSize ?? product.package_size ?? "",
                                      isFragile: current[product.id]?.isFragile ?? (product.is_fragile ? "true" : "false"),
                                    },
                                  }))
                                }
                              >
                                Clear weight
                              </button>
                            )}
                          </div>
                          <p className="mt-1 text-[10px] leading-4 text-[color:var(--text-muted)]">
                            Saved: {savedWeightLabel} · {product.package_size || "No package size"} · {product.is_fragile ? "Fragile" : "Not fragile"}
                          </p>
                          <p className="mt-1 text-[10px] leading-4 text-[color:var(--text-muted)]">Blank weight or package size clears it on save.</p>
                          {updateFulfillment.isError && updateFulfillment.variables?.id === product.id && <WorkspaceError message={errorMessage(updateFulfillment.error)} />}
                        </form>
                      </td>
                      <td>
                        <div className="flex min-w-[170px] items-center gap-3">
                          <button
                            type="button"
                            role="switch"
                            className="availability-toggle"
                            aria-checked={product.is_available}
                            aria-label={`${product.name} availability`}
                            aria-busy={isMutating}
                            disabled={isMutating}
                            onClick={() =>
                              updateAvailability.mutate({
                                id: product.id,
                                productName: product.name,
                                is_available: !product.is_available,
                              })
                            }
                          >
                            <span />
                          </button>
                          <span className="text-[10px] font-bold text-[color:var(--text-secondary)]">
                            {isMutating ? "Updating…" : availabilityLabel}
                          </span>
                          {isMutating && <Loader2 size={13} className="animate-spin" aria-hidden="true" />}
                        </div>
                        {updateAvailability.isError && updateAvailability.variables?.id === product.id && (
                          <WorkspaceError message={errorMessage(updateAvailability.error)} />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {editor && (
        <VendorProductEditor
          product={editor.product}
          onClose={() => setEditor(null)}
          onSaved={handleSaved}
        />
      )}
    </>
  );
}
