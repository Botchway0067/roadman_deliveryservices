import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Package, Search, Weight } from 'lucide-react-native';

import { TextField } from '@/components/Field';
import {
  AppHeader,
  EmptyState,
  ErrorState,
  LoadingState,
  RefreshControlView,
  Screen,
} from '@/components/Screen';
import { Badge, Card } from '@/components/Surface';
import { Text } from '@/components/Text';
import { Toggle } from '@/components/Toggle';
import { api, getErrorMessage } from '@/lib/api';
import { hapticError, hapticSuccess } from '@/lib/device';
import { formatMoney } from '@/lib/format';
import { queryKeys } from '@/lib/query';
import { useToast } from '@/lib/toast';
import { useVendorProducts } from '@/lib/vendor';
import { colors, radii, spacing } from '@/theme';
import type { VendorProduct } from '@/types/api';

type Filter = 'all' | 'available' | 'hidden';

export default function VendorProductsScreen() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const productsQuery = useVendorProducts();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  const products = productsQuery.data ?? [];
  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return products.filter((product) => {
      if (filter === 'available' && !product.is_available) return false;
      if (filter === 'hidden' && product.is_available) return false;
      if (!query) return true;
      return [product.name, product.category, product.description]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query));
    });
  }, [products, search, filter]);

  const availabilityMutation = useMutation({
    mutationFn: async ({ product, next }: { product: VendorProduct; next: boolean }) => {
      await api.patch(`/vendor/products/${product.id}/availability`, { is_available: next });
      return { product, next };
    },
    onSuccess: ({ product, next }) => {
      hapticSuccess();
      queryClient.setQueryData<VendorProduct[]>(queryKeys.vendorProducts, (current) =>
        current?.map((entry) =>
          entry.id === product.id ? { ...entry, is_available: next } : entry,
        ),
      );
      toast.show(
        next ? `${product.name} is now visible to customers.` : `${product.name} is hidden.`,
        next ? 'success' : 'info',
      );
    },
    onError: (error) => {
      hapticError();
      toast.show(getErrorMessage(error), 'error');
    },
  });

  const availableCount = products.filter((product) => product.is_available).length;

  return (
    <Screen
      refreshControl={
        <RefreshControlView
          refreshing={productsQuery.isRefetching}
          onRefresh={() => void productsQuery.refetch()}
        />
      }
    >
      <AppHeader
        eyebrow="Catalog"
        title="Products"
        subtitle={`${availableCount} live of ${products.length} item${products.length === 1 ? '' : 's'}`}
      />

      <TextField
        value={search}
        onChangeText={setSearch}
        placeholder="Search your catalog…"
        icon={Search}
        returnKeyType="search"
      />

      <View style={styles.filters}>
        {(
          [
            { key: 'all', label: 'All' },
            { key: 'available', label: 'Live' },
            { key: 'hidden', label: 'Hidden' },
          ] as { key: Filter; label: string }[]
        ).map((entry) => {
          const active = filter === entry.key;
          return (
            <Pressable
              key={entry.key}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => setFilter(entry.key)}
              style={[styles.filter, active && styles.filterActive]}
            >
              <Text variant="smallStrong" color={active ? colors.white : colors.text}>
                {entry.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {productsQuery.isLoading ? (
        <LoadingState label="Loading your catalog…" />
      ) : productsQuery.isError ? (
        <ErrorState
          message="Your catalog could not be loaded. Pull to refresh."
          onRetry={() => void productsQuery.refetch()}
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Package}
          title={products.length ? 'Nothing matched' : 'No products yet'}
          description={
            products.length
              ? 'Try another search or filter.'
              : 'Products added from the vendor web dashboard will appear here.'
          }
        />
      ) : (
        <View style={styles.list}>
          {filtered.map((product) => {
            const busy =
              availabilityMutation.isPending &&
              availabilityMutation.variables?.product.id === product.id;
            const lowStock =
              product.stock_quantity != null &&
              product.stock_quantity > 0 &&
              product.stock_quantity <= 5;
            const soldOut = product.stock_quantity === 0;
            return (
              <Card key={product.id} style={styles.card}>
                <View style={styles.row}>
                  <View style={styles.flex}>
                    <Text variant="bodyStrong" numberOfLines={2}>
                      {product.name}
                    </Text>
                    <Text variant="caption" style={{ marginTop: 2 }} numberOfLines={1}>
                      {product.category ?? 'Uncategorised'} · {formatMoney(product.price_pesewas)}
                    </Text>
                    <View style={styles.badgeRow}>
                      {soldOut ? <Badge label="Sold out" tone="red" /> : null}
                      {lowStock ? <Badge label={`Low stock · ${product.stock_quantity}`} tone="amber" /> : null}
                      {product.is_fragile ? <Badge label="Fragile" tone="purple" /> : null}
                      {product.weight_kg != null ? (
                        <Badge label={`${product.weight_kg} kg`} tone="gray" icon={Weight} />
                      ) : null}
                      {product.package_size ? (
                        <Badge label={product.package_size.replace(/_/g, ' ')} tone="gray" />
                      ) : null}
                    </View>
                  </View>
                  <Toggle
                    value={product.is_available}
                    disabled={busy}
                    onValueChange={(next) =>
                      availabilityMutation.mutate({ product, next })
                    }
                  />
                </View>
                <Text variant="caption" style={{ marginTop: spacing.sm }}>
                  {product.is_available
                    ? soldOut
                      ? 'Visible, but sold out — customers cannot buy it.'
                      : 'Visible to customers in the marketplace.'
                    : 'Hidden from the marketplace.'}
                  {product.stock_quantity != null && !soldOut
                    ? ` ${product.stock_quantity} in stock.`
                    : ''}
                </Text>
              </Card>
            );
          })}
        </View>
      )}

      <Text variant="caption" align="center" style={{ marginTop: spacing.lg }}>
        Create and edit product details in the vendor web dashboard. Toggle availability here.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  filters: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.md,
    marginBottom: spacing.lg,
  },
  filter: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radii.full,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  filterActive: {
    backgroundColor: colors.green,
    borderColor: colors.green,
  },
  list: {
    gap: spacing.sm + 2,
  },
  card: {
    padding: spacing.md + 2,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
});
