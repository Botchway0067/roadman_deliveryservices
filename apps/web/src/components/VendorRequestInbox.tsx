"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
  Megaphone as Broadcast,
  PackageSearch,
  XCircle,
} from "lucide-react";
import { api } from "@/lib/api";
import { DELIVERY_MODES, type DeliveryMode, type DeliveryPriority, type DeliveryQuote } from "@/lib/delivery";
import { vendorCategoryLabel, type VendorCategory } from "@/lib/marketplace";
import { errorMessage, formatDate, formatPesewas, statusLabel } from "@/lib/workspace";
import { WorkspaceEmpty, WorkspaceError, WorkspaceStatus } from "@/components/WorkspaceUi";

type Request = {
  id: string;
  source_product_id: string | null;
  item_name: string;
  quantity: number;
  vendor_category: VendorCategory;
  delivery_address: string;
  delivery_notes: string | null;
  delivery_latitude: number | null;
  delivery_longitude: number | null;
  status: "open" | "awaiting_confirmation" | "accepted" | "cancelled" | "expired";
  offer_count: number;
  order_id: string | null;
  delivery_mode: DeliveryMode | null;
  delivery_priority: DeliveryPriority | null;
  accepted_offer_id: string | null;
  accepted_vendor_name: string | null;
  final_quote: DeliveryQuote | null;
  expires_at: string;
  created_at: string;
};

type Offer = {
  id: string;
  request_id: string;
  status: "offered" | "accepted" | "declined" | "closed";
  vendor_name: string;
  quote_id: string | null;
  request: Request;
  created_at: string;
};

type Product = {
  id: string;
  name: string;
  price_pesewas: number;
  is_available: boolean;
  is_active: boolean;
  stock_quantity: number | null;
};

type ResponseNoteDraft = {
  note: string;
  confirmed: boolean;
};

