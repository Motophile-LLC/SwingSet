import { getEventInviteUrl } from '@/src/lib/inviteLinks';
import { buildRuntimeAppUrl } from '@/src/lib/runtimeUrls';

export type ScannedLudivicQr =
  | { kind: 'checkin'; eventId: string; doorPin?: string; inviteCode?: string }
  | { kind: 'invite'; code: string }
  | { kind: 'mystery_player'; sessionId: string; userId: string; pin?: string }
  | { kind: 'pin'; pin: string }
  | { kind: 'code'; code: string }
  | { kind: 'unknown'; raw: string };

/**
 * QR payload for an individual Murder Mystery player badge (for powers & objectives).
 */
export function getMysteryPlayerQrValue(
  sessionId: string,
  userId: string,
  pin: string
): string {
  const s = encodeURIComponent(sessionId.trim());
  const u = encodeURIComponent(userId.trim());
  const c = encodeURIComponent(pin.replace(/\D/g, '').slice(0, 4));
  return `ludivic://mystery?s=${s}&u=${u}&c=${c}`;
}

/**
 * QR payload for an event's Invite Code / Join link.
 */
export function getEventInviteQrValue(inviteCode: string): string {
  return getEventInviteUrl(inviteCode);
}

/**
 * QR payload for an event's Confirmation Code / 6-digit Door PIN.
 * Scanning with the stock Camera app or in-app scanner opens Check-In with PIN pre-filled.
 */
export function getEventDoorPinQrValue(
  eventId: string,
  doorPin: string,
  inviteCode?: string
): string {
  const cleanEventId = encodeURIComponent(eventId.trim());
  const cleanPin = doorPin.replace(/\D/g, '').slice(0, 6);
  const queryParts: string[] = [];
  if (cleanPin) {
    queryParts.push(`doorPin=${encodeURIComponent(cleanPin)}`);
  }
  if (inviteCode?.trim()) {
    queryParts.push(`inviteCode=${encodeURIComponent(inviteCode.trim().toUpperCase())}`);
  }
  const query = queryParts.length > 0 ? `?${queryParts.join('&')}` : '';
  return buildRuntimeAppUrl(`event/${cleanEventId}/checkin${query}`);
}

/**
 * Parses a scanned QR string from either the in-app scanner or a deep link.
 * Supports:
 *  - ludivic://event/<id>/checkin?doorPin=123456&inviteCode=ABCD
 *  - https://<host>/event/<id>/checkin?doorPin=...
 *  - exp://<host>/--/event/<id>/checkin?doorPin=...
 *  - ludivic://invite/<CODE> / https://<host>/invite/<CODE> / exp://<host>/--/invite/<CODE>
 *  - Raw 6-digit PIN ("123456") or 4-8 char alphanumeric invite code ("ABCD23")
 */
export function parseScannedLudivicQr(rawValue: string): ScannedLudivicQr {
  const trimmed = (rawValue || '').trim();
  if (!trimmed) {
    return { kind: 'unknown', raw: '' };
  }

  // Raw 6-digit Door PIN
  if (/^\d{6}$/.test(trimmed)) {
    return { kind: 'pin', pin: trimmed };
  }

  // Raw 4-8 char alphanumeric invite code
  if (/^[A-Za-z0-9]{4,8}$/.test(trimmed)) {
    return { kind: 'code', code: trimmed.toUpperCase() };
  }

  try {
    const parsed = new URL(trimmed);
    const protocol = parsed.protocol.toLowerCase();
    const isSupportedScheme =
      protocol === 'ludivic:' ||
      protocol === 'https:' ||
      protocol === 'http:' ||
      protocol === 'exp:' ||
      protocol === 'exps:';

    if (!isSupportedScheme) {
      return { kind: 'unknown', raw: trimmed };
    }

    // Reconstruct path across custom scheme (`ludivic://event/id/checkin`) vs HTTP (`https://host/event/id/checkin`)
    const combinedPath =
      protocol === 'ludivic:'
        ? `/${parsed.host}${parsed.pathname}`.replace(/\/+/g, '/')
        : parsed.pathname.replace(/^\/--(?=\/|$)/, '') || '/';

    const segments = combinedPath.split('/').filter(Boolean);

    // /event/<id>/checkin
    if (segments[0] === 'event' && segments[1] && segments[2] === 'checkin') {
      const eventId = decodeURIComponent(segments[1]);
      const doorPinRaw = parsed.searchParams.get('doorPin') || parsed.searchParams.get('pin') || '';
      const doorPin = doorPinRaw.replace(/\D/g, '').slice(0, 6) || undefined;
      const inviteRaw = parsed.searchParams.get('inviteCode') || parsed.searchParams.get('code') || '';
      const inviteCode = inviteRaw.trim().toUpperCase() || undefined;
      return {
        kind: 'checkin',
        eventId,
        ...(doorPin ? { doorPin } : {}),
        ...(inviteCode ? { inviteCode } : {}),
      };
    }

    // /invite/<code>
    if (segments[0] === 'invite' && segments[1]) {
      const code = decodeURIComponent(segments[1]).trim().toUpperCase();
      if (code) {
        return { kind: 'invite', code };
      }
    }

    // ludivic://mystery?s=<sessionId>&u=<userId>&c=<pin>
    if (segments[0] === 'mystery') {
      const sessionId = (parsed.searchParams.get('s') || '').trim();
      const userId = (parsed.searchParams.get('u') || '').trim();
      const pinRaw = parsed.searchParams.get('c') || '';
      const pin = pinRaw.replace(/\D/g, '').slice(0, 4) || undefined;
      if (sessionId && userId) {
        return { kind: 'mystery_player', sessionId, userId, ...(pin ? { pin } : {}) };
      }
    }
  } catch {
    // Fallback regex check for malformed URI strings
    const inviteMatch = trimmed.match(/\/invite\/([A-Za-z0-9_-]{3,16})/i);
    if (inviteMatch?.[1]) {
      return { kind: 'invite', code: inviteMatch[1].toUpperCase() };
    }
  }

  return { kind: 'unknown', raw: trimmed };
}
