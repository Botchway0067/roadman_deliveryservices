import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import {
  ChevronRight,
  PackageSearch,
  Pill,
  Search,
  ShoppingBag,
  Store,
  UtensilsCrossed,
  Wrench,
} from 'lucide-react-native';

import { DELIVERY_MODE_META, DELIVERY_MODE_ORDER } from '@/components/DeliveryMode';
import { TextField } from '@/components/Field';
import { ProductCard } from '@/components/ProductCard';
import { EmptyState, ErrorState, LoadingState, RefreshControlView, Screen } from '@/components/Screen';
import { Avatar, Badge, PressableCard, SectionHeader } from '@/components/Surface';
import { Text } from '@/components/Text';
import { useAuth } from '@/lib/auth';
import { cartItemCount, cartSubtotal, useCartStore } from '@/lib/cart';
import { groupVendors, useProducts } from '@/lib/customer';
import { categoryLabel, formatMoney } from '@/lib/format';
import { useToast } from '@/lib/toast';
import { colors, radii, spacing } from '@/theme';
import type { IconComponent } from '@/components/icons';
import type { Product, VendorCategory } from '@/types/api';

const CATEGORIES: { key: VendorCategory | 'all'; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'food', label: categoryLabel('food') },
  { key: 'pharmacy', label: categoryLabel('pharmacy') },
  { key: 'local_store', label: categoryLabel('local_store') },
  { key: 'auto_care', label: categoryLabel('auto_care') },
];

const CATEGORY_ICONS: Record<VendorCategory, IconComponent> = {
  food: UtensilsCrossed,
  pharmacy: Pill,
  local_store: Store,
  auto_care: Wrench,
};

const CATEGORY_TINT: Record<VendorCategory, { bg: string; color: string }> = {
  food: { bg: colors.amberSoft, color: colors.amber },
  pharmacy: { bg: colors.blueSoft, color: colors.blue },
  local_store: { bg: colors.greenSoft, color: colors.green },
  auto_care: { bg: colors.purpleSoft, color: colors.purple },
};

