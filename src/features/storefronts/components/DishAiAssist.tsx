import { useMutation } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Icon } from '@/components/common/Icon';
import { errorMessage } from '@/core/api';
import { aiApi, type DishDescriptionSuggestion, type DishRecognition } from '@/core/api/ai-api';
import { colors, fonts, radius, text } from '@/theme';
import { formatVnd } from '@/utils/format';

/** A small tinted button that asks the AI; it never fills anything in by itself. */
function AskButton({ label, busyLabel, busy, disabled, onPress }: { label: string; busyLabel: string; busy: boolean; disabled: boolean; onPress: () => void }) {
  const off = disabled || busy;
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: off, busy }}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, minHeight: 40, paddingHorizontal: 14, borderRadius: radius.full, backgroundColor: colors.brandTint, opacity: off && !busy ? 0.5 : pressed ? 0.75 : 1 })}
    >
      <Icon sf="sparkles" md="auto_awesome" size={15} color={colors.primary} />
      <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: colors.primary }}>{busy ? busyLabel : label}</Text>
    </Pressable>
  );
}

/** "Dùng tên", "Bỏ qua": a quiet text action inside a suggestion. */
function UseLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={6} style={{ minHeight: 36, justifyContent: 'center' }}>
      <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: colors.primary }}>{label}</Text>
    </Pressable>
  );
}

function SuggestionBox({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View accessibilityLabel={title} style={{ gap: 6, padding: 12, borderRadius: radius.control, borderCurve: 'continuous', backgroundColor: colors.kerbPaint, borderWidth: 1, borderColor: colors.brandTint }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Icon sf="sparkles" md="auto_awesome" size={14} color={colors.primary} />
        <Text style={[text.subhead, { color: colors.ink }]}>{title}</Text>
      </View>
      {children}
    </View>
  );
}

/**
 * AIP-02: from the dish photo, suggests a name, one of the platform's categories and a price people
 * usually pay. Each part is applied only when the vendor taps its action; they can still type over it.
 * `imageUrl` uploads the picked photo when needed and resolves with its server URL.
 */
export function DishRecognitionAssist({
  hasPhoto,
  imageUrl,
  onUseName,
  onUseCategory,
  onUsePrice,
}: {
  hasPhoto: boolean;
  imageUrl: () => Promise<string | null>;
  onUseName: (name: string) => void;
  onUseCategory: (categoryId: number) => void;
  onUsePrice: (price: number) => void;
}) {
  const [result, setResult] = useState<DishRecognition | null>(null);
  const recognize = useMutation({
    mutationFn: async () => {
      const url = await imageUrl();
      if (!url) throw new Error('Chưa có ảnh món.');
      return aiApi.dishRecognition(url);
    },
    onSuccess: setResult,
  });

  return (
    <View style={{ gap: 8 }}>
      <AskButton
        label="Nhận diện món từ ảnh"
        busyLabel="Đang nhận diện…"
        busy={recognize.isPending}
        disabled={!hasPhoto}
        onPress={() => {
          setResult(null);
          recognize.mutate();
        }}
      />
      <Text style={[text.caption, { color: colors.muted }]}>
        {hasPhoto ? 'AI gợi ý tên món, danh mục và giá tham khảo từ ảnh. Bạn quyết định dùng hay không.' : 'Chọn ảnh món trước để dùng gợi ý này.'}
      </Text>
      {recognize.isError ? (
        <Text accessibilityRole="alert" style={[text.footnote, { color: colors.onDanger }]}>{errorMessage(recognize.error)} Bạn vẫn có thể tự nhập.</Text>
      ) : null}
      {result && (!result.available || !result.recognized) ? <Text style={[text.footnote, { color: colors.muted }]}>{result.message}</Text> : null}
      {result?.available && result.recognized ? (
        <SuggestionBox title={result.dishName ?? 'Món ăn'}>
          {result.dishName ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <Text style={[text.footnote, { flex: 1, color: colors.ink }]}>
                Tên gợi ý: <Text style={{ fontFamily: fonts.bold }}>{result.dishName}</Text>
                {result.confidence !== null ? ` (độ chắc ${result.confidence}%)` : ''}
              </Text>
              <UseLink label="Dùng tên" onPress={() => onUseName(result.dishName!)} />
            </View>
          ) : null}
          {result.categoryId !== null ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <Text style={[text.footnote, { flex: 1, color: colors.ink }]}>
                Danh mục: <Text style={{ fontFamily: fonts.bold }}>{result.categoryName}</Text>
              </Text>
              <UseLink label="Dùng danh mục" onPress={() => onUseCategory(result.categoryId!)} />
            </View>
          ) : null}
          {result.referencePrice ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <Text style={[text.footnote, { flex: 1, color: colors.ink }]}>
                Giá tham khảo từ {result.referencePrice.dishCount} món cùng danh mục: {formatVnd(result.referencePrice.lowest)} – {formatVnd(result.referencePrice.highest)}, thường khoảng{' '}
                <Text style={{ fontFamily: fonts.bold }}>{formatVnd(result.referencePrice.median)}</Text>.
              </Text>
              <UseLink label="Dùng giá này" onPress={() => onUsePrice(Math.round(result.referencePrice!.median))} />
            </View>
          ) : result.categoryId !== null ? (
            <Text style={[text.caption, { color: colors.muted }]}>Chưa đủ món cùng danh mục để gợi ý giá.</Text>
          ) : null}
        </SuggestionBox>
      ) : null}
    </View>
  );
}

