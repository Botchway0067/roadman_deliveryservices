import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Clock3,
  MapPin,
  Navigation,
  ShoppingBag,
  Users,
  Wallet,
} from 'lucide-react-native';

import { Button } from '@/components/Button';
import { useCountdown, formatCountdown } from '@/components/Countdown';
import { ModeIconBadge } from '@/components/DeliveryMode';
import { TextField } from '@/components/Field';
import { Notice } from '@/components/Notice';
import { AppHeader, EmptyState, Screen } from '@/components/Screen';
import { Badge, Card, Divider, KeyValueRow, SectionHeader } from '@/components/Surface';
import { Text } from '@/components/Text';
import { api, getErrorMessage } from '@/lib/api';
import { cartItemCount, cartSubtotal, useCartStore } from '@/lib/cart';
import { getCurrentCoordinates, hapticError, hapticSuccess, hapticTap, type Coordinates } from '@/lib/device';
import { formatMoney } from '@/lib/format';
import { queryKeys } from '@/lib/query';
import { useToast } from '@/lib/toast';
import { colors, radii, spacing } from '@/theme';
import type { DeliveryOption, DeliveryOptions, DeliveryPriority, Order } from '@/types/api';

const PRIORITIES: { key: DeliveryPriority; label: string; hint: string }[] = [
  { key: 'economy', label: 'Economy', hint: 'Lowest fee, most flexible' },
  { key: 'standard', label: 'Standard', hint: 'Balanced and reliable' },
  { key: 'express', label: 'Express', hint: 'Faster pickup and drop' },
  { key: 'immediate', label: 'Immediate', hint: 'Rush, nearest partner' },
];

