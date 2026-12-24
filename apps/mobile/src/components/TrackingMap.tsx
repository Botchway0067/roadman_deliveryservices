import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  Linking,
  Pressable,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Svg, { Circle, Path, Polyline, Rect } from 'react-native-svg';
import { Clock3, MapPin, Package, Radio, WifiOff } from 'lucide-react-native';

import { useReduceMotion } from '@/lib/motion';
import {
  bearingDegrees,
  buildRoute,
  fetchRoadRoute,
  fitMapView,
  formatDistanceKm,
  haversineKm,
  locationAgeLabel,
  pointAlongRoute,
  snapToRoute,
  TILE_SIZE,
  tilesForView,
  toScreen,
  type LatLng,
  type MapTile,
  type MapView,
} from '@/lib/tracking';
import { colors, fonts, radii, shadows, spacing } from '@/theme';
import type { DeliveryMode, DeliveryTracking } from '@/types/api';
import { Card } from './Surface';
import { Text } from './Text';

type DisplayPosition = { point: LatLng; bearing: number };

const MAP_HEIGHT = 250;

function toLatLng(latitude: number | null, longitude: number | null): LatLng | null {
  if (latitude == null || longitude == null) return null;
  return { latitude, longitude };
}

function polylinePoints(points: LatLng[], view: MapView, width: number, height: number): string {
  return points
    .map((point) => {
      const screen = toScreen(point, view, width, height);
      return `${screen.x.toFixed(1)},${screen.y.toFixed(1)}`;
    })
    .join(' ');
}

