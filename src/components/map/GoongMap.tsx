import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, View, type StyleProp, type ViewStyle } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

import { env } from '@/core/config/env';
import { colors } from '@/theme';
import { mapHtml } from './goong-map-html';

export type MapMarker = {
  id: string;
  latitude: number;
  longitude: number;
  /** Short text inside the pin (a slot code, a price). */
  label?: string;
  /** Fill and text colours of the pin. */
  fill: string;
  ink: string;
  /** Dashed edge, for "held" (colour is never the only signal). */
  dashed?: boolean;
  selected?: boolean;
  /** `diamond`: a street feature (obstacle) rather than a slot. */
  shape?: 'pin' | 'diamond';
};

/** The base map: Goong's street map, or satellite imagery with the place/road names over it (as on the web). */
export type MapLayer = 'street' | 'satellite';

export type MapBounds = { minLat: number; maxLat: number; minLng: number; maxLng: number };

export type GoongMapHandle = {
  flyTo: (latitude: number, longitude: number, zoom?: number) => void;
  fitMarkers: () => void;
};

type Props = {
  center: [number, number];
  zoom?: number;
  markers: MapMarker[];
  onMarkerPress?: (id: string) => void;
  /** Called after the map stops moving, with what is in view. */
  onBoundsChange?: (bounds: MapBounds) => void;
  /** Tap on the map itself (not a pin): where, for picking a position. */
  onMapPress?: (latitude: number, longitude: number) => void;
  /** The phone's own position, drawn as a blue dot. */
  me?: { latitude: number; longitude: number } | null;
  style?: StyleProp<ViewStyle>;
  /** Fit the view to the markers whenever their set changes. */
  autoFit?: boolean;
  /** A picture of a place inside a scrolling page: no pan or zoom, touches pass to the page. */
  interactive?: boolean;
  /** Street map (default) or satellite imagery. */
  layer?: MapLayer;
};

/**
 * The map of StreetBiz (slots, stalls, positions): Goong's street map in a WebView, drawn with
 * goong-js like the web, or satellite imagery with names (`layer="satellite"`). Pins are drawn
 * from React state; taps, map moves and the view are reported back. Needs the internet for tiles.
 * The Goong key comes from EXPO_PUBLIC_GOONG_MAPTILES_KEY; without it the street map uses
 * Esri's keyless tiles.
 */
export const GoongMap = forwardRef<GoongMapHandle, Props>(function GoongMap(
  { center, zoom = 16, markers, onMarkerPress, onBoundsChange, onMapPress, me, style, autoFit, interactive = true, layer = 'street' },
  ref,
) {
  const web = useRef<WebView<object>>(null);
  const [ready, setReady] = useState(false);
  const fitted = useRef(false);
  const markerJson = useMemo(() => JSON.stringify(markers), [markers]);
  const html = useMemo(() => mapHtml(env.goongMaptilesKey), []);

  useImperativeHandle(ref, () => ({
    flyTo: (lat, lng, z) => web.current?.injectJavaScript(`window.__fly(${lat},${lng},${z ?? 'undefined'});true;`),
    fitMarkers: () => web.current?.injectJavaScript('window.__fit();true;'),
  }));

  useEffect(() => {
    if (!ready) return;
    const fit = autoFit || !fitted.current;
    fitted.current = true;
    web.current?.injectJavaScript(`window.__setMarkers(${markerJson},${fit && markers.length > 0});true;`);
  }, [ready, markerJson, autoFit, markers.length]);

  useEffect(() => {
    if (ready && !interactive) web.current?.injectJavaScript('window.__static();true;');
  }, [ready, interactive]);

  useEffect(() => {
    if (ready) web.current?.injectJavaScript(`window.__layer('${layer}');true;`);
  }, [ready, layer]);

  useEffect(() => {
    if (!ready) return;
    web.current?.injectJavaScript(`window.__setMe(${me ? JSON.stringify(me) : 'null'});true;`);
  }, [ready, me]);

  useEffect(() => {
    if (!ready || markers.length) return;
    web.current?.injectJavaScript(`window.__view(${center[0]},${center[1]},${zoom});true;`);
    // Only when there is nothing to fit: a fresh centre without pins.
  }, [ready, center, zoom, markers.length]);

  const onMessage = (e: WebViewMessageEvent) => {
    let msg: { t: string; id?: string; lat?: number; lng?: number } & Partial<MapBounds>;
    try {
      msg = JSON.parse(e.nativeEvent.data);
    } catch {
      return;
    }
    if (msg.t === 'ready') setReady(true);
    else if (msg.t === 'marker' && msg.id) onMarkerPress?.(msg.id);
    else if (msg.t === 'tap' && msg.lat != null && msg.lng != null) onMapPress?.(msg.lat, msg.lng);
    else if (msg.t === 'bounds' && msg.minLat != null)
      onBoundsChange?.({ minLat: msg.minLat, maxLat: msg.maxLat!, minLng: msg.minLng!, maxLng: msg.maxLng! });
    else if (msg.t === 'fallback' && __DEV__) console.warn('Goong refused the maptiles key; the street map uses Esri tiles.');
  };

  return (
    <View style={[{ overflow: 'hidden', backgroundColor: '#EEF3EF' }, style]} pointerEvents={interactive ? 'auto' : 'none'}>
      <WebView<object>
        ref={web}
        originWhitelist={['*']}
        // The web's address as the page origin, so a Goong key restricted to the StreetBiz domain works here too.
        source={{ html, baseUrl: 'https://www.streetbiz.id.vn/' }}
        onMessage={onMessage}
        javaScriptEnabled
        scrollEnabled={false}
        bounces={false}
        overScrollMode="never"
        setSupportMultipleWindows={false}
        style={{ flex: 1, backgroundColor: 'transparent' }}
        accessibilityLabel="Bản đồ"
      />
      {!ready ? (
        <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={colors.cta} />
        </View>
      ) : null}
    </View>
  );
});
