import { Alert, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react-native';

import { Button } from '@/components/Button';
import { AppHeader, EmptyState, Screen } from '@/components/Screen';
import { Card, Divider, KeyValueRow } from '@/components/Surface';
import { Text } from '@/components/Text';
import { cartItemCount, cartSubtotal, useCartStore } from '@/lib/cart';
import { formatMoney } from '@/lib/format';
import { colors, radii, spacing } from '@/theme';

function confirmClearCart(onConfirm: () => void) {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.confirm('Remove every item from your cart?')) {
      onConfirm();
    }
    return;
  }
  Alert.alert('Clear your cart?', 'Remove every item from your cart?', [
    { text: 'Keep items', style: 'cancel' },
    { text: 'Clear cart', style: 'destructive', onPress: onConfirm },
  ]);
}

export default function CustomerCartScreen() {
  const router = useRouter();
  const lines = useCartStore((state) => state.lines);
  const vendorName = useCartStore((state) => state.vendorName);
  const setQuantity = useCartStore((state) => state.setQuantity);
  const remove = useCartStore((state) => state.remove);
  const clear = useCartStore((state) => state.clear);
  const itemCount = cartItemCount(lines);
  const subtotal = cartSubtotal(lines);

  return (
    <Screen>
      <AppHeader
        eyebrow={vendorName ?? 'Your order'}
        title="Cart"
        subtitle={
          itemCount
            ? `${itemCount} item${itemCount === 1 ? '' : 's'} · delivery added at checkout`
            : undefined
        }
      />

      {lines.length === 0 ? (
        <EmptyState
          icon={ShoppingBag}
          title="Your cart is empty"
          description="Browse local vendors and add something you need delivered."
          actionLabel="Discover vendors"
          onAction={() => router.replace('/(customer)/home' as never)}
        />
      ) : (
        <>
          <View style={styles.list}>
            {lines.map((line) => (
              <Card key={line.product.id} style={styles.line}>
                <View style={styles.lineTop}>
                  <View style={styles.flex}>
                    <Text variant="bodyStrong" numberOfLines={2}>
                      {line.product.name}
                    </Text>
                    <Text variant="caption" style={{ marginTop: 2 }}>
                      {formatMoney(line.product.price_pesewas)} each
                    </Text>
                  </View>
                  <Text variant="bodyStrong" color={colors.greenDark}>
                    {formatMoney(line.product.price_pesewas * line.quantity)}
                  </Text>
                </View>

                <View style={styles.lineBottom}>
                  <View style={styles.stepper}>
                    <StepperButton
                      icon={Minus}
                      label={`Reduce ${line.product.name}`}
                      onPress={() => {
                        if (line.quantity === 1) remove(line.product.id);
                        else setQuantity(line.product.id, line.quantity - 1);
                      }}
                    />
                    <Text variant="bodyStrong" style={styles.stepperValue}>
                      {line.quantity}
                    </Text>
                    <StepperButton
                      icon={Plus}
                      label={`Add another ${line.product.name}`}
                      onPress={() => setQuantity(line.product.id, line.quantity + 1)}
                    />
                  </View>
                  <Button
                    label="Remove"
                    icon={Trash2}
                    variant="ghost"
                    size="sm"
                    fullWidth={false}
                    onPress={() => remove(line.product.id)}
                  />
                </View>
              </Card>
            ))}
          </View>

          <Card style={styles.summary}>
            <KeyValueRow label="Subtotal" value={formatMoney(subtotal)} strong />
            <KeyValueRow label="Delivery" value="Calculated next step" />
            <Divider />
            <View style={styles.summaryRow}>
              <Text variant="bodyStrong">Estimated total</Text>
              <Text variant="h2" color={colors.greenDark}>
                {formatMoney(subtotal)}
              </Text>
            </View>
            <Text variant="caption" style={{ marginTop: 2 }}>
              Delivery and service fees are added after we price your route.
            </Text>
          </Card>

          <Button
            label="Proceed to checkout"
            size="lg"
            icon={ShoppingBag}
            style={{ marginTop: spacing.lg }}
            onPress={() => router.push('/(customer)/checkout' as never)}
          />

          <Button
            label="Clear cart"
            variant="ghost"
            size="sm"
            style={{ marginTop: spacing.xs }}
            onPress={() => confirmClearCart(clear)}
          />
        </>
      )}
    </Screen>
  );
}

function StepperButton({
  icon: Icon,
  label,
  onPress,
}: {
  icon: typeof Minus;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.stepperButton, pressed && { opacity: 0.7 }]}
    >
      <Icon size={14} color={colors.greenDark} strokeWidth={2.8} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  list: {
    gap: spacing.sm + 2,
  },
  line: {
    padding: spacing.md + 2,
  },
  lineTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  lineBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  stepperButton: {
    width: 30,
    height: 30,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperValue: {
    minWidth: 22,
    textAlign: 'center',
  },
  summary: {
    marginTop: spacing.lg,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
});
