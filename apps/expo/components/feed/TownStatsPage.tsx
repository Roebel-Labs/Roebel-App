import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  RefreshControl,
  ActivityIndicator,
  Linking,
} from 'react-native';
import Animated, { type SharedValue } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import {
  fetchTownData,
  formatDate,
  formatIndicator,
  formatNumber,
  formatPower,
  type TownData,
  type TownIndicator,
  type TownSource,
} from '@/lib/town-data';
import { useFeedChromeScroll } from './useFeedChromeScroll';

type Props = {
  /** First time this turns true the data is loaded (no request for people who never open the tab). */
  active: boolean;
  /** Municipality (AGS) to show: the user's Heimatort from the Ortis place scope. */
  ags: string;
  /** Short place name for headings, e.g. "Röbel". */
  placeName: string;
  topPadding: number;
  bottomPadding: number;
  headerTranslateY?: SharedValue<number>;
  headerHeight?: number;
  chromeHidden?: SharedValue<number>;
};

/**
 * "<Ort> in Zahlen": fourth Austausch tab. Public municipal data (population, solar,
 * buses, heat-planning deadline, comparison with similar towns) for the user's Heimatort,
 * from the Stadtstack partner API via the town-data edge function. Every block shows its
 * source link — a condition of the Stadtstack key.
 */
export default function TownStatsPage({
  active,
  ags,
  placeName,
  topPadding,
  bottomPadding,
  headerTranslateY,
  headerHeight,
  chromeHidden,
}: Props) {
  const { colors } = useTheme();
  const [data, setData] = useState<TownData | null>(null);
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  // AGS that was last requested; a Heimatort change while the tab is open loads the new place.
  const requested = useRef<string | null>(null);

  const load = useCallback(async () => {
    const forAgs = ags;
    try {
      setError(false);
      const next = await fetchTownData(forAgs);
      if (requested.current === forAgs) setData(next);
    } catch (e) {
      console.warn('[TownStats] load failed', e);
      if (requested.current === forAgs) setError(true);
    }
  }, [ags]);

  useEffect(() => {
    if (!active || requested.current === ags) return;
    requested.current = ags;
    setData(null);
    load();
  }, [active, ags, load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const scrollHandler = useFeedChromeScroll({ headerTranslateY, headerHeight, chromeHidden });

  return (
    <Animated.ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={[styles.content, { paddingTop: topPadding + 16, paddingBottom: bottomPadding + 40 }]}
      onScroll={scrollHandler}
      scrollEventThrottle={16}
      scrollIndicatorInsets={{ top: topPadding, bottom: bottomPadding }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor={colors.primary}
          progressViewOffset={topPadding}
        />
      }
    >
      <Text style={[styles.pageTitle, { color: colors.textPrimary }]}>{placeName} in Zahlen</Text>
      <Text style={[styles.pageLead, { color: colors.textSecondary }]}>
        Öffentliche Daten über deinen Ort – jede Zahl mit Quelle.
      </Text>

      {!data && !error && (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      )}

      {!data && error && (
        <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.card }]}>
          <Text style={[styles.body, { color: colors.textSecondary }]}>
            Für {placeName} konnten gerade keine Zahlen geladen werden. Vielleicht gibt es hier noch
            keine Daten.
          </Text>
          <Pressable onPress={load} style={styles.retry} accessibilityRole="button">
            <Text style={[styles.retryLabel, { color: colors.primary }]}>Erneut versuchen</Text>
          </Pressable>
        </View>
      )}

      {data && <TownCards data={data} placeName={placeName} />}
    </Animated.ScrollView>
  );
}

