import { useLocalSearchParams } from 'expo-router';
import Head from 'expo-router/head';
import { Platform, StyleSheet, View } from 'react-native';

import { brand } from '@/config/brand';
import { EmbeddedChat } from '@/features/booking-chat';

/**
 * `/<slug>/embed`: the chat panel that `public/chat.js` frames on a business's own website.
 * The only route any site may frame (vercel.json). `?start=book` opens a booking.
 */
export default function EmbeddedChatScreen() {
  const { slug, start, host } = useLocalSearchParams<{
    slug: string;
    start?: string;
    host?: string;
  }>();

  return (
    <>
      {Platform.OS === 'web' ? (
        <Head>
          <title>{brand.name}</title>
          <meta name="robots" content="noindex, nofollow" />
        </Head>
      ) : null}
      <View style={styles.root}>
        <EmbeddedChat slug={slug} startBooking={start === 'book'} hostParam={host} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