export function VendorRequestInbox() {
  const queryClient = useQueryClient();
  const [selectedProducts, setSelectedProducts] = useState<Record<string, string>>({});
  const [responseNotes, setResponseNotes] = useState<Record<string, ResponseNoteDraft>>({});
  const requestsQuery = useQuery({
    queryKey: ["vendor-requests"],
    queryFn: async () => {
      const { data } = await api.get<Offer[]>("/vendor/requests");
      return data;
    },
    refetchInterval: 10_000,
  });
  const productsQuery = useQuery({
    queryKey: ["vendor-products"],
    queryFn: async () => {
      const { data } = await api.get<Product[]>("/vendor/products");
      return data;
    },
    staleTime: 30_000,
  });
  const respond = useMutation({
    mutationFn: async ({
      offerId,
      action,
      productId,
      note,
    }: {
      offerId: string;
      action: "accept" | "decline";
      productId?: string;
      note?: string;
    }) => {
      const { data } = await api.post<Offer>(
        `/vendor/requests/${offerId}/${action}`,
        action === "accept"
          ? { product_id: productId, note: note?.trim() || null }
          : { note: note?.trim() || null },
      );
      return data;
    },
    onSuccess: async (_, variables) => {
      setSelectedProducts((current) => {
        const next = { ...current };
        delete next[variables.offerId];
        return next;
      });
      setResponseNotes((current) => {
        const next = { ...current };
        delete next[variables.offerId];
        return next;
      });
      if (variables.action === "accept") {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["vendor-requests"] }),
          queryClient.invalidateQueries({ queryKey: ["order-requests"] }),
          queryClient.invalidateQueries({ queryKey: ["order-request"] }),
          queryClient.invalidateQueries({ queryKey: ["products"] }),
          queryClient.invalidateQueries({ queryKey: ["checkout-products"] }),
        ]);
      } else {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["vendor-requests"] }),
          queryClient.invalidateQueries({ queryKey: ["order-requests"] }),
          queryClient.invalidateQueries({ queryKey: ["order-request"] }),
        ]);
      }
    },
  });

  const offers = requestsQuery.data ?? [];
  const products = productsQuery.data ?? [];
  const eligibleProducts = products.filter((product) => product.is_active && product.is_available);

  return (
    <section className="panel vendor-requests" aria-labelledby="vendor-requests-heading">
      <div className="panel-header">
        <div className="vendor-request-title">
          <span className="vendor-request-icon" aria-hidden="true"><Broadcast size={18} /></span>
          <div>
            <h2 id="vendor-requests-heading">Category request desk</h2>
            <p>
              Send a final quote for a request you can fulfil, or pass it to another vendor. Accepting prepares a
              quote for the customer to confirm — no order is created and no stock is reserved yet.
            </p>
          </div>
        </div>
        <span className="vendor-live-pill">{offers.length} open</span>
      </div>
      {productsQuery.isError && (
        <div className="panel-body">
          <WorkspaceError message={`Could not load your inventory. ${errorMessage(productsQuery.error)}`} />
        </div>
      )}
      {requestsQuery.isError ? (
        <div className="panel-body">
          <WorkspaceError message={`Could not load vendor requests. ${errorMessage(requestsQuery.error)}`} />
        </div>
      ) : requestsQuery.isLoading ? (
        <div className="panel-body">
          <Loader2 size={20} className="animate-spin" aria-label="Loading vendor requests" />
        </div>
      ) : offers.length === 0 ? (
        <WorkspaceEmpty
          icon={PackageSearch}
          title="No open category requests"
          description="New requests from customers in your vendor category will appear here."
        />
      ) : (
        <div className="vendor-request-list">
          {offers.map((offer) => {
            const request = offer.request;
            const isPending = respond.isPending && respond.variables?.offerId === offer.id;
            const selectedProductId = selectedProducts[offer.id] ?? "";
            const responseDraft = responseNotes[offer.id] ?? { note: "", confirmed: false };
            const matchingProducts = eligibleProducts.filter(
              (product) => product.stock_quantity === null || product.stock_quantity >= request.quantity,
            );
            const selectedProduct = products.find((product) => product.id === selectedProductId);
            const stockProblem = selectedProduct
              ? !selectedProduct.is_active || !selectedProduct.is_available
                ? "This listing is no longer active and available."
                : selectedProduct.stock_quantity !== null && selectedProduct.stock_quantity < request.quantity
                  ? `Only ${selectedProduct.stock_quantity} in stock; ${request.quantity} needed.`
                  : null
              : null;
            const quotedSubtotal = selectedProduct ? selectedProduct.price_pesewas * request.quantity : null;
            const responseError = respond.isError && respond.variables?.offerId === offer.id;

            return (
              <article key={offer.id} className="vendor-request" aria-busy={isPending}>
                <div className="vendor-request-main">
                  <header className="vendor-request-head">
                    <div className="vendor-request-tags">
                      <WorkspaceStatus status={offer.status} />
                      <WorkspaceStatus status={request.status} />
                      <span className="vendor-request-id">
                        #{offer.id.slice(0, 8).toUpperCase()} · {formatDate(request.created_at)}
                      </span>
                    </div>
                    <h3>{request.quantity}× {request.item_name}</h3>
                    <div className="vendor-request-meta">
                      <span>{vendorCategoryLabel(request.vendor_category)}</span>
                      <span>
                        {request.offer_count} matching {request.offer_count === 1 ? "vendor" : "vendors"} notified
                      </span>
                      {request.delivery_mode && (
                        <span>
                          {DELIVERY_MODES[request.delivery_mode].label} · {request.delivery_priority?.replaceAll("_", " ")} priority
                        </span>
                      )}
                    </div>
                  </header>

                  <dl className="vendor-request-details">
                    <div>
                      <dt><MapPin size={12} aria-hidden="true" /> Delivery address</dt>
                      <dd>
                        {request.delivery_address}
                        {request.delivery_notes ? ` · Note: ${request.delivery_notes}` : ""}
                      </dd>
                    </div>
                    {request.delivery_latitude !== null && request.delivery_longitude !== null && (
                      <div>
                        <dt>Delivery pin</dt>
                        <dd>{request.delivery_latitude.toFixed(6)}, {request.delivery_longitude.toFixed(6)}</dd>
                      </div>
                    )}
                    <div>
                      <dt><Clock size={12} aria-hidden="true" /> Response window</dt>
                      <dd>Ends {formatDate(request.expires_at)}</dd>
                    </div>
                    {request.source_product_id && (
                      <div>
                        <dt>Source listing</dt>
                        <dd>#{request.source_product_id.slice(0, 8).toUpperCase()} · compare it with your substitute below</dd>
                      </div>
                    )}
                  </dl>

                  <p className="vendor-request-explainer">
                    <strong>Two-stage request</strong>
                    Accepting prepares a final product and delivery quote for the customer. It does not create an order
                    or reserve stock. The order is created only after the customer confirms the quote.
                  </p>
                </div>

                <div className="vendor-quote-builder">
                  <div className="vendor-quote-builder-head">
                    <span className="vendor-ticket-section-label">Your quote</span>
                    <span className="vendor-quote-state">{responseDraft.confirmed ? "Confirm step" : "Not sent"}</span>
                  </div>

                  <label className="vendor-quote-field">
                    <span>Your matching inventory item</span>
                    <select
                      className="auth-input"
                      value={selectedProductId}
                      disabled={isPending || !productsQuery.isSuccess}
                      onChange={(event) => {
                        const productId = event.target.value;
                        setSelectedProducts((current) => ({ ...current, [offer.id]: productId }));
                        setResponseNotes((current) => ({
                          ...current,
                          [offer.id]: { note: current[offer.id]?.note ?? "", confirmed: false },
                        }));
                      }}
                    >
                      <option value="">Select a product to quote</option>
                      {matchingProducts.map((product) => (
                        <option key={product.id} value={product.id}>
                          {product.name} · GH₵{(product.price_pesewas / 100).toFixed(2)} each ·{" "}
                          {product.stock_quantity === null ? "Stock not capped" : `${product.stock_quantity} in stock`}
                        </option>
                      ))}
                    </select>
                  </label>
                  {productsQuery.isSuccess && matchingProducts.length === 0 && (
                    <p className="vendor-quote-warning">
                      No available listing currently has enough stock for {request.quantity}. You can decline this request.
                    </p>
                  )}
                  {stockProblem && <p className="vendor-quote-error">{stockProblem}</p>}

                  {quotedSubtotal !== null ? (
                    <div className="vendor-quote-subtotal">
                      <span>Product subtotal</span>
                      <strong>{formatPesewas(quotedSubtotal)}</strong>
                      <small>Delivery and service fees are calculated by the final quote.</small>
                    </div>
                  ) : (
                    <p className="vendor-quote-hint">
                      Pick a listing to preview the product subtotal. Delivery and service fees are calculated by the final quote.
                    </p>
                  )}

                  <label className="vendor-quote-field">
                    <span>Response note <em>(optional)</em></span>
                    <input
                      type="text"
                      className="auth-input"
                      maxLength={255}
                      value={responseDraft.note}
                      disabled={isPending}
                      placeholder="Preparation time, substitution detail or reason"
                      onChange={(event) =>
                        setResponseNotes((current) => ({
                          ...current,
                          [offer.id]: { note: event.target.value, confirmed: false },
                        }))
                      }
                    />
                  </label>

                  {responseError && <WorkspaceError message={errorMessage(respond.error)} />}

                  <div className="vendor-quote-actions">
                    <button
                      type="button"
                      className="role-primary-button"
                      disabled={isPending || !productsQuery.isSuccess || !selectedProductId || Boolean(stockProblem)}
                      onClick={() => {
                        const note = responseDraft.note;
                        if (!responseDraft.confirmed) {
                          setResponseNotes((current) => ({
                            ...current,
                            [offer.id]: { note: current[offer.id]?.note ?? "", confirmed: true },
                          }));
                          return;
                        }
                        respond.mutate({
                          offerId: offer.id,
                          action: "accept",
                          productId: selectedProductId,
                          note,
                        });
                      }}
                    >
                      {isPending && respond.variables?.action === "accept" ? (
                        <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                      ) : (
                        <CheckCircle2 size={15} aria-hidden="true" />
                      )}
                      {isPending && respond.variables?.action === "accept"
                        ? "Sending quote…"
                        : responseDraft.confirmed
                          ? "Confirm & send quote"
                          : "Accept & quote"}
                    </button>
                    <button
                      type="button"
                      className="role-secondary-button"
                      disabled={isPending}
                      onClick={() => {
                        const note = responseDraft.note;
                        respond.mutate({
                          offerId: offer.id,
                          action: "decline",
                          note,
                        });
                      }}
                    >
                      {isPending && respond.variables?.action === "decline" ? (
                        <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                      ) : (
                        <XCircle size={15} aria-hidden="true" />
                      )}
                      Decline
                    </button>
                  </div>
                  <p className="vendor-quote-footnote">
                    {responseDraft.confirmed
                      ? "Click again to send the quote. Nothing has been ordered or reserved yet."
                      : statusLabel("Final_quote_awaits_customer_confirmation")}
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
