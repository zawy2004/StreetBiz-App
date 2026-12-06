import { CameraView, scanFromURLAsync, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/common/Button';
import { Icon } from '@/components/common/Icon';
import { showToast } from '@/components/feedback/Toast';
import { colors, fonts, radius } from '@/theme';

type IconSpec = { sf: string; md: string };

export type ScannerAction = { label: string; icon: IconSpec; onPress: () => void };

/** The dark of a camera that has not started yet (and around the permission prompt). */
const VIEWFINDER_BG = '#0E151F';
/** The dim laid over the camera outside the frame, so the eye goes to the square. */
const DIM = 'rgba(8, 12, 18, 0.62)';

/**
 * A full-screen QR scanner in the manner of a banking app: the camera fills the whole screen, the
 * outside of a square frame is dimmed, orange corners and a sweeping line mark the frame, and a
 * row of round buttons sits at the bottom: a QR from the photo library, the torch, then whatever
 * the screen adds (type the code, write a report). Panels such as the typed code open over it as
 * `children`, usually a {@link ScannerPanel}.
 *
 * The frame turns mango while the server answers (`busy`) and red after a refusal (`failed`).
 * Scanning stops while `active` is false; a QR read from a photo still goes to `onScan`.
 */
export function QrScanner({
  title,
  hint,
  busyHint = 'Đang kiểm tra mã…',
  subtitle,
  busy = false,
  failed = false,
  active,
  onScan,
  permissionText,
  onClose,
  headerRight,
  notice,
  actions = [],
  children,
}: {
  title: string;
  hint: string;
  busyHint?: string;
  subtitle?: string;
  busy?: boolean;
  failed?: boolean;
  active: boolean;
  onScan: (data: string) => void;
  permissionText: string;
  onClose?: () => void;
  headerRight?: ReactNode;
  notice?: ReactNode;
  actions?: ScannerAction[];
  children?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const [reading, setReading] = useState(false);
  const granted = !!permission?.granted;
  const frame = Math.round(Math.min(width - 96, 280));

  const fromLibrary = async () => {
    if (reading) return;
    setReading(true);
    try {
      const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
      const uri = picked.canceled ? undefined : picked.assets?.[0]?.uri;
      if (!uri) return;
      const found = await scanFromURLAsync(uri, ['qr']);
      const data = found.find((r) => r.data)?.data;
      if (data) onScan(data);
      else showToast('Không thấy mã QR trong ảnh này. Chọn ảnh rõ mã hơn.', 'error');
    } catch {
      showToast('Không đọc được ảnh. Thử ảnh khác.', 'error');
    } finally {
      setReading(false);
    }
  };

  const tools: (ScannerAction & { on?: boolean })[] = [
    { label: reading ? 'Đang đọc…' : 'Ảnh QR', icon: { sf: 'photo.on.rectangle', md: 'image' }, onPress: () => void fromLibrary() },
    ...(granted ? [{ label: torch ? 'Tắt đèn' : 'Đèn pin', icon: torch ? { sf: 'flashlight.on.fill', md: 'flashlight_on' } : { sf: 'flashlight.off.fill', md: 'flashlight_off' }, onPress: () => setTorch((t) => !t), on: torch }] : []),
    ...actions,
  ];

  return (
    <View style={{ flex: 1, backgroundColor: VIEWFINDER_BG }}>
      {granted ? (
        <CameraView style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} facing="back" enableTorch={torch} barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={active ? ({ data }) => onScan(data) : undefined} />
      ) : null}

      {/* The dimmed outside and the clear square, from four bands around the frame */}
      <View pointerEvents="box-none" style={{ flex: 1 }}>
        <View style={{ flex: 1, backgroundColor: granted ? DIM : 'transparent' }} />
        <View style={{ flexDirection: 'row', height: granted ? frame : 0 }}>
          <View style={{ flex: 1, backgroundColor: DIM }} />
          {granted ? <Frame size={frame} busy={busy} failed={failed} sweeping={active && !busy} /> : null}
          <View style={{ flex: 1, backgroundColor: DIM }} />
        </View>
        {/* Measured natively, so the buttons clear a tab bar as well as the home indicator */}
        <SafeAreaView edges={['bottom']} mode="padding" pointerEvents="box-none" style={{ flex: 1.45, backgroundColor: granted ? DIM : 'transparent', paddingTop: 20, paddingHorizontal: 20, paddingBottom: 16, gap: 14 }}>
          {granted ? (
            <View pointerEvents="none" style={{ alignItems: 'center', gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, minHeight: 34, borderRadius: radius.full, backgroundColor: busy ? colors.sticker : 'rgba(17, 28, 43, 0.72)' }}>
                {busy ? <ActivityIndicator size="small" color={colors.plate} /> : <Icon sf="qrcode.viewfinder" md="qr_code_scanner" size={16} color={colors.white} />}
                <Text style={{ fontFamily: fonts.bold, fontSize: 13.5, color: busy ? colors.plate : colors.white }}>{busy ? busyHint : hint}</Text>
              </View>
              {subtitle && !busy ? <Text style={{ fontFamily: fonts.medium, fontSize: 13.5, lineHeight: 19, color: 'rgba(255,255,255,0.82)', textAlign: 'center', maxWidth: 320 }}>{subtitle}</Text> : null}
            </View>
          ) : null}
          <View style={{ flex: 1 }} />
          {notice ? <View style={{ gap: 10 }}>{notice}</View> : null}
          <View style={{ flexDirection: 'row', justifyContent: 'space-evenly', alignItems: 'flex-start' }}>
            {tools.map((t) => (
              <ToolButton key={t.label} {...t} />
            ))}
          </View>
        </SafeAreaView>
      </View>

      {/* Before the camera runs: waiting for the answer, or asking for it */}
      {!granted ? (
        <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, top: insets.top + 64, bottom: 170 + insets.bottom, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 }}>
          {!permission ? (
            <ActivityIndicator color={colors.white} accessibilityLabel="Đang mở camera" />
          ) : (
            <View style={{ alignItems: 'center', gap: 12 }}>
              <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' }}>
                <Icon sf="camera.fill" md="photo_camera" size={30} color={colors.white} />
              </View>
              <Text style={{ fontFamily: fonts.semibold, fontSize: 15.5, lineHeight: 22, color: colors.white, textAlign: 'center' }}>{permissionText}</Text>
              {permission.canAskAgain ? <Button label="Cho phép camera" onPress={() => void requestPermission()} /> : <Button label="Mở Cài đặt" onPress={() => void Linking.openSettings()} />}
            </View>
          )}
        </View>
      ) : null}

      {/* The top bar over a scrim, so the white title reads over any street scene */}
      <LinearGradient pointerEvents="none" colors={['rgba(14, 21, 31, 0.7)', 'rgba(14, 21, 31, 0)']} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: insets.top + 90 }} />
      <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, top: 0, paddingTop: insets.top + 6, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', minHeight: insets.top + 56 }}>
        <View style={{ width: 96, flexDirection: 'row' }}>
          {onClose ? (
            <Pressable onPress={onClose} hitSlop={8} accessibilityRole="button" accessibilityLabel="Đóng" style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? 'rgba(255,255,255,0.3)' : 'rgba(255,255,255,0.16)' })}>
              <Icon sf="xmark" md="close" size={20} color={colors.white} weight="bold" />
            </Pressable>
          ) : null}
        </View>
        <Text accessibilityRole="header" numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ flex: 1, textAlign: 'center', fontFamily: fonts.heavy, fontSize: 18, color: colors.white }}>
          {title}
        </Text>
        <View style={{ width: 96, flexDirection: 'row', justifyContent: 'flex-end', gap: 8 }}>{headerRight}</View>
      </View>

      {children}
    </View>
  );
}

