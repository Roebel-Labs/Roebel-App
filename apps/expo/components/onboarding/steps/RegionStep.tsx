import React, { useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import Svg, { Polyline } from 'react-native-svg';
import { useTheme } from '@/context/ThemeContext';
import { Mapbox, mapboxToken } from '@/lib/map/mapbox';
import {
  DEFAULT_RADIUS_KM,
  DEFAULT_STATE,
  RADIUS_STEPS,
  stateByCode,
  usePlacePrefs,
  type Ring,
} from '@/lib/place-prefs';
import { circleRing, closeRing, ringBounds, simplifyPath, type LngLat } from '@/lib/geo-shapes';
import { StepShell, type StepProps } from '@/components/onboarding/StepShell';
import { AnimatedNumber } from '@/components/onboarding/AnimatedNumber';

type Mode = 'radius' | 'drawn';
type Pt = { x: number; y: number };

const FIT_PADDING = 48;

/**
 * Step 6 — Mein Gebiet. Segmented "Umkreis | Zeichnen" over a light Mapbox map.
 *  - Umkreis: circle around the Heimatort, − / + through RADIUS_STEPS, camera fits the circle.
 *  - Zeichnen: the map stops panning while a stroke is armed; the finger draws a freehand line
 *    (screen points → Douglas–Peucker → map coordinates), closed into a polygon. Several areas,
 *    each deletable; "×" cancels the current stroke.
 * Summary card + "Auswahl übernehmen".
 */
export function RegionStep({
  mode,
  onDone,
  onBack,
  stepIndex,
  stepCount,
  onEditHome,
}: StepProps & { onEditHome?: () => void }) {
  const { colors, isDark } = useTheme();
  const { prefs, save } = usePlacePrefs();
  const state = stateByCode(prefs.stateCode ?? DEFAULT_STATE);
  const center: LngLat =
    prefs.homeLng != null && prefs.homeLat != null ? [prefs.homeLng, prefs.homeLat] : state?.center ?? [12.6, 53.38];

  const [regionMode, setRegionMode] = useState<Mode>(prefs.regionMode ?? 'radius');
  const [radiusKm, setRadiusKm] = useState<number>(prefs.radiusKm ?? DEFAULT_RADIUS_KM);
  const [areas, setAreas] = useState<LngLat[][]>(() => (prefs.regions ?? []).map((p) => p[0] as LngLat[]));
  const [armed, setArmed] = useState(() => (prefs.regions ?? []).length === 0);
  const [stroke, setStroke] = useState<Pt[]>([]);
  const [saving, setSaving] = useState(false);

  const mapRef = useRef<any>(null);
  const cameraRef = useRef<any>(null);
  const strokeRef = useRef<Pt[]>([]);

  const circle = useMemo(() => circleRing(center, radiusKm), [center[0], center[1], radiusKm]); // eslint-disable-line react-hooks/exhaustive-deps

  // Camera: fit the circle (Umkreis) or all drawn areas (Zeichnen). Declarative `bounds` on the
  // Camera, not an imperative fitBounds in an effect: that ran before the map had a viewport and
  // sent the camera to ~0°/0° (central Africa).
  const fit = useMemo(() => {
    const rings = regionMode === 'radius' ? [circle] : areas.length ? areas : [circleRing(center, 20)];
    return ringBounds(rings);
  }, [regionMode, circle, areas]); // eslint-disable-line react-hooks/exhaustive-deps

  const stepRadius = (dir: 1 | -1) => {
    const i = RADIUS_STEPS.indexOf(radiusKm as (typeof RADIUS_STEPS)[number]);
    const next = RADIUS_STEPS[Math.max(0, Math.min(RADIUS_STEPS.length - 1, (i < 0 ? 2 : i) + dir))];
    if (next !== radiusKm) {
      Haptics.selectionAsync().catch(() => {});
      setRadiusKm(next);
    }
  };

  const finishStroke = async (pts: Pt[]) => {
    setStroke([]);
    strokeRef.current = [];
    if (pts.length < 6 || !mapRef.current?.getCoordinateFromView) return;
    const simple = simplifyPath(pts, 5);
    if (simple.length < 3) return;
    try {
      const coords = (await Promise.all(
        simple.map((p) => mapRef.current.getCoordinateFromView([p.x, p.y])),
      )) as LngLat[];
      const ring = closeRing(coords.filter((c) => Array.isArray(c) && c.length === 2));
      if (ring.length >= 4) {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        setAreas((a) => [...a, ring]);
        setArmed(false);
      }
    } catch {
      // Conversion failed (map not ready) — the stroke is dropped; the person can draw again.
    }
  };

  // The handlers only read the refs while a gesture runs, never during render.
  const responder = useMemo(
    () =>
      // eslint-disable-next-line react-hooks/refs
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (e) => {
          strokeRef.current = [{ x: e.nativeEvent.locationX, y: e.nativeEvent.locationY }];
          setStroke(strokeRef.current);
        },
        onPanResponderMove: (e) => {
          const p = { x: e.nativeEvent.locationX, y: e.nativeEvent.locationY };
          const last = strokeRef.current[strokeRef.current.length - 1];
          if (last && Math.hypot(p.x - last.x, p.y - last.y) < 3) return;
          strokeRef.current = [...strokeRef.current, p];
          setStroke(strokeRef.current);
        },
        onPanResponderRelease: () => void finishStroke(strokeRef.current),
        onPanResponderTerminate: () => void finishStroke(strokeRef.current),
      }),
    [],
  );

  const drawing = regionMode === 'drawn' && armed;
  const canSave = regionMode === 'radius' || areas.length > 0;

  const confirm = async () => {
    if (!canSave) return;
    setSaving(true);
    await save(
      regionMode === 'radius'
        ? { regionMode: 'radius', radiusKm }
        : { regionMode: 'drawn', regions: areas.map((r) => [r as Ring]) },
    );
    setSaving(false);
    onDone();
  };

  const fill = isDark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.10)';
  const line = isDark ? '#FFFFFF' : '#000000';
  const circleShape = { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [circle] } };
  const areaShape = {
    type: 'FeatureCollection',
    features: areas.map((r, i) => ({ type: 'Feature', id: i, properties: {}, geometry: { type: 'Polygon', coordinates: [r] } })),
  };
  const mapReady = !!Mapbox && !!mapboxToken;

  return (
    <StepShell
      mode={mode}
      editTitle="Mein Gebiet"
      stepIndex={stepIndex}
      stepCount={stepCount}
      onBack={onBack}
      onNext={confirm}
      nextLabel="Auswahl übernehmen"
      nextDisabled={!canSave}
      busy={saving}
      bleed
    >
      <View style={styles.segmentWrap}>
        <View style={[styles.segment, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          {(['radius', 'drawn'] as const).map((m) => {
            const active = regionMode === m;
            return (
              <Pressable
                key={m}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setRegionMode(m);
                  if (m === 'drawn' && areas.length === 0) setArmed(true);
                }}
                style={[styles.segBtn, active && { backgroundColor: colors.background, borderColor: colors.border }]}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.segText, { color: active ? colors.textPrimary : colors.textSecondary }]}>
                  {m === 'radius' ? 'Umkreis' : 'Zeichnen'}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.mapWrap}>
        {mapReady ? (
          <Mapbox.MapView
            ref={mapRef}
            style={StyleSheet.absoluteFill}
            styleURL={isDark ? Mapbox.StyleURL?.Dark : Mapbox.StyleURL?.Light}
            logoEnabled={false}
            attributionEnabled={false}
            compassEnabled={false}
            scaleBarEnabled={false}
            rotateEnabled={false}
            pitchEnabled={false}
            scrollEnabled={!drawing}
            zoomEnabled={!drawing}
          >
            <Mapbox.Camera
              ref={cameraRef}
              defaultSettings={{ centerCoordinate: center, zoomLevel: 9 }}
              bounds={
                fit
                  ? {
                      ne: fit.ne,
                      sw: fit.sw,
                      paddingTop: FIT_PADDING,
                      paddingBottom: FIT_PADDING,
                      paddingLeft: FIT_PADDING,
                      paddingRight: FIT_PADDING,
                    }
                  : undefined
              }
              animationDuration={500}
              animationMode="easeTo"
            />
            {regionMode === 'radius' ? (
              <Mapbox.ShapeSource id="region-circle" shape={circleShape}>
                <Mapbox.FillLayer id="region-circle-fill" style={{ fillColor: fill }} />
                <Mapbox.LineLayer id="region-circle-line" style={{ lineColor: line, lineWidth: 2 }} />
              </Mapbox.ShapeSource>
            ) : (
              <Mapbox.ShapeSource id="region-areas" shape={areaShape}>
                <Mapbox.FillLayer id="region-areas-fill" style={{ fillColor: fill }} />
                <Mapbox.LineLayer id="region-areas-line" style={{ lineColor: line, lineWidth: 2 }} />
              </Mapbox.ShapeSource>
            )}
            <Mapbox.PointAnnotation id="region-home" coordinate={center}>
              <View style={[styles.homeDot, { backgroundColor: line, borderColor: colors.background }]} />
            </Mapbox.PointAnnotation>
          </Mapbox.MapView>
        ) : (
          <View style={[StyleSheet.absoluteFill, styles.mapFallback, { backgroundColor: colors.surface }]}>
            <Text style={{ color: colors.textSecondary }}>Karte nur in der installierten App</Text>
          </View>
        )}

        {drawing && (
          <View style={StyleSheet.absoluteFill} {...responder.panHandlers}>
            <Svg style={StyleSheet.absoluteFill}>
              {stroke.length > 1 && (
                <Polyline
                  points={stroke.map((p) => `${p.x},${p.y}`).join(' ')}
                  fill="none"
                  stroke={line}
                  strokeWidth={3}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              )}
            </Svg>
            {stroke.length === 0 && (
              <View pointerEvents="none" style={styles.drawHintWrap}>
                <Text style={[styles.drawHint, { backgroundColor: colors.background, color: colors.textPrimary, borderColor: colors.border }]}>
                  Umrande dein Gebiet mit dem Finger
                </Text>
              </View>
            )}
          </View>
        )}

        {drawing && (
          <Pressable
            onPress={() => {
              setStroke([]);
              strokeRef.current = [];
              setArmed(false);
            }}
            style={[styles.cancelFab, { backgroundColor: colors.background, borderColor: colors.border }]}
            accessibilityRole="button"
            accessibilityLabel="Zeichnen abbrechen"
          >
            <Ionicons name="close" size={20} color={colors.textPrimary} />
          </Pressable>
        )}

        {/* Contrast pill on the map (inverted theme colours), bottom centre. */}
        {regionMode === 'drawn' && !drawing && (
          <View pointerEvents="box-none" style={styles.morePillWrap}>
            <Pressable
              onPress={() => setArmed(true)}
              style={[styles.morePill, { backgroundColor: colors.textPrimary }]}
              accessibilityRole="button"
            >
              <Ionicons name="add" size={18} color={colors.background} />
              <Text style={[styles.moreText, { color: colors.background }]}>
                {areas.length ? 'Weiterer Bereich' : 'Bereich zeichnen'}
              </Text>
            </Pressable>
          </View>
        )}
      </View>

      <View style={[styles.card, { backgroundColor: colors.background, borderColor: colors.border }]}>
        {regionMode === 'radius' ? (
          <View style={styles.radiusRow}>
            <View>
              <Text style={[styles.cardLabel, { color: colors.textSecondary }]}>Dein Umkreis</Text>
              <View style={styles.kmRow}>
                <AnimatedNumber value={radiusKm} style={[styles.km, { color: colors.textPrimary }]} />
                <Text style={[styles.kmUnit, { color: colors.textPrimary }]}> km</Text>
              </View>
            </View>
            <View style={styles.stepper}>
              <RoundButton icon="remove" onPress={() => stepRadius(-1)} disabled={radiusKm <= RADIUS_STEPS[0]} />
              <RoundButton
                icon="add"
                onPress={() => stepRadius(1)}
                disabled={radiusKm >= RADIUS_STEPS[RADIUS_STEPS.length - 1]}
              />
            </View>
          </View>
        ) : (
          <View>
            {areas.map((_, i) => (
              <View key={i} style={[styles.areaRow, { borderColor: colors.border }]}>
                <Text style={[styles.areaText, { color: colors.textPrimary }]}>Bereich {i + 1}</Text>
                <Pressable
                  onPress={() => setAreas((a) => a.filter((__, j) => j !== i))}
                  style={[styles.trash, { borderColor: colors.border }]}
                  accessibilityRole="button"
                  accessibilityLabel={`Bereich ${i + 1} löschen`}
                >
                  <Ionicons name="trash-outline" size={16} color={colors.textPrimary} />
                </Pressable>
              </View>
            ))}
          </View>
        )}

        <View style={[styles.summary, { borderTopColor: colors.border }]}>
          <Text style={[styles.summaryText, { color: colors.textSecondary }]}>
            Mein Nachrichtengebiet:{' '}
            <Text style={{ color: colors.textPrimary }}>
              {regionMode === 'radius'
                ? `Umkreis ${radiusKm} km`
                : `Auf der Karte gezeichnet (${areas.length} ${areas.length === 1 ? 'Bereich' : 'Bereiche'})`}
            </Text>
          </Text>
          <View style={styles.homeRow}>
            <Text style={[styles.summaryText, { color: colors.textSecondary }]}>
              Hauptort: <Text style={{ color: colors.textPrimary }}>{prefs.homeName ?? '–'}</Text>
            </Text>
            <Pressable
              onPress={onEditHome ?? onBack}
              hitSlop={8}
              style={[styles.pencil, { borderColor: colors.border }]}
              accessibilityRole="button"
              accessibilityLabel="Hauptort ändern"
            >
              <Ionicons name="pencil" size={14} color={colors.textPrimary} />
            </Pressable>
          </View>
        </View>
      </View>
    </StepShell>
  );
}

