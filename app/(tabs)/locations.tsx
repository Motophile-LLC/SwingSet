import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  AlertCircle,
  Clock,
  Heart,
  MapPin,
  QrCode,
  Search,
  Sparkles,
  Trophy,
  Users,
  X,
} from 'lucide-react-native';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import { supabase } from '@/src/lib/supabase';

export type EventCategory =
  | 'Social Mixer'
  | 'Singles'
  | 'Trivia Night'
  | 'Murder Mystery'
  | 'Bar / Pub Crawl'
  | 'Lifestyle'
  | 'Corporate / Team';

export type TimeBucket = 'All' | 'Tonight' | 'This Weekend';

export interface NearbyPublicEvent {
  id: string;
  hostId: string;
  hostName: string;
  title: string;
  category: EventCategory;
  venueName: string;
  address: string;
  timeLabel: string;
  timeBucket: 'Tonight' | 'This Weekend' | 'Upcoming';
  sortTime: number;
  description: string;
  hasTriviaPoints?: boolean;
}

export const MAINSTREAM_EVENT_CATEGORIES: EventCategory[] = [
  'Trivia Night',
  'Murder Mystery',
  'Social Mixer',
  'Singles',
  'Bar / Pub Crawl',
  'Corporate / Team',
];

const NEARBY_CATEGORIES: ('All' | EventCategory)[] = [
  'All',
  ...MAINSTREAM_EVENT_CATEGORIES,
];

function classifyEventTime(startsAt?: string | null): {
  timeLabel: string;
  timeBucket: 'Tonight' | 'This Weekend' | 'Upcoming';
  sortTime: number;
} {
  const now = new Date();
  if (!startsAt) {
    return { timeLabel: 'Live Now', timeBucket: 'Tonight', sortTime: now.getTime() };
  }

  const parsed = new Date(startsAt);
  if (Number.isNaN(parsed.getTime())) {
    return { timeLabel: 'Live Now', timeBucket: 'Tonight', sortTime: now.getTime() };
  }

  const startMs = parsed.getTime();
  const nowMs = now.getTime();
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).getTime();
  const timeStr = parsed.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

  // Live right now or starting later today (including up to 4 hours after scheduled start)
  if (startMs <= nowMs) {
    if (startMs >= nowMs - 4 * 3600 * 1000 || startMs <= endOfToday) {
      return { timeLabel: 'Live Now', timeBucket: 'Tonight', sortTime: startMs };
    }
  }
  if (startMs > nowMs && startMs <= endOfToday) {
    return { timeLabel: `Tonight • ${timeStr}`, timeBucket: 'Tonight', sortTime: startMs };
  }

  // Within next 7 days on Fri (5), Sat (6), or Sun (0)
  const diffDays = (startMs - nowMs) / (24 * 3600 * 1000);
  const day = parsed.getDay();
  const weekday = parsed.toLocaleDateString([], { weekday: 'short' });
  if (diffDays >= 0 && diffDays <= 7 && (day === 5 || day === 6 || day === 0)) {
    return {
      timeLabel: `${weekday} • ${timeStr}`,
      timeBucket: 'This Weekend',
      sortTime: startMs,
    };
  }

  const dateStr = parsed.toLocaleDateString([], { month: 'short', day: 'numeric' });
  return {
    timeLabel: `${dateStr} • ${timeStr}`,
    timeBucket: 'Upcoming',
    sortTime: startMs,
  };
}

