import { createContext, useCallback, type ComponentProps, useContext, useEffect, useRef, useState, type PropsWithChildren, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Dimensions, Easing, Keyboard, Modal, PanResponder, Platform, Pressable, ScrollView, StyleSheet, Text, View, type PressableProps, type StyleProp, type ViewStyle, useWindowDimensions } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { font, inkBackground, shadow, theme, type, lineHeight, themed } from '../theme';
import { t } from '../i18n';

/**
 * Motion and popups built only on React Native's Animated + Modal, so they run in Expo Go.
 * Everything respects the system "Reduce motion" setting: animations become instant.
 */
export function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => { if (mounted) setReduced(value); });
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => { mounted = false; sub.remove(); };
  }, []);
  return reduced;
}

/** Fades and slides its children up when they first appear. */
export function FadeIn({ children, delay = 0, distance = 14, style }: PropsWithChildren<{ delay?: number; distance?: number; style?: StyleProp<ViewStyle> }>) {
  const [value] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const anim = Animated.timing(value, { toValue: 1, duration: 360, delay, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    anim.start();
    return () => anim.stop();
  }, [value, delay]);
  return <Animated.View style={[style, { opacity: value, transform: [{ translateY: value.interpolate({ inputRange: [0, 1], outputRange: [distance, 0] }) }] }]}>{children}</Animated.View>;
}

/** Springs from small to full size once, for icons and illustrations. */
export function PopIn({ children, delay = 0 }: PropsWithChildren<{ delay?: number }>) {
  const [value] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const anim = Animated.sequence([Animated.delay(delay), Animated.spring(value, { toValue: 1, friction: 5, tension: 90, useNativeDriver: true })]);
    anim.start();
    return () => anim.stop();
  }, [value, delay]);
  return <Animated.View style={{ opacity: value.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 1, 1] }), transform: [{ scale: value.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] }}>{children}</Animated.View>;
}

/** Pressable that shrinks slightly while held, so taps feel physical. */
export function PressScale({ style, children, scaleTo = 0.96, ...props }: Omit<PressableProps, 'style' | 'children'> & { style?: StyleProp<ViewStyle>; children?: ReactNode; scaleTo?: number }) {
  const [scale] = useState(() => new Animated.Value(1));
  const to = (v: number) => Animated.spring(scale, { toValue: v, friction: 6, tension: 220, useNativeDriver: true }).start();
  return <Pressable {...props} onPressIn={(e) => { to(scaleTo); props.onPressIn?.(e); }} onPressOut={(e) => { to(1); props.onPressOut?.(e); }}>
    <Animated.View style={[style, props.disabled && { opacity: 0.55 }, { transform: [{ scale }] }]}>{children}</Animated.View>
  </Pressable>;
}

/**
 * iPhones show one Modal at a time. A popup that opens while another is still closing (for example the
 * "Plan ready" dialog right after the schedule sheet closes) never appears, and later popups on that
 * screen stop opening too, so buttons look dead. Popups therefore wait until every closing popup is gone.
 */
let closingPopups = 0;
const popupWaiters = new Set<() => void>();
/** Extra time after a Modal is hidden for iOS to finish dismissing it natively before the next one opens. */
const DISMISS_SETTLE_MS = Platform.OS === 'ios' ? 250 : 60;
const releasePopup = () => setTimeout(() => {
  closingPopups = Math.max(0, closingPopups - 1);
  if (!closingPopups) [...popupWaiters].forEach((wake) => wake());
}, DISMISS_SETTLE_MS);

/** Keeps a popup mounted while its closing animation runs. */
function usePresence(visible: boolean, reduced: boolean) {
  const [mounted, setMounted] = useState(visible);
  const [, recheck] = useState(0);
  const [value] = useState(() => new Animated.Value(0));
  const mustWait = visible && !mounted && closingPopups > 0;
  if (visible && !mounted && !mustWait) setMounted(true);
  useEffect(() => {
    if (!mustWait) return;
    const wake = () => recheck((n) => n + 1);
    popupWaiters.add(wake);
    if (!closingPopups) wake();
    return () => { popupWaiters.delete(wake); };
  }, [mustWait]);
  useEffect(() => {
    if (!mounted) return;
    if (visible) {
      if (reduced) value.setValue(1);
      const anim = Animated.spring(value, { toValue: 1, friction: 8, tension: 70, useNativeDriver: true });
      anim.start();
      return () => anim.stop();
    }
    // Closing: other popups wait until this one has unmounted (or reopened).
    closingPopups += 1;
    const anim = Animated.timing(value, { toValue: 0, duration: reduced ? 0 : 200, easing: Easing.in(Easing.quad), useNativeDriver: true });
    anim.start(({ finished }) => { if (finished) setMounted(false); });
    return () => { anim.stop(); releasePopup(); };
  }, [visible, mounted, value, reduced]);
  return { mounted, value };
}