/** The clear square: four corner brackets and, while it waits for a code, a sweeping line. */
function Frame({ size, busy, failed, sweeping }: { size: number; busy: boolean; failed: boolean; sweeping: boolean }) {
  const c = failed ? colors.danger : busy ? colors.sticker : colors.brand;
  const arm = { position: 'absolute' as const, width: 40, height: 40, borderColor: c };
  const reduceMotion = useReducedMotion();
  const y = useSharedValue(0);
  useEffect(() => {
    if (sweeping && !reduceMotion) y.value = withRepeat(withTiming(1, { duration: 2000, easing: Easing.inOut(Easing.quad) }), -1, true);
    else y.value = 0;
  }, [sweeping, reduceMotion, y]);
  const line = useAnimatedStyle(() => ({ transform: [{ translateY: 10 + y.value * (size - 20) }] }));
  return (
    <View accessible accessibilityLabel="Khung quét mã QR" style={{ width: size, height: size }}>
      <View style={[arm, { left: -3, top: -3, borderLeftWidth: 5, borderTopWidth: 5, borderTopLeftRadius: radius.card }]} />
      <View style={[arm, { right: -3, top: -3, borderRightWidth: 5, borderTopWidth: 5, borderTopRightRadius: radius.card }]} />
      <View style={[arm, { left: -3, bottom: -3, borderLeftWidth: 5, borderBottomWidth: 5, borderBottomLeftRadius: radius.card }]} />
      <View style={[arm, { right: -3, bottom: -3, borderRightWidth: 5, borderBottomWidth: 5, borderBottomRightRadius: radius.card }]} />
      {sweeping && !reduceMotion ? (
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 14, right: 14, top: 0, height: 3 }, line]}>
          <LinearGradient start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} colors={['rgba(255,255,255,0)', colors.brand, 'rgba(255,255,255,0)']} style={{ flex: 1, borderRadius: 2 }} />
        </Animated.View>
      ) : null}
    </View>
  );
}

