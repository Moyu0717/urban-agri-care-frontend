import { useState } from 'react';
import { t } from '../i18n';
import { FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import PersistedPhoto from '../components/PersistedPhoto';
import { Dialog, useToast } from '../components/Motion';
import { Button, Choice, Icon, Page } from '../components/Ui';
import { useLocalStore } from '../services/storage/LocalStore';
import { allPhotos, deleteFileIfUnused, withoutPhoto, type PhotoItem } from '../services/storage/photoLibrary';
import { effective } from '../services/feedback/corrections';
import { displayCondition } from '../data/labels';
import { font, theme, type, lineHeight, themed } from '../theme';
import { formatDateTime } from '../utils/dates';
import { useThemeVersion } from '../useThemeVersion';

/**
 * Gallery: every saved photo as a plain photo wall. History is the list of scan results; this screen is only
 * for looking at photos. Tapping one opens it full screen (swipe for the next), where it can be deleted.
 */
export default function Gallery() {
  useThemeVersion();
  const { data, update } = useLocalStore();
  const toast = useToast();
  const { width, height } = useWindowDimensions();
  const [plantId, setPlantId] = useState('all');
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const [deleting, setDeleting] = useState<PhotoItem | null>(null);
  const all = allPhotos(data);
  const photos = all.filter((photo) => plantId === 'all' || photo.plantId === plantId);
  const withPhotos = data.plants.filter((plant) => all.some((photo) => photo.plantId === plant.id));
  const plantName = (id?: string) => data.plants.find((plant) => plant.id === id)?.name;
  const scanOf = (photo: PhotoItem) => { const d = data.diagnoses.find((item) => item.id === photo.diagnosisId); return d ? effective(d) : undefined; };
  const [gridWidth, setGridWidth] = useState(0);
  const tile = gridWidth ? Math.floor((gridWidth - 4) / 3) : 0; // whole points, so three always fit in a row
  const open = openIndex === null ? undefined : photos[openIndex];

  const remove = async () => {
    const photo = deleting; setDeleting(null);
    if (!photo) return;
    const next = withoutPhoto(data, photo.uri);
    try {
      await update((old) => withoutPhoto(old, photo.uri));
      deleteFileIfUnused(next, photo.uri);
      if (photos.length <= 1) setOpenIndex(null); else if (openIndex !== null && openIndex >= photos.length - 1) setOpenIndex(photos.length - 2);
      toast('Photo deleted', 'trash');
    } catch { toast('Could not delete', 'alert-circle'); }
  };

  return <Page title="Gallery" back>
    {withPhotos.length > 1 ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filters}>
      <Choice label="All plants" active={plantId === 'all'} icon="images-outline" onPress={() => setPlantId('all')} />
      {withPhotos.map((plant) => <Choice key={plant.id} label={plant.name} active={plantId === plant.id} icon="leaf-outline" onPress={() => setPlantId(plant.id)} />)}
    </ScrollView> : null}
    {photos.length ? <>
      <Text style={s.count}>{t(photos.length === 1 ? '{n} photo' : '{n} photos', { n: photos.length })}</Text>
      <View style={s.grid} onLayout={(e) => setGridWidth(e.nativeEvent.layout.width)}>{tile > 0 && photos.map((photo, index) => <Pressable key={photo.uri} accessibilityRole="imagebutton" accessibilityLabel={`Photo, ${formatDateTime(photo.createdAt)}`} onPress={() => setOpenIndex(index)} style={({ pressed }) => [{ width: tile, height: tile }, pressed && { opacity: 0.8 }]}>
        <PersistedPhoto uri={photo.uri} height={tile} cover square />
      </Pressable>)}</View>
    </> : <View style={s.empty}><Icon name="images-outline" size={30} color={theme.sage} /><Text style={s.emptyText}>{t('No photos yet. Photos from scans and plant journals show up here.')}</Text>{data.plants.length ? <Button label="My Plants" icon="leaf-outline" onPress={() => router.navigate('/plants')} outline small /> : null}</View>}

    <Modal visible={openIndex !== null} animationType="fade" onRequestClose={() => setOpenIndex(null)} statusBarTranslucent>
      <SafeAreaView style={s.viewer}>
        <StatusBar style="light" />
        <View style={s.viewerTop}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close photo" onPress={() => setOpenIndex(null)} hitSlop={10} style={s.viewerBtn}><Icon name="close" size={24} color="#fff" /></Pressable>
          <Text style={s.viewerCount}>{openIndex !== null ? `${openIndex + 1} / ${photos.length}` : ''}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Delete photo" onPress={() => open && setDeleting(open)} hitSlop={10} style={s.viewerBtn}><Icon name="trash-outline" size={22} color="#fff" /></Pressable>
        </View>
        {openIndex !== null ? <FlatList
          data={photos} horizontal pagingEnabled showsHorizontalScrollIndicator={false} keyExtractor={(photo) => photo.uri}
          initialScrollIndex={openIndex} getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
          onMomentumScrollEnd={(e) => setOpenIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
          renderItem={({ item }) => <View style={{ width, justifyContent: 'center' }}><PersistedPhoto uri={item.uri} height={height * 0.62} dark /></View>}
          style={{ flex: 1 }}
        /> : null}
        {open ? <View style={s.caption}>
          <Text style={s.captionTitle}>{plantName(open.plantId) ?? (scanOf(open) ? scanOf(open)!.crop : 'Photo')}</Text>
          <Text style={s.captionText}>{formatDateTime(open.createdAt)}{scanOf(open) ? `  ·  Scan: ${displayCondition(scanOf(open)!.condition)}` : ''}</Text>
          {scanOf(open) ? <Pressable accessibilityRole="link" onPress={() => { const id = open.diagnosisId!; setOpenIndex(null); setTimeout(() => router.push({ pathname: '/result', params: { id, view: '1' } }), 350); }} hitSlop={8}><Text style={s.captionLink}>See scan result</Text></Pressable> : null}
        </View> : null}
        <Dialog visible={!!deleting} onClose={() => setDeleting(null)} icon="trash-outline" color={theme.danger} title="Delete this photo?"
          message={deleting?.diagnosisId ? 'It is removed everywhere in the app. The scan result stays in History, without the photo.' : 'It is removed everywhere in the app, including the plant journal.'}
          actions={[{ label: 'Delete', kind: 'danger', onPress: () => void remove() }, { label: 'Cancel', kind: 'plain', onPress: () => setDeleting(null) }]} />
      </SafeAreaView>
    </Modal>
  </Page>;
}

const s = themed(() => StyleSheet.create({
  filters: { gap: 8, paddingBottom: 12 },
  count: { color: theme.muted, fontFamily: font.regular, fontSize: type.small, marginBottom: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 2, borderRadius: 14, overflow: 'hidden' },
  empty: { alignItems: 'center', gap: 10, padding: 24, borderRadius: 20, borderWidth: 1, borderStyle: 'dashed', borderColor: theme.border },
  emptyText: { color: theme.muted, fontFamily: font.regular, fontSize: type.body, lineHeight: lineHeight(type.body), textAlign: 'center' },
  viewer: { flex: 1, backgroundColor: '#0E120E' },
  viewerTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 10 },
  viewerBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  viewerCount: { color: 'rgba(255,255,255,0.8)', fontFamily: font.medium, fontSize: type.small },
  caption: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24, gap: 4 },
  captionTitle: { color: '#fff', fontFamily: font.semibold, fontSize: type.body },
  captionText: { color: 'rgba(255,255,255,0.75)', fontFamily: font.regular, fontSize: type.small },
  captionLink: { color: '#B9D8B0', fontFamily: font.semibold, fontSize: type.small, marginTop: 6 },
}));
