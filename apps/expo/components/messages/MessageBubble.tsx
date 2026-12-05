import React from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { Image } from 'expo-image';
import { chatFont, chatSize, useChatTokens } from '@/components/chat/tokens';
import UserAvatarWithFrame from '@/components/UserAvatarWithFrame';
import ListingCard, { type ListingInquiry } from './ListingCard';
import BookingCard from './BookingCard';
import type { BookingMessage } from '@/lib/booking';
import PaymentBubble from './PaymentBubble';
import type { Message } from '@/lib/supabase-messages';

type Props = {
  message: Message;
  isOwn: boolean;
  peerAvatar?: string | null;
  peerFrameUrl?: string | null;
  /** Long-press opens the reaction bar (XMTP-rail chats only). */
  onLongPress?: (message: Message) => void;
  /** Toggle a reaction directly from its chip. */
  onToggleReaction?: (message: Message, emoji: string, add: boolean) => void;
  /** "Gelesen" indicator under the newest own message. */
  showRead?: boolean;
  /** Tap a Röbel-Münzen payment bubble → open its transaction details. */
  onPressPayment?: (message: Message) => void;
  /** Chat design: own-bubble colour (white text). null/undefined = app default. */
  ownBubbleColor?: string | null;
};

function formatTime(isoDate: string): string {
  const date = new Date(isoDate);
  return date.toLocaleTimeString('de-DE', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function tryParseListingInquiry(content: string): ListingInquiry | null {
  try {
    const parsed = JSON.parse(content);
    if (parsed?.type === 'listing_inquiry' && parsed.listingId && parsed.title) {
      return parsed as ListingInquiry;
    }
    // Also handle legacy format from old XMTP messages
    if (parsed?.type === 'product_inquiry' && parsed.listingId && parsed.title) {
      return {
        type: 'listing_inquiry',
        listingId: parsed.listingId,
        title: parsed.title,
        price: parsed.price ?? 0,
        priceType: parsed.priceType ?? 'fixed',
        imageUrl: parsed.imageUrl,
        condition: parsed.condition,
      };
    }
  } catch {
    // Not JSON — regular text message
  }
  return null;
}

/** Booking card ({ type: 'booking' }) and a seller's automatic answer ({ type: 'auto_reply', text }). */
function tryParseBooking(content: string): { booking?: BookingMessage; autoReply?: string; agent?: { id: string; name: string } } | null {
  if (!content.trimStart().startsWith('{')) return null;
  try {
    const parsed = JSON.parse(content);
    if (parsed?.type === 'booking' && parsed.startTime && parsed.title) return { booking: parsed as BookingMessage };
    if (parsed?.type === 'auto_reply' && typeof parsed.text === 'string') return { autoReply: parsed.text };
    // AI agent of an auto-created organiser profile (Ortis): labelled with its own name, never as the organiser.
    if (parsed?.type === 'agent_reply' && typeof parsed.text === 'string') {
      return { autoReply: parsed.text, agent: { id: String(parsed.agent ?? 'stine'), name: String(parsed.agentName ?? 'Stine') } };
    }
  } catch {
    // regular text
  }
  return null;
}

export default function MessageBubble({
  message,
  isOwn,
  peerAvatar,
  peerFrameUrl,
  onLongPress,
  onToggleReaction,
  showRead,
  onPressPayment,
  ownBubbleColor,
}: Props) {
  const t = useChatTokens();
  const ownBg = ownBubbleColor ?? t.bubbleUser;
  const ownText = ownBubbleColor ? '#FFFFFF' : t.bubbleUserText;

  const hasSticker = !!message.sticker?.asset_url;
  const hasText = !!message.content && message.content.trim().length > 0;
  const hasPayment = !!message.payment;

  if (!hasSticker && !hasText && !hasPayment) return null;

  const listingData = !hasSticker && !hasPayment && hasText ? tryParseListingInquiry(message.content) : null;
  const bookingData = !listingData && !hasSticker && !hasPayment && hasText ? tryParseBooking(message.content) : null;

  const timeLabel = showRead
    ? `${formatTime(message.created_at)} · Gelesen`
    : formatTime(message.created_at);

  const reactions = message.reactions ?? [];

  return (
    <View style={[styles.row, isOwn ? styles.rowOwn : styles.rowOther]}>
      {/* Peer avatar (only for other's messages) */}
      {!isOwn && (
        <View style={styles.avatarSlot}>
          <UserAvatarWithFrame
            size={24}
            uri={peerAvatar ?? null}
            frameAssetUrl={peerFrameUrl ?? null}
          />
        </View>
      )}

      <Pressable
        style={[styles.wrapper, isOwn ? styles.wrapperOwn : styles.wrapperOther]}
        onPress={hasPayment && onPressPayment ? () => onPressPayment(message) : undefined}
        onLongPress={onLongPress ? () => onLongPress(message) : undefined}
        delayLongPress={300}
      >
        {bookingData?.booking ? (
          <>
            <BookingCard data={bookingData.booking} isOwn={isOwn} />
            <Text style={[styles.time, isOwn ? styles.timeOwn : styles.timeOther, { color: t.textTertiary }]}>
              {timeLabel}
            </Text>
          </>
        ) : bookingData?.autoReply ? (
          <>
            {bookingData.agent ? (
              <View style={styles.agentHeader}>
                <Image source={{ uri: `https://www.roebel.app/agents/${bookingData.agent.id}/card.png` }} style={styles.agentAvatar} contentFit="contain" />
                <Text style={[styles.agentName, { color: t.textSecondary }]}>{bookingData.agent.name}</Text>
              </View>
            ) : null}
            <View style={[styles.bubble, isOwn ? [styles.bubbleOwn, { backgroundColor: ownBg }] : [styles.bubbleOther, { backgroundColor: t.bubbleBot }]]}>
              <Text style={[styles.text, { color: isOwn ? ownText : t.bubbleBotText }]}>{bookingData.autoReply}</Text>
            </View>
            <Text style={[styles.time, isOwn ? styles.timeOwn : styles.timeOther, { color: t.textTertiary }]}>
              {timeLabel} · {bookingData.agent ? 'KI-Antwort für dieses Profil' : 'Automatische Antwort'}
            </Text>
          </>
        ) : listingData ? (
          <>
            <ListingCard data={listingData} isOwn={isOwn} />
            <Text style={[styles.time, isOwn ? styles.timeOwn : styles.timeOther, { color: t.textTertiary }]}>
              {timeLabel}
            </Text>
          </>
        ) : (
          <>
            {hasPayment && (
              <PaymentBubble
                payment={message.payment!}
                isOwn={isOwn}
                pending={message.delivery === 'sending'}
              />
            )}
            {!hasPayment && hasText && (
              <View
                style={[
                  styles.bubble,
                  isOwn
                    ? [styles.bubbleOwn, { backgroundColor: ownBg }]
                    : [styles.bubbleOther, { backgroundColor: t.bubbleBot }],
                ]}
              >
                <Text
                  style={[
                    styles.text,
                    { color: isOwn ? ownText : t.bubbleBotText },
                  ]}
                >
                  {message.content}
                </Text>
              </View>
            )}
            {hasSticker && (
              <Image
                source={{ uri: message.sticker!.asset_url }}
                style={styles.sticker}
                contentFit="contain"
                accessibilityIgnoresInvertColors
              />
            )}
            {reactions.length > 0 && (
              <View style={[styles.reactionRow, isOwn ? styles.reactionRowOwn : null]}>
                {reactions.map((r) => (
                  <Pressable
                    key={r.emoji}
                    onPress={
                      onToggleReaction
                        ? () => onToggleReaction(message, r.emoji, !r.reactedByMe)
                        : undefined
                    }
                    style={[
                      styles.reactionChip,
                      {
                        backgroundColor: t.chipBackground,
                        borderColor: r.reactedByMe ? t.textPrimary : t.chipBackground,
                      },
                    ]}
                  >
                    <Text style={styles.reactionEmoji}>{r.emoji}</Text>
                    {r.count > 1 && (
                      <Text style={[styles.reactionCount, { color: t.chipText }]}>
                        {r.count}
                      </Text>
                    )}
                  </Pressable>
                ))}
              </View>
            )}
            <Text style={[styles.time, isOwn ? styles.timeOwn : styles.timeOther, { color: t.textTertiary }]}>
              {timeLabel}
            </Text>
          </>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  agentHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  agentAvatar: {
    width: 22,
    height: 22,
  },
  agentName: {
    fontSize: 12,
    fontWeight: '600',
  },
  row: {
    flexDirection: 'row',
    marginVertical: 3,
    paddingHorizontal: chatSize.screenPadH,
  },
  rowOwn: {
    justifyContent: 'flex-end',
  },
  rowOther: {
    justifyContent: 'flex-start',
  },
  avatarSlot: {
    width: 32,
    marginRight: 4,
    justifyContent: 'flex-end',
  },
  wrapper: {
    maxWidth: chatSize.bubbleMaxWidth,
  },
  wrapperOwn: {
    alignItems: 'flex-end',
  },
  wrapperOther: {
    alignItems: 'flex-start',
  },
  bubble: {
    paddingHorizontal: chatSize.bubblePadH,
    paddingVertical: chatSize.bubblePadV,
    borderRadius: chatSize.bubbleRadius,
    borderCurve: 'continuous',
  },
  bubbleOwn: {},
  bubbleOther: {},
  text: {
    fontSize: 17,
    fontFamily: chatFont.regular,
    lineHeight: 22,
  },
  sticker: {
    width: 180,
    height: 180,
    marginTop: 2,
  },
  reactionRow: {
    flexDirection: 'row',
    gap: 4,
    marginTop: 4,
  },
  reactionRowOwn: {
    justifyContent: 'flex-end',
  },
  reactionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  reactionEmoji: {
    fontSize: 13,
  },
  reactionCount: {
    fontSize: 11,
    fontFamily: 'MonaSans-Medium',
  },
  time: {
    fontSize: 11,
    fontFamily: 'MonaSans-Regular',
    marginTop: 2,
  },
  timeOwn: {
    textAlign: 'right',
  },
  timeOther: {
    textAlign: 'left',
  },
});