/** Bottom sheet popup with a dimmed backdrop. Tap outside or the handle area to close. */
/** Height of the on-screen keyboard (0 when hidden). Modals do not resize for the keyboard on Android, so sheets lift themselves. */
export function useKeyboardHeight() {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    // Android reports the keyboard height without the navigation bar under it, but an edge-to-edge modal reaches the
    // screen bottom, so a sheet lifted by `height` stays partly behind the keys. Measure from the keyboard top instead.
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', (e) => {
      const fromTop = e.endCoordinates.screenY > 0 ? Dimensions.get('screen').height - e.endCoordinates.screenY : 0;
      setHeight(Math.max(e.endCoordinates.height, fromTop));
    });
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setHeight(0));
    return () => { show.remove(); hide.remove(); };
  }, []);
  return height;
}

/** Pull a sheet down this far (or flick it) and it closes. */
const SHEET_CLOSE_DRAG = 110;

/** Pull further than this past the top of a sheet's content (iOS bounce) and it closes too. */
const SHEET_OVERSCROLL_CLOSE = 70;

/**
 * Swipe-down-to-close for a sheet. The grab bar and title claim the touch as soon as a finger lands there, so the
 * drag always reaches the sheet. On the content: iOS pulls past the top with its native bounce (checked on release),
 * Android hands a downward drag at the top of the content to the sheet.
 */
class SheetGesture {
  private atTop = true;
  private close: () => void = () => {};
  private drag: Animated.Value;
  readonly grab;
  readonly bar;
  readonly content;
  constructor(drag: Animated.Value) {
    this.drag = drag;
    const handlers = {
      onPanResponderMove: (_: unknown, g: { dy: number }) => drag.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (_: unknown, g: { dy: number; vy: number }) => this.settle(g.dy, g.vy),
      onPanResponderTerminate: () => this.settle(0, 0),
      onPanResponderTerminationRequest: () => false,
    };
    // Title row: claim on touch-down (the close button inside still gets its own taps); a drag moves the sheet.
    this.grab = PanResponder.create({ onStartShouldSetPanResponder: () => true, onMoveShouldSetPanResponder: () => true, ...handlers });
    // Grab bar: the same, and a plain tap on it closes too, like most bottom sheets.
    this.bar = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      ...handlers,
      onPanResponderRelease: (_, g) => (Math.abs(g.dy) < 4 && Math.abs(g.dx) < 4 ? this.close() : this.settle(g.dy, g.vy)),
    });
    const wantsDrag = (dx: number, dy: number) => Platform.OS !== 'ios' && this.atTop && dy > 8 && Math.abs(dy) > Math.abs(dx) * 1.2;
    this.content = PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) => wantsDrag(g.dx, g.dy),
      onMoveShouldSetPanResponder: (_, g) => wantsDrag(g.dx, g.dy),
      ...handlers,
    });
  }
  setClose(close: () => void) { this.close = close; }
  reset() { this.drag.setValue(0); this.atTop = true; }
  scrolled(y: number) { this.atTop = y <= 0; }
  /** iOS: the content was pulled down past its top (native bounce) and let go. */
  released(y: number) { if (y < -SHEET_OVERSCROLL_CLOSE) this.settle(SHEET_CLOSE_DRAG + 1, 0); }
  private settle(dy: number, vy: number) {
    if (dy > SHEET_CLOSE_DRAG || vy > 0.9) Animated.timing(this.drag, { toValue: 700, duration: 180, easing: Easing.out(Easing.quad), useNativeDriver: true }).start(() => this.close());
    else Animated.spring(this.drag, { toValue: 0, friction: 7, tension: 90, useNativeDriver: true }).start();
  }
}

