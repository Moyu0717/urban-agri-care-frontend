import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { font, theme, type, themed } from '../theme';

const RETRIES = 3;

/** `square`: no rounded corners (photo walls). `dark`: no tinted backdrop (full-screen viewer).
 *  resizeMethod="resize": Android decodes a smaller bitmap for the view, so very large photos do not draw black. */
export default function PersistedPhoto({ uri, height = 230, cover = false, square = false, dark = false }: { uri: string; height?: number; cover?: boolean; square?: boolean; dark?: boolean }) {
  // A photo that was just picked can fail to load once on Android while the same file is still being read
  // for the upload. Try again a moment later before calling it unavailable.
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const onError = () => { if (attempt < RETRIES) setTimeout(() => setAttempt((n) => n + 1), 500 * (attempt + 1)); else setFailed(true); };
  return failed
    ? <View style={[styles.placeholder, { height }, square && { borderRadius: 0 }]}><Ionicons name="image-outline" size={26} color={theme.sage} /><Text style={styles.text}>Saved photo unavailable</Text></View>
    : <Image key={attempt} source={{ uri }} resizeMode={cover ? 'cover' : 'contain'} resizeMethod="resize" style={[styles.image, { height }, square && { borderRadius: 0 }, dark && { backgroundColor: 'transparent', borderRadius: 0 }]} onError={onError} />;
}

const styles = themed(() => StyleSheet.create({
  image: { width: '100%', backgroundColor: theme.primarySoft, borderRadius: 16 },
  placeholder: { width: '100%', backgroundColor: theme.primarySoft, justifyContent: 'center', alignItems: 'center', padding: 8, borderRadius: 16, gap: 6 },
  text: { color: theme.muted, textAlign: 'center', fontFamily: font.regular, fontSize: type.small },
}));