export default function NearbyTabScreen() {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'All' | EventCategory>('All');
  const [selectedTime, setSelectedTime] = useState<TimeBucket>('All');
  const [notice, setNotice] = useState<string | null>(null);
  const [loadError, setLoadError] = useState('');
  const [liveEvents, setLiveEvents] = useState<NearbyPublicEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savedHostKeys, setSavedHostKeys] = useState<string[]>([]);
  const [followingOnly, setFollowingOnly] = useState(false);

  const loadSavedHosts = useCallback(async () => {
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const uid = session?.user?.id;
      if (!uid) return;

      const { data, error } = await supabase
        .from('saved_hosts')
        .select('host_key')
        .eq('user_id', uid);
      if (!error && data) {
        setSavedHostKeys(data.map((r: any) => r.host_key));
      }
    } catch {
      // Non-blocking if saved_hosts isn't populated yet
    }
  }, []);

  const loadLivePublicEvents = useCallback(async () => {
    setLoadError('');
    try {
      const { data, error } = await supabase
        .from('events')
        .select('id, owner_id, title, description, is_lifestyle, category, venue_name, venue_address, starts_at')
        .eq('is_public', true)
        .eq('status', 'active')
        .eq('is_lifestyle', false)
        .neq('category', 'Lifestyle')
        .order('starts_at', { ascending: true })
        .limit(30);

      if (error) {
        setLoadError('Could not load nearby events. Pull down to retry.');
        return;
      }

      const mapped: NearbyPublicEvent[] = (data || [])
        .filter((row: any) => !row.is_lifestyle && row.category !== 'Lifestyle')
        .map((row: any) => {
          const cat: EventCategory = MAINSTREAM_EVENT_CATEGORIES.includes(row.category)
            ? row.category
            : 'Social Mixer';
          const timing = classifyEventTime(row.starts_at);
          return {
            id: row.id,
            hostId: row.owner_id || `host_${row.id}`,
            hostName: row.venue_name || 'Event Host',
            title: row.title,
            category: cat,
            venueName: row.venue_name || 'Local Venue',
            address: row.venue_address || 'Check in at venue for details',
            timeLabel: timing.timeLabel,
            timeBucket: timing.timeBucket,
            sortTime: timing.sortTime,
            description: row.description || 'Live public event.',
            hasTriviaPoints: cat === 'Trivia Night',
          };
        });
      setLiveEvents(mapped);
    } catch {
      setLoadError('Could not load nearby events. Pull down to retry.');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadLivePublicEvents();
      loadSavedHosts();
    }, [loadLivePublicEvents, loadSavedHosts])
  );

  const handleRefresh = async () => {
    setRefreshing(true);
    await Promise.all([loadLivePublicEvents(), loadSavedHosts()]);
    setRefreshing(false);
  };

  const toggleFollowHost = async (hostId: string, hostName: string) => {
    const isFollowing = savedHostKeys.includes(hostId);
    const previous = savedHostKeys;
    const optimistic = isFollowing
      ? previous.filter((k) => k !== hostId)
      : [...previous, hostId];
    setSavedHostKeys(optimistic);

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const uid = session?.user?.id;
      if (!uid) {
        setSavedHostKeys(previous);
        setNotice('Sign in to follow hosts.');
        return;
      }

      if (isFollowing) {
        const { error } = await supabase
          .from('saved_hosts')
          .delete()
          .eq('user_id', uid)
          .eq('host_key', hostId);
        if (error) {
          setSavedHostKeys(previous);
          setNotice(`Could not unfollow ${hostName}.`);
          return;
        }
        setNotice(`Unfollowed ${hostName}.`);
      } else {
        const { error } = await supabase.from('saved_hosts').upsert(
          { user_id: uid, host_key: hostId, host_name: hostName },
          { onConflict: 'user_id,host_key' }
        );
        if (error) {
          setSavedHostKeys(previous);
          setNotice(`Could not follow ${hostName}.`);
          return;
        }
        setNotice(`Following ${hostName}!`);
      }
    } catch {
      setSavedHostKeys(previous);
      setNotice('Could not update followed hosts right now.');
    }
  };

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return liveEvents
      .filter((ev) => {
        if (followingOnly && !savedHostKeys.includes(ev.hostId)) return false;
        if (selectedCategory !== 'All' && ev.category !== selectedCategory) return false;
        if (selectedTime !== 'All' && ev.timeBucket !== selectedTime) return false;
        if (q) {
          const hay = `${ev.title} ${ev.hostName} ${ev.venueName} ${ev.address} ${ev.category}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => a.sortTime - b.sortTime);
  }, [followingOnly, liveEvents, savedHostKeys, searchQuery, selectedCategory, selectedTime]);

  const handleCheckInPress = (ev: NearbyPublicEvent) => {
    router.push(`/event/${ev.id}/checkin` as any);
  };

  return (
    <SafeAreaView style={s.container} edges={['left', 'right']}>
      <ScrollView
        contentContainerStyle={s.scroll}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={Colors.accent.copper}
          />
        }
      >
        {/* Compact Search & Quick Filters */}
        <View style={s.filterBar}>
          <View style={s.searchBox}>
            <Search size={16} color={Colors.text.muted} />
            <TextInput
              style={s.searchInput}
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search venue, event, or neighborhood..."
              placeholderTextColor={Colors.text.muted}
            />
          </View>

          <View style={s.quickFilterRow}>
            <View style={s.timePillGroup}>
              {(
                [
                  { label: 'All', value: 'All' },
                  { label: 'Tonight', value: 'Tonight' },
                  { label: 'Weekend', value: 'This Weekend' },
                ] as { label: string; value: TimeBucket }[]
              ).map((bucket) => {
                const active = selectedTime === bucket.value;
                return (
                  <TouchableOpacity
                    key={bucket.value}
                    style={[s.timePill, active && s.timePillActive]}
                    onPress={() => setSelectedTime(bucket.value)}
                  >
                    <Text style={[s.timePillText, active && s.timePillTextActive]}>
                      {bucket.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <TouchableOpacity
              style={[s.followingToggle, followingOnly && s.followingToggleActive]}
              onPress={() => setFollowingOnly((prev) => !prev)}
            >
              <Heart
                size={12}
                color={followingOnly ? '#FFFFFF' : Colors.accent.copper}
                fill={followingOnly ? '#FFFFFF' : 'transparent'}
              />
              <Text style={[s.followingToggleText, followingOnly && { color: '#FFFFFF' }]}>
                Following ({savedHostKeys.length})
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Category Filter Strip */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={s.categoryStrip}
        >
          {NEARBY_CATEGORIES.map((cat) => {
            const active = selectedCategory === cat;
            return (
              <TouchableOpacity
                key={cat}
                style={[s.categoryChip, active && s.categoryChipActive]}
                onPress={() => setSelectedCategory(cat)}
              >
                <Text style={[s.categoryChipText, active && s.categoryChipTextActive]}>
                  {cat}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {loadError ? (
          <View style={s.errCard}>
            <AlertCircle size={16} color={Colors.accent.crimson} />
            <Text style={s.errText}>{loadError}</Text>
          </View>
        ) : null}

        {notice ? (
          <View style={s.noticeCard}>
            <Sparkles size={15} color={Colors.accent.emerald} />
            <Text style={s.noticeText}>{notice}</Text>
            <TouchableOpacity onPress={() => setNotice(null)} hitSlop={8}>
              <X size={15} color={Colors.accent.emerald} />
            </TouchableOpacity>
          </View>
        ) : null}

        {loading ? (
          <View style={s.loadingBox}>
            <ActivityIndicator size="large" color={Colors.accent.copper} />
          </View>
        ) : filteredEvents.length === 0 ? (
          <View style={s.emptyCard}>
            <Users size={24} color={Colors.text.muted} />
            <Text style={s.emptyTitle}>No matching public events nearby</Text>
            <Text style={s.emptyDesc}>
              Try clearing your search or switching category/time filters.
            </Text>
          </View>
        ) : (
          filteredEvents.map((ev) => {
            const isFollowing = savedHostKeys.includes(ev.hostId);
            return (
              <View key={ev.id} style={s.eventCard}>
                {/* 1. Category + Time + Follow */}
                <View style={s.badgeRow}>
                  <View style={s.badgeLeft}>
                    <View style={s.categoryBadge}>
                      {ev.hasTriviaPoints ? (
                        <Trophy size={11} color={Colors.text.copper} />
                      ) : null}
                      <Text style={s.categoryBadgeText}>{ev.category.toUpperCase()}</Text>
                    </View>
                    <View style={s.timeInline}>
                      <Clock size={12} color={Colors.text.secondary} />
                      <Text style={s.timeText}>{ev.timeLabel}</Text>
                    </View>
                  </View>

                  <TouchableOpacity
                    style={[s.followBtn, isFollowing && s.followBtnActive]}
                    onPress={() => toggleFollowHost(ev.hostId, ev.hostName)}
                  >
                    <Heart
                      size={12}
                      color={isFollowing ? '#FFFFFF' : Colors.text.copper}
                      fill={isFollowing ? '#FFFFFF' : 'transparent'}
                    />
                    <Text style={[s.followBtnText, isFollowing && s.followBtnTextActive]}>
                      {isFollowing ? 'Following' : 'Follow'}
                    </Text>
                  </TouchableOpacity>
                </View>

                {/* 2. Title */}
                <Text style={s.eventTitle} numberOfLines={2}>
                  {ev.title}
                </Text>

                {/* 3. Venue, Address & 2-line Description */}
                <View style={s.metaRow}>
                  <MapPin size={14} color={Colors.accent.copper} style={{ marginTop: 2 }} />
                  <Text style={s.venueLine} numberOfLines={2}>
                    <Text style={s.venueName}>{ev.venueName}</Text>
                    {ev.address ? ` • ${ev.address}` : ''}
                  </Text>
                </View>

                {ev.description ? (
                  <Text style={s.eventDesc} numberOfLines={2}>
                    {ev.description}
                  </Text>
                ) : null}

                {/* 4. Check In Action */}
                <TouchableOpacity style={s.checkInBtn} onPress={() => handleCheckInPress(ev)}>
                  <QrCode size={16} color="#FFFFFF" />
                  <Text style={s.checkInBtnText}>Check In at Venue</Text>
                </TouchableOpacity>
              </View>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background.black },
  scroll: { padding: Spacing.md, paddingBottom: Spacing.xl },
  filterBar: {
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    padding: Spacing.sm,
    marginBottom: Spacing.xs,
    gap: 8,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.background.inputBg,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  searchInput: { flex: 1, color: Colors.text.primary, fontSize: 15, padding: 0 },
  quickFilterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  timePillGroup: { flexDirection: 'row', gap: 6 },
  timePill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
  },
  timePillActive: {
    backgroundColor: Colors.accent.copper,
    borderColor: Colors.accent.copper,
  },
  timePillText: { fontSize: 13, fontWeight: '700', color: Colors.text.secondary },
  timePillTextActive: { color: '#FFFFFF' },
  followingToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
    borderColor: Colors.accent.copper,
    backgroundColor: Colors.background.card,
  },
  followingToggleActive: {
    backgroundColor: Colors.accent.copper,
  },
  followingToggleText: { fontSize: 13, fontWeight: '700', color: Colors.text.copper },
  categoryStrip: {
    paddingVertical: 8,
    gap: 8,
    marginBottom: Spacing.sm,
  },
  categoryChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
  },
  categoryChipActive: {
    backgroundColor: Colors.accent.copper,
    borderColor: Colors.accent.copper,
  },
  categoryChipText: { fontSize: 14, fontWeight: '700', color: Colors.text.secondary },
  categoryChipTextActive: { color: '#FFFFFF' },
  errCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255, 92, 122, 0.14)',
    borderWidth: 1,
    borderColor: Colors.accent.crimson,
    borderRadius: BorderRadius.md,
    padding: 12,
    marginBottom: Spacing.md,
  },
  errText: { color: Colors.accent.crimson, fontWeight: '700', fontSize: 14, flex: 1 },
  noticeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(52, 211, 153, 0.14)',
    borderWidth: 1,
    borderColor: Colors.accent.emerald,
    borderRadius: BorderRadius.md,
    padding: 10,
    marginBottom: Spacing.md,
  },
  noticeText: { color: Colors.accent.emerald, fontWeight: '700', fontSize: 14, flex: 1 },
  loadingBox: { paddingVertical: 36, alignItems: 'center' },
  emptyCard: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
    backgroundColor: Colors.background.darkSteel,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    gap: 6,
  },
  emptyTitle: { fontSize: 15, fontWeight: '700', color: Colors.text.primary },
  emptyDesc: { fontSize: 14, color: Colors.text.secondary, textAlign: 'center' },
  eventCard: {
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    gap: 8,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  badgeLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    flexWrap: 'wrap',
  },
  categoryBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.accent.copper,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: BorderRadius.sm,
  },
  categoryBadgeText: {
    color: Colors.text.copper,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  timeInline: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  timeText: { fontSize: 14, fontWeight: '600', color: Colors.text.secondary },
  eventTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: Colors.text.primary,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
  },
  venueLine: { flex: 1, fontSize: 15, color: Colors.text.secondary, lineHeight: 20 },
  venueName: { fontWeight: '700', color: Colors.text.primary },
  eventDesc: {
    fontSize: 15,
    color: Colors.text.secondary,
    lineHeight: 20,
  },
  checkInBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.accent.copper,
    paddingVertical: 11,
    borderRadius: BorderRadius.sm,
    marginTop: 2,
  },
  checkInBtnText: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  followBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.accent.copper,
  },
  followBtnActive: {
    backgroundColor: Colors.accent.copper,
  },
  followBtnText: { fontSize: 13, fontWeight: '800', color: Colors.text.copper },
  followBtnTextActive: { color: '#FFFFFF' },
});
