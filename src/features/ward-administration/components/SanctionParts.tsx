import { Pressable, Text, View } from 'react-native';

import { Chip } from '@/components/common/Chip';
import { Icon } from '@/components/common/Icon';
import { TextField } from '@/components/forms/TextField';
import { StatusPill } from '@/components/status/StatusPill';
import { statusLabel } from '@/core/constants/status-labels';
import { Checkbox } from '@/features/authentication/components/auth-parts';
import { colors, fonts, radius, text } from '@/theme';
import {
  EMPTY_EXHIBIT,
  HOLD_GROUND_OPTIONS,
  calendarDay,
  exhibitLine,
  holdGroundLabel,
  holdWarning,
  parseSuspensionMonths,
  type ExhibitDraft,
} from '../sanction-form-utils';
import type { ViolationExhibit } from '../ward-api';

/** Terms offered as one tap when no frame narrows them; any other whole number can be typed. */
const TERM_PRESETS = [1, 3, 6, 12, 24] as const;

/**
 * How long a permit is suspended. With `frame`, the term of a tước-giấy-phép sanction (Điều 25
 * Luật XLVPHC) inside the decree's frame, defaulting to its middle. Without it, the ward's own
 * suspension as the permit's issuer, 1 to 24 months; with `allowNone` it may stay open.
 */
export function SuspensionTermPicker({
  value,
  onChange,
  allowNone = false,
  frame,
}: {
  value: string;
  onChange: (value: string) => void;
  allowNone?: boolean;
  frame?: { min: number; max: number; middle: number } | null;
}) {
  const typed = value.trim();
  const range = frame ?? { min: 1, max: 24 };
  const invalid = typed !== '' && parseSuspensionMonths(typed, range) === null;
  const presets = frame
    ? [...new Set([frame.min, frame.middle, frame.max])]
    : (TERM_PRESETS as readonly number[]);
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {allowNone ? (
          <Chip
            label="Không ghi thời hạn"
            accessibilityRole="radio"
            selected={typed === ''}
            onPress={() => onChange('')}
          />
        ) : null}
        {presets.map((m) => (
          <Chip
            key={m}
            label={frame && m === frame.middle ? `${m} tháng (mức trung bình)` : `${m} tháng`}
            accessibilityRole="radio"
            selected={typed === String(m)}
            onPress={() => onChange(String(m))}
          />
        ))}
      </View>
      <TextField
        label="Hoặc nhập số tháng"
        value={value}
        onChangeText={(v) => onChange(v.replace(/[^0-9]/g, '').slice(0, 2))}
        keyboardType="number-pad"
        error={invalid ? `Thời hạn từ ${range.min} đến ${range.max} tháng.` : undefined}
        hint={
          typed === ''
            ? allowNone
              ? 'Không ghi thời hạn: giấy phép bị đình chỉ đến khi phường gỡ.'
              : undefined
            : 'Hết thời hạn, giấy phép tự có hiệu lực trở lại và hộ kinh doanh được báo.'
        }
      />
    </View>
  );
}

/**
 * Exhibits being held: name, quantity, unit, condition, the ground for holding and the sealing
 * (Điều 125 khoản 1, 3, 9). `later`: held after the record, so who signed its hold record too.
 */
export function ExhibitDraftRows({
  items,
  onChange,
  later = false,
}: {
  items: ExhibitDraft[];
  onChange: (items: ExhibitDraft[]) => void;
  later?: boolean;
}) {
  const update = (index: number, patch: Partial<ExhibitDraft>) =>
    onChange(items.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  return (
    <View style={{ gap: 12 }}>
      {items.map((item, index) => (
        <View
          key={index}
          style={{
            gap: 8,
            padding: 12,
            borderRadius: radius.control,
            borderCurve: 'continuous',
            backgroundColor: colors.sunken,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text
              style={[text.footnote, { flex: 1, fontFamily: fonts.bold, color: colors.ink }]}
            >{`Tang vật ${index + 1}`}</Text>
            <Pressable
              onPress={() => onChange(items.filter((_, i) => i !== index))}
              accessibilityRole="button"
              accessibilityLabel={`Bỏ tang vật ${index + 1}`}
              hitSlop={8}
              style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 }}
            >
              <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: colors.danger }}>Bỏ</Text>
            </Pressable>
          </View>
          <TextField
            label="Tên tang vật, phương tiện"
            value={item.description}
            onChangeText={(description) =>
              update(index, { description: description.slice(0, 300) })
            }
            placeholder="VD: Bàn nhựa, ô che nắng, xe đẩy"
          />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <TextField
                label="Số lượng"
                value={item.quantity}
                onChangeText={(quantity) =>
                  update(index, { quantity: quantity.replace(/[^0-9.,]/g, '').slice(0, 9) })
                }
                keyboardType="decimal-pad"
              />
            </View>
            <View style={{ flex: 1 }}>
              <TextField
                label="Đơn vị tính"
                value={item.unit}
                onChangeText={(unit) => update(index, { unit: unit.slice(0, 30) })}
              />
            </View>
          </View>
          <TextField
            label="Tình trạng khi tạm giữ"
            value={item.condition}
            onChangeText={(condition) => update(index, { condition: condition.slice(0, 300) })}
            placeholder="VD: Còn sử dụng được, trầy xước nhẹ"
          />
          <Text style={[text.footnote, { fontFamily: fonts.semibold, color: colors.ink }]}>
            Căn cứ tạm giữ
          </Text>
          <View style={{ gap: 6 }}>
            {HOLD_GROUND_OPTIONS.map((o) => (
              <Chip
                key={o.value}
                label={o.label}
                accessibilityRole="radio"
                selected={item.holdGround === o.value}
                onPress={() => update(index, { holdGround: o.value })}
              />
            ))}
          </View>
          <Checkbox checked={item.sealed} onChange={(sealed) => update(index, { sealed })}>
            <Text style={[text.footnote, { color: colors.ink }]}>
              Đã niêm phong trước sự chứng kiến của người vi phạm
            </Text>
          </Checkbox>
          {item.sealed ? null : (
            <TextField
              label="Lý do không niêm phong"
              value={item.unsealedReason}
              onChangeText={(unsealedReason) =>
                update(index, { unsealedReason: unsealedReason.slice(0, 300) })
              }
              placeholder="VD: Phương tiện cồng kềnh, không niêm phong được"
            />
          )}
          {later ? (
            <>
              <Checkbox
                checked={item.violatorSigned}
                onChange={(violatorSigned) => update(index, { violatorSigned })}
              >
                <Text style={[text.footnote, { color: colors.ink }]}>
                  Người vi phạm ký biên bản tạm giữ
                </Text>
              </Checkbox>
              {item.violatorSigned ? null : (
                <TextField
                  label="Người chứng kiến ký thay"
                  value={item.witnessName}
                  onChangeText={(witnessName) =>
                    update(index, { witnessName: witnessName.slice(0, 150) })
                  }
                  hint="Người vi phạm không ký thì phải có ít nhất một người chứng kiến ký."
                />
              )}
            </>
          ) : null}
        </View>
      ))}
      {later ? null : (
        <Chip
          label="Thêm tang vật"
          icon={{ sf: 'plus', md: 'add' }}
          onPress={() => onChange([...items, { ...EMPTY_EXHIBIT }])}
        />
      )}
    </View>
  );
}

