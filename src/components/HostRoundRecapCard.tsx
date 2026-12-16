import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Mic, Sparkles, X } from 'lucide-react-native';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';

export type HostRecapAccent = 'gold' | 'emerald' | 'copper' | 'crimson';

export interface HostRecapHighlight {
  label: string;
  headline: string;
  detail?: string;
  accent?: HostRecapAccent;
}

export interface HostRoundRecapData {
  gameTitle: string;
  roundLabel: string;
  micOpener: string;
  highlights: HostRecapHighlight[];
}

export function formatPublicRecapHeadline(text: string): string {
  return String(text || '')
    .trim()
    .replace(/^["“]|["”]$/g, '')
    .trim();
}

interface HostRoundRecapCardProps {
  recap: HostRoundRecapData;
  audience?: 'host' | 'guest';
  onDismiss?: () => void;
}

const ACCENT_MAP: Record<HostRecapAccent, { border: string; label: string; bg: string }> = {
  gold: {
    border: '#FBBF24',
    label: '#FDE68A',
    bg: 'rgba(251, 191, 36, 0.12)',
  },
  emerald: {
    border: Colors.accent.emerald,
    label: '#6EE7B7',
    bg: 'rgba(52, 211, 153, 0.12)',
  },
  copper: {
    border: Colors.accent.copper,
    label: Colors.text.copper,
    bg: 'rgba(82, 98, 255, 0.14)',
  },
  crimson: {
    border: Colors.accent.crimson,
    label: '#FDA4AF',
    bg: 'rgba(220, 53, 83, 0.14)',
  },
};

export const HostRoundRecapCard: React.FC<HostRoundRecapCardProps> = ({
  recap,
  audience = 'host',
  onDismiss,
}) => {
  const isGuest = audience === 'guest';
  const headlineText = isGuest
    ? formatPublicRecapHeadline(recap.micOpener)
    : recap.micOpener;

  return (
    <View style={s.card}>
      <View style={s.header}>
        <View style={s.headerLeft}>
          <View style={s.micBadge}>
            {isGuest ? (
              <Sparkles size={17} color="#FBBF24" />
            ) : (
              <Mic size={17} color="#FBBF24" />
            )}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.eyebrow}>
              {isGuest ? 'ROUND RECAP — ROOM HIGHLIGHTS' : 'HOST MIC RECAP — TALKING POINTS'}
            </Text>
            <Text style={s.title}>
              {recap.gameTitle} • {recap.roundLabel}
            </Text>
          </View>
        </View>
        {onDismiss ? (
          <TouchableOpacity
            onPress={onDismiss}
            hitSlop={10}
            style={s.dismissBtn}
            accessibilityLabel={isGuest ? 'Dismiss round recap' : 'Dismiss host recap'}
          >
            <X size={18} color={Colors.text.secondary} />
          </TouchableOpacity>
        ) : null}
      </View>

      <View style={s.openerBox}>
        {isGuest ? null : <Text style={s.openerLabel}>SAY ON THE MIC</Text>}
        <Text style={s.openerText}>{headlineText}</Text>
      </View>

      {recap.highlights.length > 0 ? (
        <View style={s.highlightsList}>
          {recap.highlights.map((item, idx) => {
            const palette = ACCENT_MAP[item.accent || 'copper'];
            return (
              <View
                key={`${item.label}-${idx}`}
                style={[
                  s.highlightRow,
                  {
                    borderLeftColor: palette.border,
                    backgroundColor: palette.bg,
                  },
                ]}
              >
                <Text style={[s.highlightLabel, { color: palette.label }]}>
                  {item.label.toUpperCase()}
                </Text>
                <Text style={s.highlightHeadline}>{item.headline}</Text>
                {item.detail ? <Text style={s.highlightDetail}>{item.detail}</Text> : null}
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
};

const s = StyleSheet.create({
  card: {
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1.5,
    borderColor: '#FBBF24',
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    gap: 12,
    marginVertical: 6,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  headerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  micBadge: {
    width: 34,
    height: 34,
    borderRadius: BorderRadius.full,
    backgroundColor: 'rgba(251, 191, 36, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: {
    fontSize: 12,
    fontWeight: '900',
    color: '#FDE68A',
    letterSpacing: 0.7,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    color: Colors.text.primary,
    marginTop: 1,
  },
  dismissBtn: {
    padding: 4,
  },
  openerBox: {
    backgroundColor: Colors.background.inputBg,
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.35)',
    borderRadius: BorderRadius.sm,
    padding: 12,
    gap: 4,
  },
  openerLabel: {
    fontSize: 12,
    fontWeight: '900',
    color: '#FBBF24',
    letterSpacing: 0.6,
  },
  openerText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFBEB',
    lineHeight: 23,
  },
  highlightsList: {
    gap: 8,
  },
  highlightRow: {
    borderLeftWidth: 3,
    borderRadius: BorderRadius.sm,
    paddingVertical: 10,
    paddingHorizontal: 12,
    gap: 3,
  },
  highlightLabel: {
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  highlightHeadline: {
    fontSize: 16,
    fontWeight: '800',
    color: Colors.text.primary,
    lineHeight: 22,
  },
  highlightDetail: {
    fontSize: 14,
    fontWeight: '500',
    color: Colors.text.secondary,
    lineHeight: 20,
  },
});
