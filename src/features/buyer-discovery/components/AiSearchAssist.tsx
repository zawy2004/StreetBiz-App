import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Icon } from '@/components/common/Icon';
import { errorMessage } from '@/core/api';
import { aiApi, type SearchIntent } from '@/core/api/ai-api';
import { colors, fonts, radius, text } from '@/theme';
import { applyIntent, looksLikeASentence, type IntentApplication } from '../ai-search';

/**
 * AIP-03: "bún chả dưới 50k gần đây" typed as one sentence. The button reads it once, puts the
 * keywords back in the box and switches on the matching filters, then says in words what it
 * understood. Without the model the keyword rules answer (the server says which), and a failed
 * request leaves the search exactly as typed.
 */
export function AiSearchAssist({ query, hasPosition, onApply }: { query: string; hasPosition: boolean; onApply: (application: IntentApplication) => void }) {
  const [shown, setShown] = useState<{ intent: SearchIntent; notes: string[] } | null>(null);
  const read = useMutation({
    mutationFn: (sentence: string) => aiApi.searchIntent(sentence),
    onSuccess: (intent) => {
      const application = applyIntent(intent, hasPosition);
      onApply(application);
      setShown({ intent, notes: application.notes });
    },
  });

  // A new sentence makes the last reading stale.
  const current = shown && query.trim() === (shown.intent.query ?? '').trim() ? shown : null;

  const ready = looksLikeASentence(query);
  if (!ready && !current && !read.isError) return null;

  return (
    <View style={{ gap: 8, paddingHorizontal: 20 }}>
      {ready && !current ? (
        <Pressable
          onPress={() => read.mutate(query.trim())}
          disabled={read.isPending}
          accessibilityRole="button"
          accessibilityLabel="Dùng AI hiểu câu tìm kiếm"
          accessibilityState={{ busy: read.isPending }}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, minHeight: 44, paddingHorizontal: 16, borderRadius: radius.full, backgroundColor: colors.brandTint, opacity: pressed || read.isPending ? 0.75 : 1 })}
        >
          <Icon sf="sparkles" md="auto_awesome" size={16} color={colors.primary} />
          <Text style={{ fontFamily: fonts.bold, fontSize: 14.5, color: colors.primary }}>{read.isPending ? 'Đang hiểu câu của bạn…' : 'Dùng AI hiểu câu tìm kiếm'}</Text>
        </Pressable>
      ) : null}
      {read.isError ? <Text style={[text.footnote, { color: colors.muted }]}>{errorMessage(read.error)} Tìm kiếm vẫn chạy theo chữ bạn gõ.</Text> : null}
      {current ? (
        <View accessibilityLiveRegion="polite" style={{ gap: 4 }}>
          <Text style={[text.footnote, { color: colors.ink }]}>
            <Text style={{ fontFamily: fonts.bold }}>{current.intent.source === 'AI' ? 'Gợi ý AI' : 'Tìm theo từ khoá'}: </Text>
            {current.intent.explanation}
          </Text>
          {current.notes.map((note) => (
            <Text key={note} style={[text.caption, { color: colors.onMango }]}>{note}</Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}