function TownCards({ data, placeName }: { data: TownData; placeName: string }) {
  const { colors } = useTheme();
  const { profile, solar, bus, heat, compare, facts } = data;

  return (
    <View style={styles.cards}>
      {profile && (
        <Card>
          <View style={styles.statRow}>
            <Stat value={formatNumber(profile.population)} label="Einwohner" />
            <Stat value={`${formatIndicator(profile.area_km2, '')} km²`} label="Fläche" />
          </View>
          {profile.district && (
            <Text style={[styles.small, { color: colors.textSecondary }]}>Landkreis {profile.district}</Text>
          )}
          <SourceLine sources={[profile.source]} />
        </Card>
      )}

      {solar && (
        <Card icon="sunny-outline" title="Sonnenstrom">
          <Text style={[styles.bigValue, { color: colors.textPrimary }]}>
            {formatNumber(solar.units)} Solaranlagen
          </Text>
          <Text style={[styles.body, { color: colors.textSecondary }]}>
            {solar.kw_is_lower_bound ? 'mind. ' : ''}
            {formatPower(solar.kw)} Leistung · {formatNumber(solar.storage_units)} Batteriespeicher
          </Text>
          <YearBars bars={solar.by_year} />
          <Text style={[styles.small, { color: colors.textSecondary }]}>
            Neue Solaranlagen pro Jahr · {solar.year} bisher {formatNumber(solar.new_this_year)}
          </Text>
          <SourceLine sources={[solar.source]} />
        </Card>
      )}

      {bus && bus.trips > 0 && (
        <Card icon="bus-outline" title="Busse heute">
          <Text style={[styles.bigValue, { color: colors.textPrimary }]}>
            {bus.truncated ? 'über ' : ''}
            {formatNumber(bus.trips)} Fahrten
          </Text>
          {bus.first && bus.last && (
            <Text style={[styles.body, { color: colors.textSecondary }]}>
              Erste Abfahrt {bus.first} · letzte {bus.last}
            </Text>
          )}
          {bus.lines.length > 0 && (
            <View style={styles.chips}>
              {bus.lines.map((l) => (
                <View key={l} style={[styles.chip, { backgroundColor: colors.surface }]}>
                  <Text style={[styles.chipLabel, { color: colors.textPrimary }]}>{l}</Text>
                </View>
              ))}
            </View>
          )}
          <Text style={[styles.small, { color: colors.textSecondary }]}>{bus.note}</Text>
          <SourceLine sources={[bus.source]} />
        </Card>
      )}

      {heat && (
        <Card icon="flame-outline" title="Wärmeplanung">
          <Text style={[styles.bigValue, { color: colors.textPrimary }]}>bis {formatDate(heat.deadline)}</Text>
          <Text style={[styles.body, { color: colors.textSecondary }]}>
            Bis dahin muss {placeName} nach dem Wärmeplanungsgesetz einen Plan haben, wie die Stadt künftig
            klimafreundlich heizt.{' '}
            {heat.plan_found
              ? 'Ein Wärmeplan ist veröffentlicht.'
              : 'Einen veröffentlichten Plan haben wir noch nicht gefunden.'}
          </Text>
          <SourceLine sources={[heat.source]} />
        </Card>
      )}

      {compare && compare.items.length > 0 && (
        <Card icon="git-compare-outline" title="Im Vergleich">
          <Text style={[styles.small, { color: colors.textSecondary }]}>
            {placeName} neben {Math.max(1, (compare.items[0]?.peer_n ?? 15) - 1)} Orten mit ähnlicher
            Einwohnerzahl.
          </Text>
          {compare.items.map((it) => (
            <IndicatorRow key={it.id} item={it} />
          ))}
          <Text style={[styles.small, { color: colors.textTertiary }]}>
            Eine Abweichung ist keine Bewertung und nennt keine Ursache.
          </Text>
          <SourceLine sources={compare.items.map((i) => i.source)} />
        </Card>
      )}

      {facts && facts.items.length > 0 && (
        <Card icon="bulb-outline" title="Gut zu wissen">
          {facts.items.map((it) => (
            <IndicatorRow key={it.id} item={it} />
          ))}
          <SourceLine sources={facts.items.map((i) => i.source)} />
        </Card>
      )}

      <View style={styles.footer}>
        <Pressable
          onPress={() => data.provider.url && Linking.openURL(data.provider.url)}
          accessibilityRole="link"
        >
          <Text style={[styles.small, { color: colors.textTertiary }]}>
            {data.provider.label} · Stand {formatDate(data.fetched_at)}
            {data.stale ? ' (älterer Stand)' : ''}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

function Card({
  icon,
  title,
  children,
}: {
  icon?: React.ComponentProps<typeof Ionicons>['name'];
  title?: string;
  children: React.ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.card }]}>
      {title && (
        <View style={styles.cardHeader}>
          {icon && <Ionicons name={icon} size={16} color={colors.textSecondary} />}
          <Text style={[styles.cardTitle, { color: colors.textSecondary }]}>{title}</Text>
        </View>
      )}
      {children}
    </View>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.stat}>
      <Text style={[styles.bigValue, { color: colors.textPrimary }]}>{value}</Text>
      <Text style={[styles.small, { color: colors.textSecondary }]}>{label}</Text>
    </View>
  );
}

function YearBars({ bars }: { bars: { year: number; units: number }[] }) {
  const { colors } = useTheme();
  const max = Math.max(1, ...bars.map((b) => b.units));
  return (
    <View style={styles.bars}>
      {bars.map((b) => (
        <View key={b.year} style={styles.barCol}>
          <Text style={[styles.barValue, { color: colors.textSecondary }]}>{b.units || ''}</Text>
          <View style={styles.barTrack}>
            <View
              style={[
                styles.bar,
                { height: `${Math.max(2, (b.units / max) * 100)}%`, backgroundColor: colors.primary },
              ]}
            />
          </View>
          <Text style={[styles.barYear, { color: colors.textTertiary }]}>{`'${String(b.year).slice(2)}`}</Text>
        </View>
      ))}
    </View>
  );
}

