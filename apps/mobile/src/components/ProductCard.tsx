import { Image, Pressable, StyleSheet, View } from 'react-native';
import { PackageOpen, Plus } from 'lucide-react-native';

import { hapticTap } from '@/lib/device';
import { formatMoney } from '@/lib/format';
import { colors, radii, spacing } from '@/theme';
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
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${product.name} from ${product.vendor_name}`}
      onPress={() => {
        hapticTap();
        onPress();
      }}
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.92 }]}
    >
      <View style={styles.imageWrap}>
        {product.image_url ? (
          <Image source={{ uri: product.image_url }} style={styles.image} />
        ) : (
          <PackageOpen size={22} color={colors.green} strokeWidth={1.9} />
        )}
      </View>
      <View style={styles.body}>
        {showVendor ? (
          <Text variant="caption" numberOfLines={1}>
            {product.vendor_name}
          </Text>
        ) : null}
        <Text variant="bodyStrong" numberOfLines={2} style={{ marginTop: showVendor ? 1 : 0 }}>
          {product.name}
        </Text>
        {product.description ? (
          <Text variant="caption" numberOfLines={1} style={{ marginTop: 1 }}>
            {product.description}
          </Text>
        ) : null}
        <View style={styles.footer}>
          <Text variant="h3" color={colors.greenDark}>
            {formatMoney(product.price_pesewas)}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Add ${product.name} to cart`}
            onPress={() => {
              hapticTap();
              onAdd();
            }}
            style={({ pressed }) => [styles.addButton, pressed && { opacity: 0.8 }]}
          >
            {quantity > 0 ? (
              <Text style={styles.addQuantity}>{quantity}</Text>
            ) : (
              <Plus size={16} color={colors.white} strokeWidth={2.8} />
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
    padding: spacing.md,
  },
  imageWrap: {
    width: 68,
    height: 68,
    borderRadius: radii.md,
    backgroundColor: colors.greenSoft,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  body: {
    flex: 1,
    justifyContent: 'center',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  addButton: {
    width: 30,
    height: 30,
    borderRadius: 10,
    backgroundColor: colors.green,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addQuantity: {
    fontFamily: 'PlusJakartaSans_800ExtraBold',
    fontSize: 13,
    color: colors.white,
  },
});