function ToolButton({ label, icon, onPress, on }: ScannerAction & { on?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityState={on === undefined ? undefined : { selected: on }} style={{ alignItems: 'center', gap: 6, minWidth: 72 }}>
      {({ pressed }) => (
        <>
          <View style={{ width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? colors.white : pressed ? 'rgba(255,255,255,0.32)' : 'rgba(255,255,255,0.18)' }}>
            <Icon sf={icon.sf} md={icon.md} size={23} color={on ? colors.ink : colors.white} />
          </View>
          <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ fontFamily: fonts.semibold, fontSize: 12.5, color: colors.white }}>
            {label}
          </Text>
        </>
      )}
    </Pressable>
  );
}

/**
 * A white panel that rises over the scanner from the bottom, for the typed code and the other
 * ways in. Tapping the dimmed camera above it closes it.
 */
export function ScannerPanel({ visible, title, onClose, children }: { visible: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  if (!visible) return null;
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Đóng bảng" onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(8, 12, 18, 0.45)' }} />
      <View accessibilityViewIsModal style={{ maxHeight: '86%', borderTopLeftRadius: radius.pass, borderTopRightRadius: radius.pass, borderCurve: 'continuous', backgroundColor: colors.bg }}>
        <View style={{ alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: colors.line, marginTop: 10 }} />
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: 8, gap: 12 }}>
          <Text accessibilityRole="header" style={{ flex: 1, fontFamily: fonts.heavy, fontSize: 19, lineHeight: 25, color: colors.ink }}>
            {title}
          </Text>
          <Pressable onPress={onClose} hitSlop={8} accessibilityRole="button" accessibilityLabel="Quay lại quét" style={({ pressed }) => ({ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? colors.line : colors.sunken })}>
            <Icon sf="xmark" md="close" size={16} color={colors.ink} weight="bold" />
          </Pressable>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" contentContainerStyle={{ padding: 20, paddingTop: 14, paddingBottom: Math.max(insets.bottom, 12) + 16, gap: 16 }}>
          {children}
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  );
}
