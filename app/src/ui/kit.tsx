import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';

import { formatDate, formatNumber, formatShortDate } from '../domain/format';
import { motCountdown } from '../domain/garage';
import type { Car, IsoDate, Todo } from '../domain/types';
import { colors, radius, space, TOUCH } from './theme';

export function Screen({ children, testID }: { children: ReactNode; testID?: string }) {
  return (
    <ScrollView
      testID={testID}
      style={styles.screen}
      contentContainerStyle={styles.screenContent}
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  );
}

export function Loading() {
  return (
    <View style={styles.centre}>
      <ActivityIndicator color={colors.ink} accessibilityLabel="Loading" />
    </View>
  );
}

export function ErrorText({ children, testID }: { children: ReactNode; testID?: string }) {
  return (
    <Text
      style={styles.error}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      testID={testID}
    >
      {children}
    </Text>
  );
}

export function Card({
  children,
  tone = 'plain',
  style,
  testID,
}: {
  children: ReactNode;
  tone?: 'plain' | 'fill';
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  return (
    <View testID={testID} style={[styles.card, tone === 'fill' && styles.cardFill, style]}>
      {children}
    </View>
  );
}

export function Heading({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <View style={styles.row}>
      <Text style={[styles.h2, styles.grow]} accessibilityRole="header">
        {children}
      </Text>
      {right}
    </View>
  );
}

export function Muted({ children, style }: { children: ReactNode; style?: object }) {
  return <Text style={[styles.muted, style]}>{children}</Text>;
}

type PillTone = 'plain' | 'soft' | 'accent' | 'warn' | 'danger' | 'ok';

export function Pill({
  children,
  tone = 'plain',
  testID,
}: {
  children: ReactNode;
  tone?: PillTone;
  testID?: string;
}) {
  return (
    <View testID={testID} style={[styles.pill, pillTones[tone]]}>
      <Text style={[styles.pillText, { color: pillTones[tone].borderColor }]}>{children}</Text>
    </View>
  );
}

const pillTones: Record<PillTone, { borderColor: string; backgroundColor: string }> = {
  plain: { borderColor: colors.ink, backgroundColor: 'transparent' },
  soft: { borderColor: colors.muted, backgroundColor: 'transparent' },
  accent: { borderColor: colors.accent, backgroundColor: colors.accentBg },
  warn: { borderColor: colors.warn, backgroundColor: colors.warnBg },
  danger: { borderColor: colors.danger, backgroundColor: colors.dangerBg },
  ok: { borderColor: colors.ok, backgroundColor: colors.okBg },
};

export function DemoTag() {
  return (
    <Pill tone="warn" testID="demo-data-tag">
      Demo data
    </Pill>
  );
}

export function Button({
  label,
  onPress,
  kind = 'solid',
  disabled,
  testID,
  icon,
  accessibilityHint,
}: {
  label: string;
  onPress: () => void;
  kind?: 'solid' | 'ghost' | 'danger';
  disabled?: boolean;
  testID?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  accessibilityHint?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        kind === 'solid' && styles.buttonSolid,
        kind === 'danger' && styles.buttonDanger,
        (pressed || disabled) && { opacity: 0.6 },
      ]}
    >
      {icon && (
        <Ionicons
          name={icon}
          size={18}
          color={kind === 'solid' ? colors.panel : kind === 'danger' ? colors.danger : colors.ink}
        />
      )}
      <Text
        style={[
          styles.buttonText,
          kind === 'solid' && { color: colors.panel },
          kind === 'danger' && { color: colors.danger },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function Field({
  label,
  error,
  hint,
  ...input
}: TextInputProps & { label: string; error?: string | null; hint?: ReactNode }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.muted}
        style={[styles.input, error ? { borderColor: colors.danger } : null]}
        {...input}
      />
      {hint ? <Text style={styles.muted}>{hint}</Text> : null}
      {error ? (
        <ErrorText testID={input.testID ? `${input.testID}-error` : undefined}>{error}</ErrorText>
      ) : null}
    </View>
  );
}

export function KeyValue({ label, value }: { label: string; value: ReactNode }) {
  return (
    <View style={styles.row}>
      <Text style={[styles.muted, styles.grow]}>{label}</Text>
      <Text style={styles.strong}>{value}</Text>
    </View>
  );
}

/** Mileage with the date it comes from underneath. */
export function MileageStamp({
  car,
  testID = 'mileage-value',
}: {
  car: Pick<Car, 'mileage' | 'mileageAsOf' | 'mileageSource'>;
  testID?: string;
}) {
  if (car.mileage === null) return <Muted>Mileage not known yet</Muted>;
  return (
    <View>
      <Text style={styles.big} testID={testID}>
        {formatNumber(car.mileage)} mi
      </Text>
      {car.mileageAsOf && (
        <Text style={styles.stamp} testID={`${testID}-stamp`}>
          as of {formatDate(car.mileageAsOf)}
          {car.mileageSource === 'mot' ? ', from MOT' : ''}
        </Text>
      )}
    </View>
  );
}

export function MotPill({ motExpiry, today }: { motExpiry: IsoDate | null; today: IsoDate }) {
  const { status, label } = motCountdown(motExpiry, today);
  const tone: PillTone =
    status === 'expired'
      ? 'danger'
      : status === 'soon'
        ? 'warn'
        : status === 'ok'
          ? 'plain'
          : 'soft';
  return (
    <Pill tone={tone} testID="mot-countdown">
      {label}
    </Pill>
  );
}

export function StarButton({
  isMain,
  onPress,
  reg,
}: {
  isMain: boolean;
  onPress: () => void;
  reg: string;
}) {
  return (
    <Pressable
      testID={`star-${reg}`}
      accessibilityRole="button"
      accessibilityLabel={isMain ? `${reg} is your main car` : `Make ${reg} your main car`}
      accessibilityState={{ selected: isMain, disabled: isMain }}
      disabled={isMain}
      onPress={onPress}
      hitSlop={8}
      style={styles.iconButton}
    >
      <Ionicons
        name={isMain ? 'star' : 'star-outline'}
        size={24}
        color={isMain ? colors.accent : colors.muted}
      />
    </Pressable>
  );
}

export function TodoRow({
  todo,
  onToggle,
  onOpen,
}: {
  todo: Todo;
  onToggle: () => void;
  onOpen?: () => void;
}) {
  const done = todo.status === 'done';
  return (
    <View style={styles.row} testID={`todo-${todo.partCode ?? todo.id}`}>
      <Pressable
        testID={`todo-check-${todo.partCode ?? todo.id}`}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: done }}
        accessibilityLabel={todo.text}
        onPress={onToggle}
        hitSlop={8}
        style={styles.iconButton}
      >
        <Ionicons
          name={done ? 'checkbox' : 'square-outline'}
          size={24}
          color={done ? colors.ok : colors.ink}
        />
      </Pressable>
      <Pressable
        style={styles.grow}
        onPress={onOpen}
        disabled={!onOpen}
        accessibilityRole={onOpen ? 'link' : undefined}
        accessibilityHint={onOpen ? 'Opens the job guide' : undefined}
      >
        <Text style={[styles.body, done && styles.done]}>{todo.text}</Text>
        <Text style={styles.muted}>
          {done ? 'Done' : `Advisory · do by ${formatShortDate(todo.dueBy)}`}
        </Text>
      </Pressable>
    </View>
  );
}

