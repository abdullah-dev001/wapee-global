import CalendarPlus from 'lucide-react-native/icons/calendar-plus';
import CircleHelp from 'lucide-react-native/icons/circle-question-mark';
import Clock from 'lucide-react-native/icons/clock';
import Map from 'lucide-react-native/icons/map';
import MapPin from 'lucide-react-native/icons/map-pin';
import MessageCircle from 'lucide-react-native/icons/message-circle';
import MessageSquare from 'lucide-react-native/icons/message-square';
import Phone from 'lucide-react-native/icons/phone';
import { Linking, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AccentProvider, Button, Text } from '@/components/ui';
import { ConfirmationStep } from '@/features/booking-public/components/steps/ConfirmationStep';
import { mapsUrl, telUrl, whatsappUrl } from '@/features/website/links';
import { type ResolvedWebsiteTheme } from '@/features/website/websiteTheme';
import { theme } from '@/lib/theme';

import { type ChatAction, type ChatItem, type LocationCardKind } from '../chatState';
import { type EnabledChatConfig } from '../types';
import { ChatBubble, ChatPanelCard } from './ChatBubble';
import { ChatOption } from './ChatOption';
import { HoursCard } from './HoursCard';
import { MessageForm } from './MessageForm';

export type ChatItemViewProps = {
  item: ChatItem;
  slug: string;
  config: EnabledChatConfig;
  site: ResolvedWebsiteTheme;
  dispatch: (action: ChatAction) => void;
  onBook: () => void;
};

const open = (url: string) => void Linking.openURL(url).catch(() => undefined);

export function ChatItemView({ item, slug, config, site, dispatch, onBook }: ChatItemViewProps) {
  const { t, i18n } = useTranslation();
  const accent = site.accentText;
  const { locations } = config;

  const locationReply = (kind: LocationCardKind) => ({
    from: 'bot' as const,
    kind,
    locationIndex: locations.length > 1 ? null : 0,
  });

  switch (item.kind) {
    case 'text':
      return <ChatBubble text={item.text} site={item.from === 'customer' ? site : undefined} />;

    case 'greeting':
      return (
        <ChatBubble
          text={config.greeting || t(config.ai ? 'bookingChat.greeting' : 'bookingChat.greetingNoAi')}
        />
      );

    case 'menu':
      return (
        <View style={styles.list}>
          <ChatOption
            label={t('bookingChat.book')}
            icon={CalendarPlus}
            accent={accent}
            onPress={onBook}
          />
          {locations.length > 0
            ? (
                [
                  ['hours', Clock],
                  ['location', MapPin],
                ] as const
              ).map(([kind, icon]) => (
                <ChatOption
                  key={kind}
                  label={t(`bookingChat.${kind}`)}
                  icon={icon}
                  accent={accent}
                  onPress={() =>
                    dispatch({
                      type: 'choose',
                      label: t(`bookingChat.${kind}`),
                      reply: locationReply(kind),
                    })
                  }
                />
              ))
            : null}
          {config.faqs.length > 0 ? (
            <ChatOption
              label={t('bookingChat.faqs')}
              icon={CircleHelp}
              accent={accent}
              onPress={() =>
                dispatch({
                  type: 'choose',
                  label: t('bookingChat.faqs'),
                  reply: { from: 'bot', kind: 'faqs' },
                })
              }
            />
          ) : null}
          <ChatOption
            label={t('bookingChat.contact')}
            icon={MessageCircle}
            accent={accent}
            onPress={() =>
              dispatch({
                type: 'choose',
                label: t('bookingChat.contact'),
                reply: { from: 'bot', kind: 'contact' },
              })
            }
          />
        </View>
      );

    case 'hours':
    case 'location': {
      const location = item.locationIndex === null ? null : locations[item.locationIndex];
      if (!location) {
        const kind = item.kind;
        return (
          <View style={styles.list}>
            <ChatBubble text={t('bookingChat.chooseLocation')} />
            {locations.map((l, index) => (
              <ChatOption
                key={index}
                label={l.name}
                icon={MapPin}
                accent={accent}
                onPress={() =>
                  dispatch({
                    type: 'choose',
                    label: l.name,
                    reply: { from: 'bot', kind, locationIndex: index },
                  })
                }
              />
            ))}
          </View>
        );
      }
      if (item.kind === 'hours') return <HoursCard location={location} tint={site.accentLight} />;
      const map = mapsUrl(null, location.address);
      return (
        <ChatPanelCard>
          <Text variant="label">{location.name}</Text>
          <Text variant="body" color={location.address ? 'textPrimary' : 'textSecondary'}>
            {location.address || t('bookingChat.noAddress')}
          </Text>
          {map ? (
            <Button variant="ghost" fullWidth startIcon={Map} onPress={() => open(map)}>
              {t('bookingChat.openMap')}
            </Button>
          ) : null}
        </ChatPanelCard>
      );
    }

    case 'faqs':
      return (
        <View style={styles.list}>
          {config.faqs.map((faq, index) => (
            <ChatOption
              key={index}
              label={faq.q}
              accent={accent}
              onPress={() =>
                dispatch({
                  type: 'choose',
                  label: faq.q,
                  reply: { from: 'bot', kind: 'faqAnswer', faqIndex: index },
                })
              }
            />
          ))}
        </View>
      );

    case 'faqAnswer':
      return <ChatBubble text={config.faqs[item.faqIndex]?.a ?? ''} />;

    case 'contact': {
      const whatsapp = whatsappUrl(config.handoverPhone);
      const callable = locations.flatMap((l) => {
        const url = telUrl(l.phone);
        return url ? [{ name: l.name, url }] : [];
      });
      return (
        <ChatPanelCard>
          <Text variant="body">{t('bookingChat.contactIntro')}</Text>
          {whatsapp ? (
            <Button
              variant="ghost"
              fullWidth
              startIcon={MessageCircle}
              onPress={() => open(whatsapp)}
            >
              {t('bookingChat.whatsapp')}
            </Button>
          ) : null}
          {callable.map((c) => (
            <Button
              key={c.name}
              variant="ghost"
              fullWidth
              startIcon={Phone}
              onPress={() => open(c.url)}
            >
              {callable.length > 1
                ? t('bookingChat.callLocation', { name: c.name })
                : t('bookingChat.call')}
            </Button>
          ))}
          <Button
            variant="ghost"
            fullWidth
            startIcon={MessageSquare}
            onPress={() =>
              dispatch({
                type: 'choose',
                label: t('bookingChat.leaveMessage'),
                reply: { from: 'bot', kind: 'messageForm' },
              })
            }
          >
            {t('bookingChat.leaveMessage')}
          </Button>
        </ChatPanelCard>
      );
    }

    case 'messageForm':
      return (
        <AccentProvider value={site}>
          <MessageForm
            slug={slug}
            businessPhone={config.handoverPhone ?? locations[0]?.phone ?? null}
            onSent={() => dispatch({ type: 'messageSent' })}
          />
        </AccentProvider>
      );

    case 'bookingDone':
      return (
        <AccentProvider value={site}>
          <ConfirmationStep
            result={item.result}
            manageUrl={item.manageUrl}
            locale={i18n.language}
            branchAddress={item.branchAddress}
          />
        </AccentProvider>
      );

    case 'messageSent':
      return <ChatBubble text={t('bookingChat.sent', { business: config.businessName })} />;
  }
}

const styles = StyleSheet.create({
  list: { gap: theme.spacing[8] },
});