export function Sheet({ visible, onClose, title, children }: PropsWithChildren<{ visible: boolean; onClose: () => void; title?: string }>) {
  const reduced = useReducedMotion();
  const { mounted, value } = usePresence(visible, reduced);
  const keyboard = useKeyboardHeight();
  const { height: screenHeight } = useWindowDimensions();
  const lift = keyboard > 0 ? { bottom: keyboard, maxHeight: Math.max(220, screenHeight - keyboard - 48), paddingBottom: 12 } : null;
  const [drag] = useState(() => new Animated.Value(0));
  const [gesture] = useState(() => new SheetGesture(drag));
  useEffect(() => { gesture.setClose(onClose); }, [gesture, onClose]);
  useEffect(() => { if (visible) gesture.reset(); }, [gesture, visible]);
  // Built once, so the drag and the open/close animation always drive the same native nodes.
  const [motion] = useState(() => ({
    slide: Animated.add(value.interpolate({ inputRange: [0, 1], outputRange: [500, 0] }), drag),
    fade: Animated.multiply(value, drag.interpolate({ inputRange: [0, 400], outputRange: [1, 0.2], extrapolate: 'clamp' })),
  }));
  // The Modal stays rendered and is hidden with `visible`, never removed while showing: on iOS a Modal that is
  // removed while visible can leave an invisible layer over the screen that swallows every tap.
  return <Modal transparent visible={mounted} animationType="none" onRequestClose={onClose} statusBarTranslucent>
    <Animated.View style={[s.backdrop, { opacity: motion.fade }]}><Pressable accessibilityLabel={t('Close')} style={StyleSheet.absoluteFill} onPress={onClose} /></Animated.View>
    <Animated.View {...gesture.content.panHandlers} style={[s.sheet, lift, { transform: [{ translateY: motion.slide }] }]}>
      <View {...gesture.bar.panHandlers} style={s.handleArea} accessibilityRole="button" accessibilityLabel={t('Close')} accessibilityHint="Swipe down or tap to close"><View style={s.handle} /></View>
      <View {...gesture.grab.panHandlers}>
        {title ? <View style={s.sheetHead}><Text style={s.sheetTitle}>{t(title)}</Text><Pressable accessibilityRole="button" accessibilityLabel={t('Close')} onPress={onClose} hitSlop={10} style={s.close}><Ionicons name="close" size={20} color={theme.text} /></Pressable></View> : null}
      </View>
      <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ paddingBottom: 8 }} keyboardShouldPersistTaps="handled" scrollEventThrottle={16}
        onScroll={(e) => gesture.scrolled(e.nativeEvent.contentOffset.y)} onScrollEndDrag={(e) => gesture.released(e.nativeEvent.contentOffset.y)}>{children}</ScrollView>
    </Animated.View>
  </Modal>;
}

export type DialogAction = { label: string; onPress: () => void; kind?: 'primary' | 'plain' | 'danger' };
/** Centered popup for confirmations and celebrations. */
export function Dialog({ visible, onClose, icon, color = theme.primary, title, message, actions }: { visible: boolean; onClose: () => void; icon?: ComponentProps<typeof Ionicons>['name']; color?: string; title: string; message?: string; actions: DialogAction[] }) {
  const reduced = useReducedMotion();
  // A tapped action runs only after the dialog has fully closed, so an action that opens another popup or
  // leaves the screen never does it while this Modal is still on screen (iOS ignores or freezes on that).
  const [after, setAfter] = useState<(() => void) | null>(null);
  const { mounted, value } = usePresence(visible && !after, reduced);
  if (!visible && after) setAfter(null);
  useEffect(() => {
    if (!after || mounted) return;
    // If the action kept the dialog open (for example a delete that failed), show it again a moment later.
    let reopen: ReturnType<typeof setTimeout> | undefined;
    const timer = setTimeout(() => { after(); reopen = setTimeout(() => setAfter(null), 600); }, DISMISS_SETTLE_MS);
    return () => { clearTimeout(timer); if (reopen) clearTimeout(reopen); };
  }, [after, mounted]);
  const leave = (action: () => void) => { if (!after) setAfter(() => action); };
  return <Modal transparent visible={mounted} animationType="none" onRequestClose={() => leave(onClose)} statusBarTranslucent>
    <Animated.View style={[s.backdrop, { opacity: value }]}><Pressable accessibilityLabel={t('Close')} style={StyleSheet.absoluteFill} onPress={() => leave(onClose)} /></Animated.View>
    <View style={s.center} pointerEvents="box-none">
      <Animated.View accessibilityViewIsModal style={[s.dialog, { opacity: value, transform: [{ scale: value.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }] }]}>
        {icon ? <View style={[s.dialogIcon, { backgroundColor: color }]}><Ionicons name={icon} size={30} color="#fff" /></View> : null}
        <Text style={s.dialogTitle}>{t(title)}</Text>
        {message ? <Text style={s.dialogText}>{t(message)}</Text> : null}
        <View style={s.dialogActions}>{actions.map((action) => <PressScale key={action.label} accessibilityRole="button" onPress={() => leave(action.onPress)} style={[s.dialogBtn, action.kind === 'plain' ? s.dialogBtnPlain : { backgroundColor: action.kind === 'danger' ? theme.danger : color }]}>
          <Text style={[s.dialogBtnText, action.kind === 'plain' && { color: theme.text }]}>{t(action.label)}</Text>
        </PressScale>)}</View>
      </Animated.View>
    </View>
  </Modal>;
}