/** A horizontal bar for a percentage. `scaleMax` is the value that fills the bar. */
export function PercentBar({
  pct,
  scaleMax,
  label,
}: {
  pct: number;
  scaleMax: number;
  label: string;
}) {
  const width = `${Math.max(2, Math.min(100, (pct / Math.max(scaleMax, 1)) * 100))}%` as const;
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: pct, text: `${pct}%` }}
      style={styles.barTrack}
    >
      <View style={[styles.barFill, { width }]} />
    </View>
  );
}

/** A row of mutually exclusive options. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  testID,
  vertical,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  testID?: string;
  vertical?: boolean;
}) {
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={[styles.seg, vertical && { flexDirection: 'column' }]}
      testID={testID}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            testID={testID ? `${testID}-${o.value}` : undefined}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            onPress={() => onChange(o.value)}
            style={[styles.segItem, on && styles.segOn]}
          >
            <Text style={[styles.segText, on && { color: colors.panel }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  screenContent: { padding: space.lg, gap: space.md, paddingBottom: space.xl * 2 },
  centre: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  card: {
    backgroundColor: colors.panel,
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: space.md,
    gap: space.sm,
  },
  cardFill: { backgroundColor: colors.fill },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  grow: { flex: 1, minWidth: 0 },
  h1: { fontSize: 24, fontWeight: '600', color: colors.ink },
  h2: { fontSize: 17, fontWeight: '600', color: colors.ink },
  body: { fontSize: 15, color: colors.ink },
  strong: { fontSize: 15, fontWeight: '600', color: colors.ink },
  big: { fontSize: 20, fontWeight: '600', color: colors.ink },
  muted: { fontSize: 13, color: colors.muted },
  stamp: { fontSize: 12, color: colors.muted },
  done: { textDecorationLine: 'line-through', color: colors.muted },
  error: { fontSize: 14, color: colors.danger },
  label: { fontSize: 14, fontWeight: '500', color: colors.ink },
  field: { gap: space.xs },
  input: {
    minHeight: TOUCH,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.sm,
    paddingHorizontal: space.md,
    fontSize: 16,
    color: colors.ink,
    backgroundColor: colors.panel,
  },
  pill: {
    borderWidth: 1,
    borderRadius: 99,
    paddingHorizontal: space.sm,
    paddingVertical: 2,
    alignSelf: 'flex-start',
  },
  pillText: { fontSize: 12, fontWeight: '500' },
  button: {
    minHeight: TOUCH,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.ink,
    paddingHorizontal: space.lg,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: space.sm,
  },
  buttonSolid: { backgroundColor: colors.ink },
  buttonDanger: { borderColor: colors.danger },
  buttonText: { fontSize: 15, fontWeight: '600', color: colors.ink },
  seg: {
    flexDirection: 'row',
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    overflow: 'hidden',
  },
  segItem: {
    flex: 1,
    minHeight: TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.xs,
    backgroundColor: colors.panel,
  },
  segOn: { backgroundColor: colors.ink },
  segText: { fontSize: 14, fontWeight: '500', color: colors.ink, textAlign: 'center' },
  barTrack: { height: 10, borderRadius: 5, backgroundColor: colors.fill, overflow: 'hidden' },
  barFill: { height: 10, borderRadius: 5, backgroundColor: colors.ink },
  iconButton: { minWidth: TOUCH, minHeight: TOUCH, alignItems: 'center', justifyContent: 'center' },
});