export default function CustomerCheckoutScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const toast = useToast();
  const lines = useCartStore((state) => state.lines);
  const vendorId = useCartStore((state) => state.vendorId);
  const vendorName = useCartStore((state) => state.vendorName);
  const clear = useCartStore((state) => state.clear);
  const subtotal = cartSubtotal(lines);
  const itemCount = cartItemCount(lines);

  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [priority, setPriority] = useState<DeliveryPriority>('standard');
  const [coords, setCoords] = useState<Coordinates | null>(null);
  const [locating, setLocating] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [buildingName, setBuildingName] = useState('');
  const [buildingRef, setBuildingRef] = useState('');
  const [compound, setCompound] = useState('');
  const [unit, setUnit] = useState('');
  const [floor, setFloor] = useState('');
  const [entrance, setEntrance] = useState('');
  const [landmark, setLandmark] = useState('');
  const [options, setOptions] = useState<DeliveryOptions | null>(null);
  const [selectedQuoteId, setSelectedQuoteId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const items = lines.map((line) => ({
    product_id: line.product.id,
    quantity: line.quantity,
  }));

  const resetQuote = () => {
    setOptions(null);
    setSelectedQuoteId(null);
    setFormError(null);
  };

  const quoteMutation = useMutation({
    mutationFn: async () => {
      if (address.trim().length < 5) {
        throw new Error('Enter your delivery address (at least 5 characters).');
      }
      if (!vendorId || items.length === 0) {
        throw new Error('Your cart is empty.');
      }
      const { data } = await api.post<DeliveryOptions>('/delivery/quotes', {
        vendor_id: vendorId,
        items,
        delivery_address: address.trim(),
        delivery_notes: notes.trim() || null,
        priority,
        delivery_latitude: coords?.latitude ?? null,
        delivery_longitude: coords?.longitude ?? null,
        building_name: buildingName.trim() || null,
        building_reference: buildingRef.trim() || null,
        compound_name: compound.trim() || null,
        unit_number: unit.trim() || null,
        floor: floor.trim() || null,
        entrance: entrance.trim() || null,
        destination_landmark: landmark.trim() || null,
        location_confirmed: Boolean(coords),
      });
      return data;
    },
    onSuccess: (data) => {
      setOptions(data);
      const preferred = data.options.find((option) => option.recommended) ?? data.options[0];
      setSelectedQuoteId(preferred?.quote_id ?? null);
      setFormError(
        data.options.length
          ? null
          : 'No delivery mode can take this order right now. Adjust the order or try again.',
      );
    },
    onError: (error) => setFormError(getErrorMessage(error)),
  });

  const orderMutation = useMutation({
    mutationFn: async () => {
      if (!selectedQuoteId) {
        throw new Error('Choose a delivery option first.');
      }
      if (!vendorId) {
        throw new Error('Your cart is empty.');
      }
      const { data } = await api.post<Order>('/orders', {
        vendor_id: vendorId,
        quote_id: selectedQuoteId,
        payment_method: 'cash',
        items,
        delivery_address: address.trim(),
        delivery_notes: notes.trim() || null,
        delivery_latitude: coords?.latitude ?? null,
        delivery_longitude: coords?.longitude ?? null,
        building_name: buildingName.trim() || null,
        building_reference: buildingRef.trim() || null,
        compound_name: compound.trim() || null,
        unit_number: unit.trim() || null,
        floor: floor.trim() || null,
        entrance: entrance.trim() || null,
        destination_landmark: landmark.trim() || null,
        location_confirmed: Boolean(coords),
      });
      return data;
    },
    onSuccess: (order) => {
      hapticSuccess();
      clear();
      void queryClient.invalidateQueries({ queryKey: queryKeys.customerOrders });
      toast.show('Order placed. We are finding a delivery partner.', 'success');
      router.replace(`/(customer)/order/${order.id}` as never);
    },
    onError: (error) => {
      hapticError();
      setFormError(getErrorMessage(error));
    },
  });

  const selected = options?.options.find((option) => option.quote_id === selectedQuoteId) ?? null;
  const total = selected
    ? subtotal + selected.delivery_fee_pesewas + selected.service_fee_pesewas
    : subtotal;

  const shareLocation = async () => {
    setLocating(true);
    try {
      const position = await getCurrentCoordinates();
      setCoords(position);
      resetQuote();
      toast.show('GPS location attached to this delivery.', 'success');
    } catch (error) {
      hapticError();
      toast.show(getErrorMessage(error), 'error');
    } finally {
      setLocating(false);
    }
  };

  if (lines.length === 0) {
    return (
      <Screen>
        <AppHeader back title="Checkout" fallbackHref="/(customer)/cart" />
        <EmptyState
          icon={ShoppingBag}
          title="Nothing to check out"
          description="Your cart is empty. Add products from a local vendor first."
          actionLabel="Browse vendors"
          onAction={() => router.replace('/(customer)/home' as never)}
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <AppHeader
        back
        eyebrow={vendorName ?? 'Checkout'}
        title="Checkout"
        subtitle={`${itemCount} item${itemCount === 1 ? '' : 's'} · ${formatMoney(subtotal)}`}
        fallbackHref="/(customer)/cart"
      />

      <SectionHeader title="1. Delivery details" subtitle="Where should the rider meet you?" />
      <TextField
        label="Delivery address"
        value={address}
        onChangeText={(value) => {
          setAddress(value);
          resetQuote();
        }}
        placeholder="e.g. 14 Adenta Housing Down, near the market"
        multiline
        autoCapitalize="sentences"
        maxLength={500}
        hint="Include a recognisable landmark so the rider finds you faster."
      />

      <Button
        label={coords ? 'GPS attached' : locating ? 'Reading GPS…' : 'Use my current location'}
        icon={MapPin}
        variant={coords ? 'secondary' : 'outline'}
        size="sm"
        loading={locating}
        style={{ marginTop: spacing.sm, alignSelf: 'flex-start' }}
        onPress={() => void shareLocation()}
      />

      <Pressable
        accessibilityRole="button"
        onPress={() => setShowDetails((value) => !value)}
        style={styles.detailsToggle}
      >
        <Text variant="smallStrong" color={colors.green}>
          {showDetails ? 'Hide building details' : 'Add building details (optional)'}
        </Text>
        {showDetails ? (
          <ChevronUp size={16} color={colors.green} strokeWidth={2.4} />
        ) : (
          <ChevronDown size={16} color={colors.green} strokeWidth={2.4} />
        )}
      </Pressable>

      {showDetails ? (
        <Card style={styles.detailsCard}>
          <TextField
            label="Building name"
            value={buildingName}
            onChangeText={setBuildingName}
            placeholder="e.g. Riviera Apartments"
            autoCapitalize="words"
            maxLength={160}
          />
          <TextField
            label="Building reference"
            value={buildingRef}
            onChangeText={setBuildingRef}
            placeholder="e.g. Blue gate opposite the school"
            autoCapitalize="sentences"
            maxLength={80}
          />
          <TextField
            label="Compound"
            value={compound}
            onChangeText={setCompound}
            placeholder="e.g. Peace Court"
            autoCapitalize="words"
            maxLength={160}
          />
          <View style={styles.twoCol}>
            <TextField
              label="Unit number"
              value={unit}
              onChangeText={setUnit}
              placeholder="B4"
              style={styles.flex}
              maxLength={40}
            />
            <TextField
              label="Floor"
              value={floor}
              onChangeText={setFloor}
              placeholder="2nd"
              style={styles.flex}
              maxLength={40}
            />
          </View>
          <TextField
            label="Entrance"
            value={entrance}
            onChangeText={setEntrance}
            placeholder="e.g. Back entrance by the water tank"
            autoCapitalize="sentences"
            maxLength={120}
          />
          <TextField
            label="Landmark"
            value={landmark}
            onChangeText={setLandmark}
            placeholder="e.g. Beside the pharmacy"
            autoCapitalize="sentences"
            maxLength={255}
          />
        </Card>
      ) : null}

      <TextField
        label="Delivery notes"
        value={notes}
        onChangeText={setNotes}
        placeholder="e.g. Call when you reach the gate"
        multiline
        autoCapitalize="sentences"
        maxLength={1000}
        style={{ marginTop: spacing.md }}
      />

      <View style={styles.section}>
        <SectionHeader title="2. Delivery speed" subtitle="How urgently do you need it?" />
        <View style={styles.priorityGrid}>
          {PRIORITIES.map((entry) => {
            const active = priority === entry.key;
            return (
              <Pressable
                key={entry.key}
                accessibilityRole="radio"
                accessibilityState={{ checked: active }}
                onPress={() => {
                  setPriority(entry.key);
                  resetQuote();
                }}
                style={[styles.priorityCard, active && styles.priorityCardActive]}
              >
                <Text variant="smallStrong" color={active ? colors.greenDark : colors.text}>
                  {entry.label}
                </Text>
                <Text variant="caption" style={{ marginTop: 2 }}>
                  {entry.hint}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.section}>
        <SectionHeader
          title="3. Delivery partner"
          subtitle="Walkers, cyclists, moto riders and cars — priced by distance."
        />
        {!options ? (
          <Button
            label="Get delivery options"
            icon={Navigation}
            loading={quoteMutation.isPending}
            onPress={() => {
              hapticTap();
              quoteMutation.mutate();
            }}
          />
        ) : (
          <>
            <View style={styles.optionsHeader}>
              <Text variant="smallStrong">
                {options.options.length} option{options.options.length === 1 ? '' : 's'}
              </Text>
              {options.options[0] ? <QuoteExpiry expiresAt={options.options[0].expires_at} /> : null}
            </View>
            <View style={styles.optionList}>
              {options.options.map((option) => (
                <OptionCard
                  key={option.quote_id}
                  option={option}
                  selected={selectedQuoteId === option.quote_id}
                  onPress={() => setSelectedQuoteId(option.quote_id)}
                />
              ))}
            </View>
            {options.unavailable.length ? (
              <View style={styles.unavailable}>
                {options.unavailable.map((entry) => (
                  <Text key={entry.mode} variant="caption">
                    {entry.label} unavailable — {entry.reasons.join(' · ')}
                  </Text>
                ))}
              </View>
            ) : null}
            {options.recommendation_reason ? (
              <Text variant="caption" style={{ marginTop: spacing.sm }}>
                {options.recommendation_reason}
              </Text>
            ) : null}
            <Button
              label="Refresh options"
              variant="ghost"
              size="sm"
              style={{ marginTop: spacing.sm, alignSelf: 'flex-start' }}
              onPress={() => quoteMutation.mutate()}
            />
          </>
        )}
      </View>

      <View style={styles.section}>
        <SectionHeader
          title="4. Payment"
          subtitle="Pay the rider when your order arrives."
        />
        <Card style={styles.paymentCard}>
          <View style={styles.paymentRow}>
            <View style={styles.paymentIcon}>
              <Wallet size={18} color={colors.greenDark} strokeWidth={2.2} />
            </View>
            <View style={styles.flex}>
              <Text variant="bodyStrong">Cash on delivery</Text>
              <Text variant="caption" style={{ marginTop: 2 }}>
                Have {formatMoney(total)} ready for the rider at handover.
              </Text>
            </View>
            <Badge label="Selected" tone="green" />
          </View>
        </Card>
      </View>

      <Card style={styles.totals}>
        <KeyValueRow label="Items subtotal" value={formatMoney(subtotal)} />
        <KeyValueRow
          label="Delivery fee"
          value={selected ? formatMoney(selected.delivery_fee_pesewas) : '—'}
        />
        <KeyValueRow
          label="Service fee"
          value={selected ? formatMoney(selected.service_fee_pesewas) : '—'}
        />
        <Divider />
        <View style={styles.totalRow}>
          <Text variant="bodyStrong">Total</Text>
          <Text variant="h2" color={colors.greenDark}>
            {selected ? formatMoney(total) : formatMoney(subtotal)}
          </Text>
        </View>
        {selected ? (
          <Text variant="caption" style={{ marginTop: 2 }}>
            {selected.estimated_pickup_minutes} min to pickup + {selected.estimated_delivery_minutes}{' '}
            min delivery · {selected.distance_km.toFixed(1)} km
          </Text>
        ) : null}
      </Card>

      {formError ? (
        <View style={styles.notice}>
          <Notice tone="error" message={formError} />
        </View>
      ) : null}

      <Button
        label={selected ? `Place order · ${formatMoney(total)}` : 'Place order'}
        icon={Check}
        size="lg"
        disabled={!selected}
        loading={orderMutation.isPending}
        style={{ marginTop: spacing.lg }}
        onPress={() => orderMutation.mutate()}
      />
      <Text variant="caption" align="center" style={{ marginTop: spacing.sm }}>
        You will get a delivery PIN to share with the rider when the order arrives.
      </Text>
    </Screen>
  );
}

function QuoteExpiry({ expiresAt }: { expiresAt: string }) {
  const seconds = useCountdown(expiresAt);
  const expired = seconds <= 0;
  return (
    <View style={styles.expiry}>
      <Clock3 size={12} color={expired ? colors.red : colors.textMuted} strokeWidth={2.2} />
      <Text variant="caption" color={expired ? colors.red : colors.textMuted}>
        {expired ? 'Expired — refresh' : `Held ${formatCountdown(seconds)}`}
      </Text>
    </View>
  );
}

function OptionCard({
  option,
  selected,
  onPress,
}: {
  option: DeliveryOption;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={[styles.option, selected && styles.optionSelected]}
    >
      <View style={styles.optionTop}>
        <ModeIconBadge mode={option.mode} size={40} />
        <View style={styles.flex}>
          <View style={styles.optionTitleRow}>
            <Text variant="bodyStrong">{option.label}</Text>
            {option.recommended ? <Badge label="Recommended" tone="green" /> : null}
          </View>
          <Text variant="caption" style={{ marginTop: 2 }}>
            {option.description}
          </Text>
        </View>
        <View style={styles.optionPrice}>
          <Text variant="bodyStrong" color={colors.greenDark}>
            {formatMoney(option.delivery_fee_pesewas + option.service_fee_pesewas)}
          </Text>
          <Text variant="caption">fees</Text>
        </View>
      </View>
      <View style={styles.optionMeta}>
        <View style={styles.metaItem}>
          <Clock3 size={13} color={colors.textMuted} strokeWidth={2.1} />
          <Text variant="caption">
            {option.estimated_pickup_minutes + option.estimated_delivery_minutes} min
          </Text>
        </View>
        <View style={styles.metaItem}>
          <Navigation size={13} color={colors.textMuted} strokeWidth={2.1} />
          <Text variant="caption">{option.distance_km.toFixed(1)} km</Text>
        </View>
        <View style={styles.metaItem}>
          <Users size={13} color={colors.textMuted} strokeWidth={2.1} />
          <Text variant="caption">
            {option.available_partner_count} partner
            {option.available_partner_count === 1 ? '' : 's'}
          </Text>
        </View>
      </View>
      {option.limitations.length ? (
        <Text variant="caption" style={{ marginTop: spacing.sm }}>
          {option.limitations.join(' · ')}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  section: {
    marginTop: spacing.xl,
  },
  detailsToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: spacing.md,
    alignSelf: 'flex-start',
    paddingVertical: 2,
  },
  detailsCard: {
    gap: spacing.md,
    marginTop: spacing.md,
  },
  twoCol: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  priorityGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  priorityCard: {
    flexBasis: '47%',
    flexGrow: 1,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.card,
    borderRadius: radii.lg,
    padding: spacing.md,
  },
  priorityCardActive: {
    borderColor: colors.green,
    backgroundColor: colors.greenTint,
  },
  optionsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginBottom: spacing.sm,
  },
  expiry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  optionList: {
    gap: spacing.sm + 2,
  },
  option: {
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.card,
    borderRadius: radii.xl,
    padding: spacing.md + 2,
  },
  optionSelected: {
    borderColor: colors.green,
    backgroundColor: colors.greenTint,
  },
  optionTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  optionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  optionPrice: {
    alignItems: 'flex-end',
  },
  optionMeta: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
    marginTop: spacing.md,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  unavailable: {
    gap: 2,
    marginTop: spacing.sm,
  },
  paymentCard: {
    padding: spacing.md,
  },
  paymentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  paymentIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: colors.greenSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  totals: {
    marginTop: spacing.xl,
  },
  totalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  notice: {
    marginTop: spacing.md,
  },
});