/**
 * AIP-01: a draft description for the dish. It lands in the form only when the vendor taps
 * "Dùng mô tả này"; when there is already a description the action says it will replace it.
 */
export function DishDescriptionAssist({
  name,
  imageUrl,
  hasDescription,
  onUse,
}: {
  name: string;
  imageUrl: () => Promise<string | null>;
  hasDescription: boolean;
  onUse: (description: string) => void;
}) {
  const [result, setResult] = useState<DishDescriptionSuggestion | null>(null);
  const suggest = useMutation({
    mutationFn: async () => aiApi.dishDescription(name.trim(), await imageUrl().catch(() => null)),
    onSuccess: setResult,
  });
  const ready = name.trim().length >= 2;

  return (
    <View style={{ gap: 8 }}>
      <AskButton
        label="Gợi ý mô tả bằng AI"
        busyLabel="Đang viết gợi ý…"
        busy={suggest.isPending}
        disabled={!ready}
        onPress={() => {
          setResult(null);
          suggest.mutate();
        }}
      />
      {!ready ? <Text style={[text.caption, { color: colors.muted }]}>Nhập tên món để nhận gợi ý.</Text> : null}
      {suggest.isError ? (
        <Text accessibilityRole="alert" style={[text.footnote, { color: colors.onDanger }]}>{errorMessage(suggest.error)} Bạn vẫn có thể tự viết mô tả.</Text>
      ) : null}
      {result && !result.description ? <Text style={[text.footnote, { color: colors.muted }]}>{result.message}</Text> : null}
      {result?.description ? (
        <SuggestionBox title="Mô tả gợi ý">
          <Text style={[text.callout, { color: colors.ink }]}>{result.description}</Text>
          <View style={{ flexDirection: 'row', gap: 18 }}>
            <UseLink
              label={hasDescription ? 'Thay mô tả hiện tại' : 'Dùng mô tả này'}
              onPress={() => {
                onUse(result.description!);
                // Only a record of the choice: the text is already in the form, so a failure is never shown.
                if (result.aiLogId !== null) void aiApi.acceptDishDescription(result.aiLogId).catch(() => undefined);
                setResult(null);
              }}
            />
            <UseLink label="Bỏ qua" onPress={() => setResult(null)} />
          </View>
        </SuggestionBox>
      ) : null}
    </View>
  );
}