/** Optional button on a toast, such as Undo after a delete. A toast with an action stays a few seconds longer. */
export type ToastAction = { label: string; onPress: () => void };
type Toast = { id: number; text: string; icon: ComponentProps<typeof Ionicons>['name']; action?: ToastAction };
const ToastContext = createContext<(text: string, icon?: Toast['icon'], action?: ToastAction) => void>(() => {});
export const useToast = () => useContext(ToastContext);

/** Small confirmation that drops in from the top and leaves by itself. */
export function ToastProvider({ children }: PropsWithChildren) {
  const [toast, setToast] = useState<Toast | null>(null);
  const [value] = useState(() => new Animated.Value(0));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hide = useCallback(() => Animated.timing(value, { toValue: 0, duration: 220, useNativeDriver: true }).start(({ finished }) => { if (finished) setToast(null); }), [value]);
  const show = useCallback((text: string, icon: Toast['icon'] = 'checkmark-circle', action?: ToastAction) => {
    if (timer.current) clearTimeout(timer.current);
    setToast({ id: Date.now(), text, icon, action });
    value.setValue(0);
    Animated.spring(value, { toValue: 1, friction: 7, tension: 80, useNativeDriver: true }).start();
    timer.current = setTimeout(hide, action ? 5000 : 2200);
  }, [value, hide]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  return <ToastContext.Provider value={show}>
    {children}
    {toast ? <View pointerEvents="box-none" style={s.toastWrap}>
      <Animated.View accessibilityLiveRegion="polite" style={[s.toast, { opacity: value, transform: [{ translateY: value.interpolate({ inputRange: [0, 1], outputRange: [-40, 0] }) }, { scale: value.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) }] }]}>
        <Ionicons name={toast.icon} size={18} color="#fff" /><Text style={s.toastText} numberOfLines={2}>{t(toast.text)}</Text>
        {toast.action ? <Pressable accessibilityRole="button" accessibilityLabel={toast.action.label} hitSlop={10} onPress={() => { const run = toast.action!.onPress; if (timer.current) clearTimeout(timer.current); hide(); run(); }} style={s.toastAction}><Text style={s.toastActionText}>{t(toast.action.label)}</Text></Pressable> : null}
      </Animated.View>
    </View> : null}
  </ToastContext.Provider>;
}

/** Shows a success message once as a toast, then calls `clear` so the screen drops it. */
export function useToastMessage(message: string, isOk: boolean, clear: () => void) {
  const toast = useToast();
  const last = useRef('');
  const clearRef = useRef(clear);
  useEffect(() => { clearRef.current = clear; });
  useEffect(() => {
    if (!message) { last.current = ''; return; }
    if (!isOk || last.current === message) return;
    last.current = message;
    toast(message);
    setTimeout(() => clearRef.current(), 0);
  }, [message, isOk, toast]);
}

const s = themed(() => StyleSheet.create({
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(20,28,20,0.45)' },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: '88%', backgroundColor: theme.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 20, paddingBottom: 28, ...shadow, elevation: 20 },
  handleArea: { paddingTop: 6, paddingBottom: 10, alignSelf: 'stretch' },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: theme.border, marginTop: 10, marginBottom: 6 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10 },
  sheetTitle: { fontFamily: font.bold, fontSize: type.title, color: theme.text, letterSpacing: -0.3 },
  close: { width: 34, height: 34, borderRadius: 17, backgroundColor: theme.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 },
  dialog: { width: '100%', maxWidth: 360, backgroundColor: theme.surface, borderRadius: 28, padding: 24, alignItems: 'center', ...shadow, elevation: 20 },
  dialogIcon: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  dialogTitle: { fontFamily: font.bold, fontSize: type.title, color: theme.text, textAlign: 'center', letterSpacing: -0.3 },
  dialogText: { fontFamily: font.regular, fontSize: type.body, lineHeight: lineHeight(type.body), color: theme.muted, textAlign: 'center', marginTop: 8 },
  dialogActions: { alignSelf: 'stretch', gap: 10, marginTop: 20 },
  dialogBtn: { minHeight: 50, borderRadius: 16, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  dialogBtnPlain: { backgroundColor: theme.surfaceAlt },
  dialogBtnText: { fontFamily: font.semibold, fontSize: type.body, color: '#fff' },
  toastWrap: { position: 'absolute', top: 54, left: 0, right: 0, alignItems: 'center', paddingHorizontal: 20 },
  toast: { flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: 420, backgroundColor: inkBackground, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 999, ...shadow, shadowOpacity: 0.25, elevation: 12 },
  toastAction: { marginLeft: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.18)' },
  toastActionText: { color: '#fff', fontFamily: font.semibold, fontSize: type.small },
  toastText: { flexShrink: 1, color: '#fff', fontFamily: font.medium, fontSize: type.small },
}));