function IndicatorRow({ item }: { item: TownIndicator }) {
  const { colors } = useTheme();
  const verdictText =
    item.verdict === 'more_favourable'
      ? 'günstiger als ähnliche Orte'
      : item.verdict === 'less_favourable'
        ? 'ungünstiger als ähnliche Orte'
        : null;
  return (
    <View style={[styles.indRow, { borderTopColor: colors.border }]}>
      <View style={styles.indText}>
        <Text style={[styles.indTitle, { color: colors.textPrimary }]}>{item.title}</Text>
        {item.peer_median !== null && (
          <Text style={[styles.small, { color: colors.textSecondary }]}>
            Ähnliche Orte: {formatIndicator(item.peer_median, item.unit)} · {item.period.slice(0, 4)}
          </Text>
        )}
        {verdictText && (
          <Text
            style={[
              styles.small,
              { color: item.verdict === 'more_favourable' ? colors.success : colors.textSecondary },
            ]}
          >
            {verdictText}
          </Text>
        )}
      </View>
      <Text style={[styles.indValue, { color: colors.textPrimary }]}>{formatIndicator(item.value, item.unit)}</Text>
    </View>
  );
}

/** Stadtstack condition: every figure carries its source link. Deduplicated by label. */
function SourceLine({ sources }: { sources: TownSource[] }) {
  const { colors } = useTheme();
  const unique = sources.filter((s, i, all) => all.findIndex((o) => o.label === s.label) === i);
  return (
    <View style={styles.sources}>
      <Text style={[styles.small, { color: colors.textTertiary }]}>Quelle: </Text>
      {unique.map((s, i) => (
        <Pressable
          key={s.label}
          disabled={!s.url}
          onPress={() => s.url && Linking.openURL(s.url)}
          accessibilityRole="link"
          hitSlop={6}
        >
          <Text style={[styles.small, styles.sourceLink, { color: colors.textTertiary }]}>
            {s.label}
            {i < unique.length - 1 ? ', ' : ''}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: 16,
  },
  pageTitle: {
    fontSize: 24,
    fontFamily: 'MonaSansSemiCondensed-Bold',
  },
  pageLead: {
    fontSize: 14,
    fontFamily: 'MonaSans-Regular',
    marginTop: 2,
    marginBottom: 16,
  },
  center: {
    paddingVertical: 48,
    alignItems: 'center',
  },
  cards: {
    gap: 12,
  },
  card: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 16,
    gap: 6,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  cardTitle: {
    fontSize: 13,
    fontFamily: 'MonaSans-Medium',
  },
  statRow: {
    flexDirection: 'row',
    gap: 24,
  },
  stat: {
    flex: 1,
  },
  bigValue: {
    fontSize: 22,
    fontFamily: 'MonaSans-SemiBold',
  },
  body: {
    fontSize: 15,
    lineHeight: 21,
    fontFamily: 'MonaSans-Regular',
  },
  small: {
    fontSize: 12,
    lineHeight: 17,
    fontFamily: 'MonaSans-Regular',
  },
  bars: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
    height: 110,
    marginTop: 10,
  },
  barCol: {
    flex: 1,
    alignItems: 'center',
    height: '100%',
  },
  barValue: {
    fontSize: 11,
    fontFamily: 'MonaSans-Medium',
    height: 16,
  },
  barTrack: {
    flex: 1,
    width: '70%',
    justifyContent: 'flex-end',
  },
  bar: {
    width: '100%',
    borderRadius: 3,
  },
  barYear: {
    fontSize: 11,
    fontFamily: 'MonaSans-Regular',
    marginTop: 4,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  chip: {
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  chipLabel: {
    fontSize: 13,
    fontFamily: 'MonaSans-Medium',
  },
  indRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
    marginTop: 4,
  },
  indText: {
    flex: 1,
  },
  indTitle: {
    fontSize: 15,
    fontFamily: 'MonaSans-Medium',
  },
  indValue: {
    fontSize: 17,
    fontFamily: 'MonaSans-SemiBold',
  },
  sources: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 6,
  },
  sourceLink: {
    textDecorationLine: 'underline',
  },
  retry: {
    marginTop: 8,
  },
  retryLabel: {
    fontSize: 15,
    fontFamily: 'MonaSans-Medium',
  },
  footer: {
    alignItems: 'center',
    marginTop: 4,
  },
});
