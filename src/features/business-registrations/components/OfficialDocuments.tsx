import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { Card, SectionHeader } from '@/components/common/Blocks';
import { Button } from '@/components/common/Button';
import { shareProtectedFile } from '@/components/common/ProtectedFile';
import { vendorRegistrationApi, type ApiRegistrationDocument } from '@/core/api';
import { colors, text } from '@/theme';
import { formatVietnamDate } from '@/utils/format';

const MIME = {
  PDF: 'application/pdf',
  DOCX: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
} as const;

type Group = { key: string; label: string; number: string; createdAt: string; files: ApiRegistrationDocument[] };

function groupDocuments(documents: ApiRegistrationDocument[]): Group[] {
  const groups = new Map<string, Group>();
  for (const d of documents) {
    const key = `${d.kind}|${d.documentNumber}|${d.createdAt.slice(0, 16)}`;
    let group = groups.get(key);
    if (!group) {
      group = { key, label: d.kindLabel, number: d.documentNumber, createdAt: d.createdAt, files: [] };
      groups.set(key, group);
    }
    group.files.push(d);
  }
  return [...groups.values()];
}

/**
 * Bước 6: the documents the ward and the tax office issued for this file — the receipt, any
 * supplement notice, the certificate (with its QR) and the tax-office notice.
 */
export function OfficialDocuments({ registrationId }: { registrationId: number }) {
  const [busy, setBusy] = useState<number | null>(null);
  const query = useQuery({
    queryKey: ['vendor-registrations', registrationId, 'documents'],
    queryFn: () => vendorRegistrationApi.listDocuments(registrationId),
  });
  const groups = groupDocuments(query.data ?? []);
  if (groups.length === 0) return null;

  const open = async (file: ApiRegistrationDocument) => {
    if (busy) return;
    setBusy(file.id);
    await shareProtectedFile(
      `/vendor/registrations/${registrationId}/documents/${file.id}`,
      file.fileName,
      MIME[file.format],
    );
    setBusy(null);
  };

  return (
    <Card style={{ gap: 12, padding: 18 }}>
      <SectionHeader title="Văn bản của hồ sơ" />
      {groups.map((g) => (
        <View key={g.key} style={{ gap: 8 }}>
          <View>
            <Text style={[text.headline, { color: colors.ink }]}>{g.label}</Text>
            <Text style={[text.footnote, { color: colors.muted }]}>
              Số {g.number} · {formatVietnamDate(g.createdAt)}
            </Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {g.files.map((f) => (
              <Button
                key={f.id}
                label={f.format}
                accessibilityHint={`Tải ${g.label} (${f.format})`}
                variant="secondary"
                loading={busy === f.id}
                icon={{ sf: 'arrow.down.doc', md: 'download' }}
                onPress={() => void open(f)}
                style={{ flex: 1 }}
              />
            ))}
          </View>
        </View>
      ))}
      <Text style={[text.footnote, { color: colors.muted }]}>
        Văn bản do hệ thống mô phỏng phát hành để minh hoạ quy trình, không thay thế văn bản của cơ quan nhà nước.
      </Text>
    </Card>
  );
}