export default function CustomerHomeScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const toast = useToast();
  const productsQuery = useProducts();
  const lines = useCartStore((state) => state.lines);
  const add = useCartStore((state) => state.add);
  const vendorId = useCartStore((state) => state.vendorId);
  const cartVendorName = useCartStore((state) => state.vendorName);
  const itemCount = cartItemCount(lines);
  const subtotal = cartSubtotal(lines);

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<VendorCategory | 'all'>('all');

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (productsQuery.data ?? []).filter((product) => {
      if (category !== 'all' && product.vendor_category !== category) return false;
      if (!query) return true;
      return [product.name, product.vendor_name, product.description, product.category]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query));
    });
  }, [productsQuery.data, search, category]);

  const vendors = useMemo(() => groupVendors(filtered), [filtered]);
  const isBrowsing = !search.trim() && category === 'all';

  const quantityFor = (productId: string) =>
    lines.find((line) => line.product.id === productId)?.quantity ?? 0;

  const addToCart = (product: Product) => {
    if (vendorId && vendorId !== product.vendor_id) {
      toast.show(`Started a new cart from ${product.vendor_name}.`, 'info');
    } else {
      toast.show(`${product.name} added to cart.`, 'success');
    }
    add(product);
  };

  const firstName = user?.full_name.trim().split(/\s+/)[0] ?? 'there';

  return (
    <Screen
      refreshControl={
        <RefreshControlView
          refreshing={productsQuery.isRefetching}
          onRefresh={() => void productsQuery.refetch()}
        />
      }
    >
      <View style={styles.topRow}>
        <View style={styles.flex}>
          <Text variant="label">Deliver to your door</Text>
          <Text variant="h1" style={{ marginTop: 2 }}>
            Hi, {firstName}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open account"
          onPress={() => router.push('/(customer)/account' as never)}
        >
          <Avatar name={user?.full_name} />
        </Pressable>
      </View>

      <TextField
        value={search}
        onChangeText={setSearch}
        placeholder="Search food, pharmacy, local shops…"
        icon={Search}
        returnKeyType="search"
      />

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipRow}
        style={styles.chipScroll}
      >
        {CATEGORIES.map((entry) => {
          const active = category === entry.key;
          return (
            <Pressable
              key={entry.key}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => setCategory(entry.key)}
              style={[styles.chip, active && styles.chipActive]}
            >
              <Text variant="smallStrong" color={active ? colors.white : colors.text}>
                {entry.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {itemCount > 0 ? (
        <PressableCard
          onPress={() => router.push('/(customer)/cart' as never)}
          style={styles.cartStrip}
          accessibilityLabel="Open cart"
        >
          <View style={styles.cartIcon}>
            <ShoppingBag size={18} color={colors.white} strokeWidth={2.2} />
          </View>
          <View style={styles.flex}>
            <Text variant="bodyStrong">{itemCount} item{itemCount === 1 ? '' : 's'} in cart</Text>
            <Text variant="caption" style={{ marginTop: 1 }}>
              {cartVendorName ?? 'Ready to checkout'}
            </Text>
          </View>
          <Text variant="bodyStrong" color={colors.greenDark}>
            {formatMoney(subtotal)}
          </Text>
          <ChevronRight size={17} color={colors.greenDark} strokeWidth={2.4} />
        </PressableCard>
      ) : null}

      {productsQuery.isLoading ? (
        <LoadingState label="Finding local vendors…" />
      ) : productsQuery.isError ? (
        <ErrorState
          message="We could not load the marketplace. Pull to refresh or try again."
          onRetry={() => void productsQuery.refetch()}
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={PackageSearch}
          title="Nothing matched"
          description={
            search.trim()
              ? `No vendors or products match “${search.trim()}”. Try a different search.`
              : 'No vendors are listed in this category yet. Check back soon.'
          }
          actionLabel={search.trim() || category !== 'all' ? 'Clear filters' : undefined}
          onAction={() => {
            setSearch('');
            setCategory('all');
          }}
        />
      ) : (
        <>
          {vendors.length ? (
            <View style={styles.section}>
              <SectionHeader
                title={isBrowsing ? 'Local vendors' : 'Matching vendors'}
                subtitle={
                  isBrowsing
                    ? 'Food, pharmacy, everyday shops and more.'
                    : `${vendors.length} vendor${vendors.length === 1 ? '' : 's'} found`
                }
              />
              <View style={styles.vendorGrid}>
                {vendors.slice(0, isBrowsing ? 4 : 6).map((vendor) => {
                  const Icon = CATEGORY_ICONS[vendor.category];
                  const tint = CATEGORY_TINT[vendor.category];
                  return (
                    <PressableCard
                      key={vendor.id}
                      onPress={() => router.push(`/(customer)/vendor/${vendor.id}` as never)}
                      style={styles.vendorCard}
                      accessibilityLabel={`Open ${vendor.name}`}
                    >
                      <View style={[styles.vendorIcon, { backgroundColor: tint.bg }]}>
                        <Icon size={20} color={tint.color} strokeWidth={2.1} />
                      </View>
                      <Text variant="bodyStrong" numberOfLines={1} style={{ marginTop: spacing.md }}>
                        {vendor.name}
                      </Text>
                      <Text variant="caption" style={{ marginTop: 2 }}>
                        {vendor.products.length} item{vendor.products.length === 1 ? '' : 's'} ·{' '}
                        {categoryLabel(vendor.category)}
                      </Text>
                    </PressableCard>
                  );
                })}
              </View>
            </View>
          ) : null}

          <View style={styles.section}>
            <SectionHeader
              title={isBrowsing ? 'Popular right now' : 'Products'}
              subtitle={isBrowsing ? 'Top picks from nearby vendors.' : `${filtered.length} results`}
            />
            <View style={styles.productList}>
              {filtered.slice(0, isBrowsing ? 8 : 24).map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  quantity={quantityFor(product.id)}
                  onAdd={() => addToCart(product)}
                  onPress={() => router.push(`/(customer)/vendor/${product.vendor_id}` as never)}
                />
              ))}
            </View>
          </View>

          {isBrowsing ? (
            <View style={styles.deliveryCard}>
              <Text variant="bodyStrong">Delivery that fits the order</Text>
              <Text variant="small" style={{ marginTop: 3 }}>
                Walkers for short local drops, cyclists, moto riders and cars for bulky items.
                Fees are calculated before you pay.
              </Text>
              <View style={styles.modeRow}>
                {DELIVERY_MODE_ORDER.map((mode) => (
                  <Badge
                    key={mode}
                    label={DELIVERY_MODE_META[mode].label}
                    tone={mode === 'walk' ? 'green' : 'gray'}
                  />
                ))}
              </View>
            </View>
          ) : null}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginBottom: spacing.lg,
  },
  chipScroll: {
    marginTop: spacing.md,
    marginHorizontal: -spacing.xl,
  },
  chipRow: {
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.xs,
  },
  chip: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radii.full,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  chipActive: {
    backgroundColor: colors.green,
    borderColor: colors.green,
  },
  cartStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: spacing.md,
    backgroundColor: colors.greenTint,
    borderColor: '#CBEADB',
  },
  cartIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.green,
    alignItems: 'center',
    justifyContent: 'center',
  },
  section: {
    marginTop: spacing.xl,
  },
  vendorGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  vendorCard: {
    flexBasis: '47%',
    flexGrow: 1,
  },
  vendorIcon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  productList: {
    gap: spacing.sm + 2,
  },
  deliveryCard: {
    marginTop: spacing.xl,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.xl,
    padding: spacing.lg,
  },
  modeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: spacing.md,
  },
});
