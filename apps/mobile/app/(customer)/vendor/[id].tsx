import { Alert, Platform, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ShoppingBag, Store } from 'lucide-react-native';

import { Button } from '@/components/Button';
import { ProductCard } from '@/components/ProductCard';
import {
  AppHeader,
  EmptyState,
  ErrorState,
  LoadingState,
  RefreshControlView,
  Screen,
} from '@/components/Screen';
import { Text } from '@/components/Text';
import { cartItemCount, cartSubtotal, useCartStore } from '@/lib/cart';
import { useProducts } from '@/lib/customer';
import { categoryLabel, formatMoney } from '@/lib/format';
import { useToast } from '@/lib/toast';
import { colors, radii, spacing } from '@/theme';
import type { Product } from '@/types/api';

export default function CustomerVendorScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const vendorId = String(id ?? '');
  const router = useRouter();
  const toast = useToast();
  const productsQuery = useProducts(vendorId);
  const lines = useCartStore((state) => state.lines);
  const add = useCartStore((state) => state.add);
  const cartVendorId = useCartStore((state) => state.vendorId);
  const itemCount = cartItemCount(lines);
  const subtotal = cartSubtotal(lines);

  const products = productsQuery.data ?? [];
  const vendor = products[0];
  const categories = [...new Set(products.map((product) => product.category).filter(Boolean))];

  const quantityFor = (productId: string) =>
    lines.find((line) => line.product.id === productId)?.quantity ?? 0;

  const addToCart = (product: Product) => {
    if (cartVendorId && cartVendorId !== product.vendor_id) {
      const startNewCart = () => {
        add(product);
        toast.show(`Started a new cart from ${product.vendor_name}.`, 'info');
      };
      if (Platform.OS === 'web') {
        if (
          typeof window !== 'undefined' &&
          window.confirm(
            `Your cart contains items from another vendor. Adding ${product.name} will start a new cart from ${product.vendor_name}.`,
          )
        ) {
          startNewCart();
        }
        return;
      }
      Alert.alert(
        'Start a new cart?',
        `Your cart contains items from another vendor. Adding ${product.name} will start a new cart from ${product.vendor_name}.`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Start new cart', style: 'destructive', onPress: startNewCart },
        ],
      );
      return;
    }
    toast.show(`${product.name} added.`, 'success');
    add(product);
  };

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
        back
        eyebrow={vendor ? categoryLabel(vendor.vendor_category) : 'Local vendor'}
        title={vendor?.vendor_name ?? 'Vendor'}
        subtitle={
          products.length
            ? `${products.length} item${products.length === 1 ? '' : 's'} · delivered by RoadMan partners`
            : undefined
        }
        fallbackHref="/(customer)/home"
      />

      {productsQuery.isLoading ? (
        <LoadingState label="Loading the storefront…" />
      ) : productsQuery.isError ? (
        <ErrorState
          message="This storefront could not be loaded. Try again."
          onRetry={() => void productsQuery.refetch()}
        />
      ) : products.length === 0 ? (
        <EmptyState
          icon={Store}
          title="Storefront is empty"
          description="This vendor has no available products right now."
          actionLabel="Back to discover"
          onAction={() => router.replace('/(customer)/home' as never)}
        />
      ) : (
        <>
          {categories.length ? (
            <View style={styles.categoryRow}>
              {categories.map((category) => (
                <View key={category} style={styles.categoryChip}>
                  <Text variant="caption" color={colors.textSecondary}>
                    {category}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}

          <View style={styles.list}>
            {products.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                showVendor={false}
                quantity={quantityFor(product.id)}
                onAdd={() => addToCart(product)}
                onPress={() => addToCart(product)}
              />
            ))}
          </View>

          {itemCount > 0 ? (
            <View style={styles.cartBar}>
              <View style={styles.cartInfo}>
                <View style={styles.cartIcon}>
                  <ShoppingBag size={18} color={colors.white} strokeWidth={2.2} />
                </View>
                <View>
                  <Text variant="bodyStrong">
                    {itemCount} item{itemCount === 1 ? '' : 's'}
                  </Text>
                  <Text variant="caption">{formatMoney(subtotal)} + delivery</Text>
                </View>
              </View>
              <Button
                label="View cart"
                size="sm"
                fullWidth={false}
                onPress={() => router.push('/(customer)/cart' as never)}
              />
            </View>
          ) : null}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  categoryRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginBottom: spacing.md,
  },
  categoryChip: {
    backgroundColor: colors.soft,
    borderRadius: radii.full,
    paddingHorizontal: spacing.md,
    paddingVertical: 5,
  },
  list: {
    gap: spacing.sm + 2,
  },
  cartBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginTop: spacing.lg,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.xl,
    padding: spacing.md,
  },
  cartInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
  },
  cartIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: colors.green,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