/** One exhibit as the record lists it, where its hold stands, and what may still be done with it. */
export function ExhibitRow({
  exhibit,
  action,
}: {
  exhibit: ViolationExhibit;
  action?: React.ReactNode;
}) {
  const s = statusLabel(exhibit.status);
  const warning = holdWarning(exhibit);
  const urgent = Boolean(exhibit.holdDecisionOverdue || exhibit.holdExpired);
  const facts = [
    exhibit.condition ? `Tình trạng: ${exhibit.condition}` : null,
    holdGroundLabel(exhibit.holdGround),
    exhibit.sealed === false
      ? `Không niêm phong: ${exhibit.unsealedReason ?? ''}`
      : exhibit.sealed
        ? 'Đã niêm phong'
        : null,
    exhibit.holdDecisionNumber ? `Quyết định tạm giữ số ${exhibit.holdDecisionNumber}` : null,
    exhibit.status === 'HELD' && exhibit.holdUntil
      ? `Tạm giữ đến hết ngày ${calendarDay(exhibit.holdUntil)}`
      : null,
  ].filter(Boolean);
  return (
    <View
      style={{ gap: 6, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.separator }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Icon sf="shippingbox.fill" md="inventory_2" size={18} color={colors.muted} />
        <Text style={[text.callout, { flex: 1, color: colors.ink }]}>{exhibitLine(exhibit)}</Text>
        <StatusPill label={s.label} tone={s.tone} />
      </View>
      {facts.length > 0 ? (
        <Text style={[text.caption, { color: colors.muted }]}>{facts.join(' · ')}</Text>
      ) : null}
      {warning ? (
        <Text
          accessibilityRole={urgent ? 'alert' : undefined}
          style={[
            text.caption,
            { fontFamily: fonts.bold, color: urgent ? colors.danger : colors.onMango },
          ]}
        >
          {warning}
        </Text>
      ) : null}
      {exhibit.resolutionNote ? (
        <Text style={[text.caption, { color: colors.muted }]}>{exhibit.resolutionNote}</Text>
      ) : null}
      {action}
    </View>
  );
}

/**
 * The decision's choice for each held exhibit: confiscated (Điều 26) or returned. Only an exhibit
 * under a hold decision can be confiscated.
 */
export function ConfiscationChoice({
  exhibits,
  confiscated,
  onChange,
}: {
  exhibits: ViolationExhibit[];
  confiscated: number[];
  onChange: (ids: number[]) => void;
}) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={[text.footnote, { fontFamily: fonts.semibold, color: colors.ink }]}>
        Tang vật đang tạm giữ: đánh dấu tang vật bị tịch thu, còn lại trả cho người vi phạm
      </Text>
      {exhibits.map((e) => {
        const on = confiscated.includes(e.exhibitId);
        // Older servers send no hold details; the server still refuses an undecided one.
        if (e.holdUntil !== undefined && !e.holdDecisionNumber) {
          return (
            <Text key={e.exhibitId} style={[text.footnote, { color: colors.muted }]}>
              {`${exhibitLine(e)} · Chưa có quyết định tạm giữ nên không tịch thu được`}
            </Text>
          );
        }
        return (
          <Checkbox
            key={e.exhibitId}
            checked={on}
            onChange={(next) =>
              onChange(
                next
                  ? [...confiscated, e.exhibitId]
                  : confiscated.filter((id) => id !== e.exhibitId),
              )
            }
          >
            <Text style={[text.footnote, { color: colors.ink }]}>
              {exhibitLine(e)}
              <Text style={{ fontFamily: fonts.bold, color: on ? colors.danger : colors.muted }}>
                {on ? ' · Tịch thu' : ' · Trả lại'}
              </Text>
            </Text>
          </Checkbox>
        );
      })}
    </View>
  );
}