function clockLabel(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const hours = date.getHours();
  const displayHour = hours % 12 === 0 ? 12 : hours % 12;
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${displayHour}:${minutes}${hours >= 12 ? 'pm' : 'am'}`;
}

// Top-down, mode-aware glyph so the marker reads as whoever is riding/driving/walking.
function RiderGlyph({ size = 22, mode = 'moto' }: { size?: number; mode?: DeliveryMode | null }) {
  if (mode === 'drive') {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Rect x="5.4" y="2.6" width="13.2" height="18.8" rx="4.4" fill={colors.greenDark} />
        <Rect x="7.4" y="6.4" width="9.2" height="3.6" rx="1.5" fill="#FFFFFF" fillOpacity={0.9} />
        <Rect x="7.8" y="14.4" width="8.4" height="3" rx="1.3" fill="#FFFFFF" fillOpacity={0.55} />
        <Circle cx="8.1" cy="4.2" r="1" fill="#FFFFFF" fillOpacity={0.9} />
        <Circle cx="15.9" cy="4.2" r="1" fill="#FFFFFF" fillOpacity={0.9} />
      </Svg>
    );
  }
  if (mode === 'walk') {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Circle cx="12" cy="4.2" r="2.3" fill={colors.greenDark} />
        <Rect x="9.4" y="6.6" width="5.2" height="8.2" rx="2.6" fill={colors.greenDark} />
        <Path
          d="M9 9.2 6.4 12.4M15 9.2l2.6 3.2"
          stroke={colors.greenDark}
          strokeWidth={1.9}
          strokeLinecap="round"
        />
        <Path
          d="M10.4 14.2 8 20.4M13.6 14.2 16 20.4"
          stroke={colors.greenDark}
          strokeWidth={2.4}
          strokeLinecap="round"
        />
        <Circle cx="12" cy="10" r="1.1" fill="#FFFFFF" />
      </Svg>
    );
  }
  if (mode === 'cycle') {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Rect x="10.6" y="0.8" width="2.8" height="5.6" rx="1.4" fill={colors.greenDark} />
        <Rect x="10.6" y="17.6" width="2.8" height="5.6" rx="1.4" fill={colors.greenDark} />
        <Path
          d="M12 6.4v11.2M8.6 8.4l6.8 7M15.4 8.4l-6.8 7"
          stroke={colors.greenDark}
          strokeWidth={1.2}
          strokeLinecap="round"
          opacity={0.75}
        />
        <Circle cx="12" cy="4.6" r="2" fill={colors.greenDark} />
        <Rect x="8.7" y="7.4" width="6.6" height="9.2" rx="3.2" fill={colors.greenDark} />
        <Path d="M6 9.4h12" stroke={colors.greenDark} strokeWidth={1.8} strokeLinecap="round" />
        <Circle cx="12" cy="12" r="1.5" fill="#FFFFFF" />
      </Svg>
    );
  }
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Rect x="9.6" y="1.5" width="4.8" height="4.2" rx="2.1" fill={colors.greenDark} />
      <Rect x="8.4" y="6" width="7.2" height="12.6" rx="3.3" fill={colors.greenDark} />
      <Rect x="9.6" y="18.2" width="4.8" height="4.3" rx="2.1" fill={colors.greenDark} />
      <Path
        d="M5.2 8.1h13.6"
        stroke={colors.greenDark}
        strokeWidth={2}
        strokeLinecap="round"
      />
      <Circle cx="12" cy="11.4" r="1.7" fill="#FFFFFF" />
    </Svg>
  );
}

function MapTiles({ tiles }: { tiles: MapTile[] }) {
  return (
    <>
      {tiles.map((tile) => (
        <Image
          key={tile.key}
          source={{ uri: tile.url }}
          style={[styles.tile, { left: tile.left, top: tile.top }]}
          fadeDuration={0}
          pointerEvents="none"
        />
      ))}
    </>
  );
}

export function TrackingMap({
  tracking,
  style,
}: {
  tracking: DeliveryTracking;
  style?: StyleProp<ViewStyle>;
}) {
  return <TrackingMapInner key={tracking.order_id} tracking={tracking} style={style} />;
}

function TrackingMapInner({
  tracking,
  style,
}: {
  tracking: DeliveryTracking;
  style?: StyleProp<ViewStyle>;
}) {
  const reduceMotion = useReduceMotion();
  const pickup = useMemo(
    () => toLatLng(tracking.pickup_latitude, tracking.pickup_longitude),
    [tracking.pickup_latitude, tracking.pickup_longitude],
  );
  const destination = useMemo(
    () => toLatLng(tracking.delivery_latitude, tracking.delivery_longitude),
    [tracking.delivery_latitude, tracking.delivery_longitude],
  );
  const riderTarget = useMemo(
    () =>
      tracking.active_delivery
        ? toLatLng(tracking.partner_latitude, tracking.partner_longitude)
        : null,
    [tracking.active_delivery, tracking.partner_latitude, tracking.partner_longitude],
  );
  const isPickedUp = tracking.status === 'picked_up';

  const [size, setSize] = useState({ width: 0, height: MAP_HEIGHT });
  const [fullRoute, setFullRoute] = useState<{ key: string; points: LatLng[] } | null>(null);
  const [approachRoute, setApproachRoute] = useState<{ origin: LatLng; points: LatLng[] } | null>(
    null,
  );
  const approachOriginRef = useRef<LatLng | null>(null);

  const riderX = useRef(new Animated.Value(0)).current;
  const riderY = useRef(new Animated.Value(0)).current;
  const riderBearing = useRef(new Animated.Value(0)).current;
  const riderBob = useRef(new Animated.Value(0)).current;
  const haloPulse = useRef(new Animated.Value(0)).current;
  const displayRef = useRef<DisplayPosition | null>(null);
  const lastTargetRef = useRef('');
  const rafRef = useRef<number | null>(null);
  const [positioned, setPositioned] = useState(false);

  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    const nextWidth = Math.round(width);
    const nextHeight = Math.round(height);
    setSize((current) =>
      current.width === nextWidth && current.height === nextHeight
        ? current
        : { width: nextWidth, height: nextHeight },
    );
  };

  const legKey =
    pickup && destination
      ? `${pickup.latitude.toFixed(4)},${pickup.longitude.toFixed(4)}>${destination.latitude.toFixed(4)},${destination.longitude.toFixed(4)}`
      : '';
  const activeFullRoute = fullRoute && fullRoute.key === legKey ? fullRoute.points : null;

  useEffect(() => {
    if (!legKey || !pickup || !destination || !tracking.active_delivery) return;
    if (fullRoute?.key === legKey) return;
    let active = true;
    void fetchRoadRoute(pickup, destination).then((route) => {
      if (active && route) setFullRoute({ key: legKey, points: route });
    });
    return () => {
      active = false;
    };
  }, [legKey, pickup, destination, tracking.active_delivery, fullRoute]);

  useEffect(() => {
    if (tracking.status !== 'rider_assigned' || !riderTarget || !pickup) return;
    if (approachRoute && haversineKm(approachRoute.origin, riderTarget) <= 0.25) return;
    if (
      !approachRoute &&
      approachOriginRef.current &&
      haversineKm(approachOriginRef.current, riderTarget) < 0.03
    ) {
      return;
    }
    let active = true;
    const requestedFrom = riderTarget;
    approachOriginRef.current = requestedFrom;
    void fetchRoadRoute(riderTarget, pickup).then((route) => {
      if (!active || !route) return;
      setApproachRoute({ origin: requestedFrom, points: route });
    });
    return () => {
      active = false;
    };
  }, [tracking.status, riderTarget, pickup, approachRoute]);

  const activeApproach =
    tracking.status === 'rider_assigned' &&
    approachRoute &&
    riderTarget &&
    haversineKm(approachRoute.origin, riderTarget) <= 0.6
      ? approachRoute.points
      : null;

  const pathPoints = useMemo<LatLng[] | null>(() => {
    if (isPickedUp) {
      if (activeFullRoute) return activeFullRoute;
      if (pickup && destination) return [pickup, destination];
      return null;
    }
    if (tracking.status === 'rider_assigned' && activeApproach) return activeApproach;
    return null;
  }, [
    isPickedUp,
    activeFullRoute,
    pickup,
    destination,
    tracking.status,
    activeApproach,
  ]);

  const routeGeom = useMemo(
    () => (pathPoints && pathPoints.length >= 2 ? buildRoute(pathPoints) : null),
    [pathPoints],
  );

  const plannedRoute = useMemo<LatLng[] | null>(() => {
    if (activeFullRoute) return activeFullRoute;
    if (pickup && destination) return [pickup, destination];
    return null;
  }, [activeFullRoute, pickup, destination]);
  const plannedIsFallback = !activeFullRoute;

  const approachLine = useMemo<LatLng[] | null>(() => {
    if (tracking.status !== 'rider_assigned') return null;
    if (activeApproach) return activeApproach;
    if (riderTarget && pickup) return [riderTarget, pickup];
    return null;
  }, [tracking.status, activeApproach, riderTarget, pickup]);

  const viewPoints = useMemo(() => {
    const points: LatLng[] = [];
    if (pickup) points.push(pickup);
    if (destination) points.push(destination);
    if (activeFullRoute) points.push(...activeFullRoute);
    if (riderTarget) points.push(riderTarget);
    return points;
  }, [pickup, destination, activeFullRoute, riderTarget]);

  const view = useMemo(
    () =>
      size.width > 0 && size.height > 0
        ? fitMapView(viewPoints, size.width, size.height, 44)
        : null,
    [viewPoints, size.width, size.height],
  );

  const viewKey = view
    ? `${view.zoom}:${view.centerWorld.x.toFixed(1)}:${view.centerWorld.y.toFixed(1)}`
    : '';

  useEffect(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (!riderTarget || !view || size.width <= 0 || size.height <= 0) {
      if (!riderTarget) {
        setPositioned(false);
        displayRef.current = null;
        lastTargetRef.current = '';
      }
      return;
    }

    const width = size.width;
    const height = size.height;
    const place = (next: DisplayPosition) => {
      const screen = toScreen(next.point, view, width, height);
      riderX.setValue(screen.x);
      riderY.setValue(screen.y);
      riderBearing.setValue(next.bearing);
    };

    const targetKey = [
      isPickedUp ? 'picked' : tracking.status,
      riderTarget.latitude.toFixed(5),
      riderTarget.longitude.toFixed(5),
      routeGeom ? `${routeGeom.points.length}:${routeGeom.totalKm.toFixed(3)}` : 'noroute',
      viewKey,
      `${width}x${height}`,
    ].join(':');
    const current = displayRef.current;
    if (lastTargetRef.current === targetKey && current) {
      place(current);
      return;
    }
    lastTargetRef.current = targetKey;

    const snappedTarget = routeGeom ? snapToRoute(routeGeom, riderTarget) : null;
    const targetPoint = snappedTarget ? snappedTarget.point : riderTarget;
    const targetBearing =
      snappedTarget?.bearing ?? (current ? bearingDegrees(current.point, targetPoint) : 0);

    // First fix, or reduced motion: snap straight to the new position.
    if (!current || reduceMotion) {
      const next = { point: targetPoint, bearing: targetBearing };
      displayRef.current = next;
      place(next);
      setPositioned(true);
      return;
    }

    // Between GPS updates, glide the marker along the road route and keep it
    // rotated toward the direction of travel.
    const startSnapped = routeGeom ? snapToRoute(routeGeom, current.point) : null;
    const startAlong = startSnapped?.distanceKm ?? 0;
    const endAlong = snappedTarget?.distanceKm ?? 0;
    const travelKm = routeGeom
      ? Math.abs(endAlong - startAlong)
      : haversineKm(current.point, targetPoint);
    const duration = Math.max(900, Math.min(12_000, (travelKm / 0.007) * 1000));
    const startTime = Date.now();
    let lastRender = 0;

    const step = () => {
      const now = Date.now();
      const progress = Math.min(1, (now - startTime) / duration);
      if (progress >= 1 || now - lastRender >= 30) {
        lastRender = now;
        let next: DisplayPosition;
        if (routeGeom && snappedTarget) {
          const along = startAlong + (endAlong - startAlong) * progress;
          const position = pointAlongRoute(routeGeom, along);
          next = { point: position.point, bearing: position.bearing };
        } else {
          next = {
            point: {
              latitude: current.point.latitude + (targetPoint.latitude - current.point.latitude) * progress,
              longitude: current.point.longitude + (targetPoint.longitude - current.point.longitude) * progress,
            },
            bearing: targetBearing,
          };
        }
        displayRef.current = next;
        place(next);
      }
      if (progress < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        rafRef.current = null;
      }
    };
    rafRef.current = requestAnimationFrame(step);

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [
    riderTarget,
    routeGeom,
    isPickedUp,
    tracking.status,
    reduceMotion,
    view,
    viewKey,
    size.width,
    size.height,
    riderX,
    riderY,
    riderBearing,
  ]);

  const tiles = useMemo(
    () => (view && size.width > 0 ? tilesForView(view, size.width, size.height) : []),
    [view, size.width, size.height],
  );

  const pickupScreen =
    view && pickup && size.width > 0 ? toScreen(pickup, view, size.width, size.height) : null;
  const destinationScreen =
    view && destination && size.width > 0
      ? toScreen(destination, view, size.width, size.height)
      : null;

  const updated = locationAgeLabel(
    tracking.partner_location_age_seconds,
    tracking.partner_location_updated_at,
  );
  const updatedClock = clockLabel(tracking.partner_location_updated_at);
  const hasRiderPosition = Boolean(riderTarget);
  const isStale = hasRiderPosition && !tracking.partner_location_fresh;
  const eta = tracking.eta_minutes ?? tracking.estimated_delivery_minutes;
  const distance = formatDistanceKm(tracking.distance_remaining_km);

  const riderRotate = riderBearing.interpolate({
    inputRange: [0, 360],
    outputRange: ['0deg', '360deg'],
  });
  const riderMode: DeliveryMode = tracking.partner_mode ?? tracking.delivery_mode ?? 'moto';
  const shouldAnimateRider = Boolean(riderTarget) && tracking.partner_location_fresh && !reduceMotion;

  useEffect(() => {
    if (!shouldAnimateRider) {
      riderBob.stopAnimation();
      haloPulse.stopAnimation();
      riderBob.setValue(0);
      haloPulse.setValue(0);
      return;
    }
    const bobLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(riderBob, {
          toValue: 1,
          duration: 420,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(riderBob, {
          toValue: 0,
          duration: 420,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
    );
    const haloLoop = Animated.loop(
      Animated.timing(haloPulse, {
        toValue: 1,
        duration: 1900,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    );
    bobLoop.start();
    haloLoop.start();
    return () => {
      bobLoop.stop();
      haloLoop.stop();
      riderBob.setValue(0);
      haloPulse.setValue(0);
    };
  }, [shouldAnimateRider, riderBob, haloPulse, riderMode]);

  const badgePalette = !hasRiderPosition
    ? { bg: colors.soft, fg: colors.textSecondary }
    : isStale
      ? { bg: colors.amberSoft, fg: colors.amber }
      : { bg: colors.greenSoft, fg: colors.greenDark };

  if (!pickup && !destination) return null;

  return (
    <View style={style}>
      <Card padded={false} style={styles.card}>
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <View style={styles.iconWrap}>
              <Radio size={17} color={colors.green} strokeWidth={2.3} />
            </View>
            <View style={styles.flex}>
              <Text variant="bodyStrong">Live delivery map</Text>
              <Text variant="caption" numberOfLines={2}>
                Location is shared only while this delivery is active.
              </Text>
            </View>
          </View>
          <View style={[styles.badge, { backgroundColor: badgePalette.bg }]}>
            {!hasRiderPosition ? (
              <Clock3 size={11} color={badgePalette.fg} strokeWidth={2.4} />
            ) : isStale ? (
              <WifiOff size={11} color={badgePalette.fg} strokeWidth={2.4} />
            ) : (
              <View style={[styles.liveDot, { backgroundColor: badgePalette.fg }]} />
            )}
            <Text style={[styles.badgeText, { color: badgePalette.fg }]} numberOfLines={1}>
              {!hasRiderPosition
                ? 'Waiting for GPS'
                : isStale
                  ? `Last known${updated ? ` · ${updated}` : ''}`
                  : `Live${updated ? ` · ${updated}` : ''}`}
            </Text>
          </View>
        </View>

        <View style={styles.map} onLayout={onLayout}>
          {view && size.width > 0 && size.height > 0 ? (
            <>
              <MapTiles tiles={tiles} />

              <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                <Svg width={size.width} height={size.height}>
                  {plannedRoute ? (
                    <>
                      <Polyline
                        points={polylinePoints(plannedRoute, view, size.width, size.height)}
                        fill="none"
                        stroke="rgba(255,255,255,0.85)"
                        strokeWidth={7}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <Polyline
                        points={polylinePoints(plannedRoute, view, size.width, size.height)}
                        fill="none"
                        stroke={colors.green}
                        strokeWidth={4}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeDasharray={plannedIsFallback ? '2 8' : undefined}
                      />
                    </>
                  ) : null}
                  {approachLine ? (
                    <Polyline
                      points={polylinePoints(approachLine, view, size.width, size.height)}
                      fill="none"
                      stroke={colors.blue}
                      strokeWidth={3.5}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeDasharray={activeApproach ? undefined : '7 7'}
                      opacity={0.85}
                    />
                  ) : null}
                </Svg>
              </View>

              {pickupScreen ? (
                <View
                  pointerEvents="none"
                  style={[styles.pickupMarker, { left: pickupScreen.x, top: pickupScreen.y }]}
                >
                  <Package size={15} color={colors.white} strokeWidth={2.4} />
                </View>
              ) : null}

              {destinationScreen ? (
                <View
                  pointerEvents="none"
                  style={[
                    styles.destinationMarker,
                    { left: destinationScreen.x, top: destinationScreen.y },
                  ]}
                >
                  <MapPin size={16} color={colors.white} strokeWidth={2.4} />
                </View>
              ) : null}

              {riderTarget && positioned ? (
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.riderMarker,
                    {
                      opacity: isStale ? 0.78 : 1,
                      transform: [{ translateX: riderX }, { translateY: riderY }],
                    },
                  ]}
                >
                  {!isStale ? (
                    <Animated.View
                      style={[
                        styles.riderHalo,
                        {
                          opacity: haloPulse.interpolate({
                            inputRange: [0, 1],
                            outputRange: [0.75, 0],
                          }),
                          transform: [
                            {
                              scale: haloPulse.interpolate({
                                inputRange: [0, 1],
                                outputRange: [0.85, 1.6],
                              }),
                            },
                          ],
                        },
                      ]}
                    />
                  ) : null}
                  <Animated.View style={{ transform: [{ rotate: riderRotate }] }}>
                    <Animated.View
                      style={{
                        transform: [
                          {
                            translateY: riderBob.interpolate({
                              inputRange: [0, 1],
                              outputRange: [0, -2],
                            }),
                          },
                          {
                            scale: riderBob.interpolate({
                              inputRange: [0, 1],
                              outputRange: [1, 1.06],
                            }),
                          },
                        ],
                      }}
                    >
                      <RiderGlyph size={22} mode={riderMode} />
                    </Animated.View>
                  </Animated.View>
                </Animated.View>
              ) : null}

              <View style={styles.mapFooterOverlay} pointerEvents="box-none">
                <Pressable
                  accessibilityRole="link"
                  accessibilityLabel="Map data copyright OpenStreetMap"
                  onPress={() => {
                    void Linking.openURL('https://www.openstreetmap.org/copyright').catch(() => {});
                  }}
                  style={styles.attribution}
                >
                  <Text style={styles.attributionText}>© OpenStreetMap</Text>
                </Pressable>
                {!hasRiderPosition ? (
                  <View style={styles.waitingPill}>
                    <Text style={styles.waitingText}>
                      Waiting for the partner&apos;s first GPS update…
                    </Text>
                  </View>
                ) : null}
              </View>
            </>
          ) : (
            <View style={styles.placeholder}>
              <Text variant="caption">Loading map…</Text>
            </View>
          )}
        </View>

        <View style={styles.footer}>
          {eta != null && tracking.active_delivery ? (
            <View style={styles.metaItem}>
              <Clock3 size={14} color={colors.green} strokeWidth={2.3} />
              <Text variant="smallStrong">
                {eta} min{tracking.eta_live ? ' (live ETA)' : ''}
              </Text>
            </View>
          ) : null}
          {distance && tracking.active_delivery ? (
            <View style={styles.metaItem}>
              <MapPin size={14} color={colors.green} strokeWidth={2.3} />
              <Text variant="small">{distance} remaining</Text>
            </View>
          ) : null}
          {isStale ? (
            <Text variant="caption" color={colors.amber} style={styles.staleText}>
              Signal delayed — showing the last known position
              {updatedClock ? ` from ${updatedClock}` : ''}
              {updated ? ` (${updated})` : ''}.
            </Text>
          ) : null}
        </View>
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: {
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flex: 1,
    minWidth: 0,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: colors.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: radii.full,
    maxWidth: 150,
  },
  badgeText: {
    fontFamily: fonts.extrabold,
    fontSize: 9.5,
    lineHeight: 13,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  map: {
    height: MAP_HEIGHT,
    backgroundColor: '#E9EFE9',
    overflow: 'hidden',
  },
  placeholder: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tile: {
    position: 'absolute',
    width: TILE_SIZE,
    height: TILE_SIZE,
  },
  pickupMarker: {
    position: 'absolute',
    width: 32,
    height: 32,
    marginLeft: -16,
    marginTop: -16,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: colors.white,
    backgroundColor: colors.green,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
    elevation: 4,
  },
  destinationMarker: {
    position: 'absolute',
    width: 32,
    height: 32,
    marginLeft: -16,
    marginTop: -16,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: colors.white,
    backgroundColor: colors.amber,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
    elevation: 4,
  },
  riderMarker: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 40,
    height: 40,
    marginLeft: -20,
    marginTop: -20,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#BFE0CD',
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 20,
    elevation: 8,
    ...shadows.floating,
  },
  riderHalo: {
    position: 'absolute',
    left: -2,
    top: -2,
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 2,
    borderColor: colors.green,
  },
  mapFooterOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: spacing.sm,
    padding: spacing.sm,
  },
  attribution: {
    backgroundColor: 'rgba(255,255,255,0.9)',
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: 7,
  },
  attributionText: {
    fontFamily: fonts.semibold,
    fontSize: 10,
    lineHeight: 13,
    color: colors.textSecondary,
  },
  waitingPill: {
    backgroundColor: 'rgba(255,255,255,0.92)',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 7,
    maxWidth: '68%',
  },
  waitingText: {
    fontFamily: fonts.bold,
    fontSize: 10.5,
    lineHeight: 14,
    color: colors.textSecondary,
  },
  footer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: spacing.lg,
    rowGap: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  staleText: {
    flexBasis: '100%',
    lineHeight: 17,
  },
});
