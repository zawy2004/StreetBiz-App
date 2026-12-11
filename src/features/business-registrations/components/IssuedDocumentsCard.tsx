import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Card, SectionHeader } from '@/components/common/Blocks';
import { Icon } from '@/components/common/Icon';
import { shareProtectedFile } from '@/components/common/ProtectedFile';
import { vendorRegistrationApi, type ApiRegistrationDocument } from '@/core/api';
import { colors, fonts, radius, text } from '@/theme';
import { formatVietnamDate } from '@/utils/format';

const MIME: Record<ApiRegistrationDocument['format'], string> = {
  PDF: 'application/pdf',
  DOCX: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

/**
 * Bước 6: the documents the ward and the tax office issued for this file (giấy tiếp nhận, thông báo
 * bổ sung, Giấy chứng nhận, thông báo mã số thuế), each a simulation with no legal value, as PDF
 * and Word. Same list as the web client.
 */
export function IssuedDocumentsCard({ registrationId }: { registrationId: number }) {
  const docs = useQuery({
    queryKey: ['vendor-registrations', registrationId, 'documents'],
    queryFn: () => vendorRegistrationApi.listDocuments(registrationId),
  });
  const [opening, setOpening] = useState<number | null>(null);
  const list = docs.data ?? [];
  if (list.length === 0) return null;

  const open = async (d: ApiRegistrationDocument) => {
    setOpening(d.id);
    await shareProtectedFile(`/vendor/registrations/${registrationId}/documents/${d.id}`, d.fileName, MIME[d.format]);
    setOpening(null);
  };

  return (
    <Card style={{ gap: 8, padding: 18 }}>
      <SectionHeader title="Văn bản đã cấp" note="Bản mô phỏng phục vụ đồ án – không có giá trị pháp lý" />
      {list.map((d) => (
        <Pressable
          key={d.id}
          accessibilityRole="button"
          accessibilityLabel={`${d.kindLabel}, ${d.format}, số ${d.documentNumber}`}
          onPress={() => void open(d)}
          disabled={opening !== null}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 12, borderRadius: radius.photo, borderCurve: 'continuous', backgroundColor: pressed ? colors.brandTint : colors.kerbPaint })}
        >
          <Icon sf="doc.text.fill" md="description" size={18} color={colors.primary} />
          <View style={{ flex: 1, gap: 1 }}>
            <Text style={[text.callout, { fontFamily: fonts.bold, color: colors.ink }]}>
              {d.kindLabel} <Text style={{ fontFamily: fonts.regular, color: colors.muted }}>({d.format === 'PDF' ? 'PDF' : 'Word'})</Text>
            </Text>
            <Text style={[text.footnote, { color: colors.muted }]}>
              Số {d.documentNumber} · {formatVietnamDate(d.createdAt)}
            </Text>
          </View>
          <Icon sf={opening === d.id ? 'hourglass' : 'arrow.down.doc'} md={opening === d.id ? 'hourglass_top' : 'download'} size={16} color={colors.primary} />
        </Pressable>
      ))}
    </Card>
  );
}