function RoundButton({ icon, onPress, disabled }: { icon: 'add' | 'remove'; onPress: () => void; disabled?: boolean }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[styles.round, { borderColor: colors.border }, disabled && { opacity: 0.35 }]}
      accessibilityRole="button"
      accessibilityLabel={icon === 'add' ? 'Umkreis vergrößern' : 'Umkreis verkleinern'}
    >
      <Ionicons name={icon} size={22} color={colors.textPrimary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  segmentWrap: { paddingHorizontal: 24, paddingBottom: 12 },
  segment: { flexDirection: 'row', borderRadius: 999, borderWidth: 1, padding: 4 },
  segBtn: {
    flex: 1,
    height: 38,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  segText: { fontFamily: 'MonaSans-SemiBold', fontSize: 14 },
  mapWrap: { flex: 1, overflow: 'hidden' },
  mapFallback: { alignItems: 'center', justifyContent: 'center' },
  homeDot: { width: 14, height: 14, borderRadius: 7, borderWidth: 3 },
  drawHintWrap: { position: 'absolute', top: 16, left: 0, right: 0, alignItems: 'center' },
  drawHint: {
    fontFamily: 'MonaSans-Medium',
    fontSize: 14,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    overflow: 'hidden',
  },
  cancelFab: {
    position: 'absolute',
    right: 16,
    bottom: 16,
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    marginHorizontal: 16,
    marginTop: -24,
    borderRadius: 24,
    borderWidth: 1,
    padding: 18,
  },
  radiusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardLabel: { fontFamily: 'MonaSans-Medium', fontSize: 13 },
  kmRow: { flexDirection: 'row', alignItems: 'baseline' },
  km: { fontFamily: 'MonaSansSemiCondensed-Bold', fontSize: 40, lineHeight: 46 },
  kmUnit: { fontFamily: 'MonaSansSemiCondensed-Bold', fontSize: 22 },
  stepper: { flexDirection: 'row', gap: 10 },
  round: { width: 48, height: 48, borderRadius: 24, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  areaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: 8,
  },
  areaText: { fontFamily: 'MonaSans-SemiBold', fontSize: 15 },
  trash: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  morePillWrap: { position: 'absolute', left: 0, right: 0, bottom: 16, alignItems: 'center' },
  morePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 11,
  },
  moreText: { fontFamily: 'MonaSans-SemiBold', fontSize: 15 },
  summary: { borderTopWidth: StyleSheet.hairlineWidth, marginTop: 14, paddingTop: 12, gap: 6 },
  summaryText: { fontFamily: 'MonaSans-Medium', fontSize: 14 },
  homeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  pencil: { width: 30, height: 30, borderRadius: 15, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
