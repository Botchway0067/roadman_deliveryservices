import { Image, Pressable, StyleSheet, View } from 'react-native';
import { PackageOpen, Plus } from 'lucide-react-native';

import { resolveMediaUrl } from '@/lib/api';
import { hapticTap } from '@/lib/device';
import { formatMoney } from '@/lib/format';
import { colors, fonts, radii, shadows, spacing } from '@/theme';
import type { Product } from '@/types/api';
import { Text } from './Text';

export function ProductCard({
  product,
  onPress,
  onAdd,
  quantity = 0,
  showVendor = true,
}: {
  product: Product;
  onPress: () => void;
  onAdd: () => void;
  quantity?: number;
  showVendor?: boolean;
}) {
  const imageUri = resolveMediaUrl(product.image_url);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${product.name} from ${product.vendor_name}`}
      onPress={() => {
        hapticTap();
        onPress();
      }}
      style={({ pressed }) => [
        styles.card,
        shadows.soft,
        pressed && { opacity: 0.94, transform: [{ scale: 0.985 }] },
      ]}
    >
      <View style={styles.imageWrap}>
        {imageUri ? (
          <Image source={{ uri: imageUri }} style={styles.image} />
        ) : (
          <PackageOpen size={26} color={colors.green} strokeWidth={1.8} />
        )}
        {!product.is_available ? (
          <View style={styles.soldOut}>
            <Text style={styles.soldOutText}>Sold out</Text>
          </View>
        ) : null}
      </View>
      <View style={styles.body}>
        {showVendor ? (
          <Text style={styles.vendor} numberOfLines={1}>
            {product.vendor_name}
          </Text>
        ) : null}
        <Text variant="bodyStrong" numberOfLines={2} style={{ marginTop: showVendor ? 3 : 0 }}>
          {product.name}
        </Text>
        {product.description ? (
          <Text variant="caption" numberOfLines={1} style={{ marginTop: 2 }}>
            {product.description}
          </Text>
        ) : null}
        <View style={styles.footer}>
          <Text style={styles.price}>{formatMoney(product.price_pesewas)}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Add ${product.name} to cart`}
            disabled={!product.is_available}
            onPress={() => {
              hapticTap();
              onAdd();
            }}
            style={({ pressed }) => [
              styles.addButton,
              quantity > 0 && styles.addButtonActive,
              !product.is_available && { opacity: 0.4 },
              pressed && { transform: [{ scale: 0.9 }] },
            ]}
          >
            {quantity > 0 ? (
              <Text style={styles.addQuantity}>{quantity}</Text>
            ) : (
              <Plus size={17} color={colors.ink} strokeWidth={2.8} />
            )}
          </Pressable>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    gap: spacing.md,
    backgroundColor: colors.card,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.sm + 2,
  },
  imageWrap: {
    width: 88,
    height: 88,
    borderRadius: radii.lg,
    backgroundColor: colors.greenSoft,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  soldOut: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(8,23,17,0.72)',
    paddingVertical: 2,
    alignItems: 'center',
  },
  soldOutText: {
    fontFamily: fonts.bold,
    fontSize: 9,
    color: colors.white,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  body: {
    flex: 1,
    justifyContent: 'center',
  },
  vendor: {
    fontFamily: fonts.bold,
    fontSize: 10,
    lineHeight: 13,
    letterSpacing: 0.9,
    textTransform: 'uppercase',
    color: colors.green,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  price: {
    fontFamily: fonts.displayBold,
    fontSize: 18,
    lineHeight: 22,
    letterSpacing: -0.4,
    color: colors.text,
  },
  addButton: {
    width: 34,
    height: 34,
    borderRadius: radii.full,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addButtonActive: {
    backgroundColor: colors.green,
  },
  addQuantity: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.white,
  },
});
