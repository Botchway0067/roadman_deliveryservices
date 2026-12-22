import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type KeyboardTypeOptions,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { Eye, EyeOff } from 'lucide-react-native';

import { colors, fonts, radii, spacing } from '@/theme';
import { Text } from './Text';
import type { IconComponent } from './icons';

type FieldProps = {
  label?: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  error?: string | null;
  hint?: string;
  secure?: boolean;
  icon?: IconComponent;
  right?: ReactNode;
  keyboardType?: KeyboardTypeOptions;
  autoCapitalize?: TextInputProps['autoCapitalize'];
  autoComplete?: TextInputProps['autoComplete'];
  multiline?: boolean;
  maxLength?: number;
  editable?: boolean;
  autoFocus?: boolean;
  returnKeyType?: TextInputProps['returnKeyType'];
  onSubmitEditing?: () => void;
  style?: StyleProp<ViewStyle>;
  inputStyle?: TextInputProps['style'];
};

export function TextField({
  label,
  value,
  onChangeText,
  placeholder,
  error,
  hint,
  secure = false,
  icon: Icon,
  right,
  keyboardType = 'default',
  autoCapitalize = 'none',
  autoComplete,
  multiline = false,
  maxLength,
  editable = true,
  autoFocus,
  returnKeyType,
  onSubmitEditing,
  style,
  inputStyle,
}: FieldProps) {
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(secure);
  const borderColor = error ? colors.red : focused ? colors.green : colors.border;

  return (
    <View style={[styles.field, style]}>
      {label ? <Text variant="smallStrong" style={styles.label}>{label}</Text> : null}
      <View
        style={[
          styles.inputWrap,
          { borderColor },
          focused && { backgroundColor: colors.greenTint },
          error && { backgroundColor: colors.redSoft },
          multiline && styles.inputWrapMultiline,
          !editable && { opacity: 0.6 },
        ]}
      >
        {Icon ? <Icon size={18} color={focused ? colors.green : colors.textMuted} strokeWidth={2.1} /> : null}
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.textMuted}
          secureTextEntry={hidden}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          autoComplete={autoComplete}
          autoCorrect={false}
          multiline={multiline}
          maxLength={maxLength}
          editable={editable}
          autoFocus={autoFocus}
          returnKeyType={returnKeyType}
          onSubmitEditing={onSubmitEditing}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={[styles.input, multiline && styles.inputMultiline, inputStyle]}
        />
        {secure ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={hidden ? 'Show password' : 'Hide password'}
            onPress={() => setHidden((value) => !value)}
            hitSlop={8}
          >
            {hidden ? (
              <Eye size={18} color={colors.textMuted} strokeWidth={2.1} />
            ) : (
              <EyeOff size={18} color={colors.textMuted} strokeWidth={2.1} />
            )}
          </Pressable>
        ) : (
          right
        )}
      </View>
      {error ? (
        <Text variant="caption" color={colors.red} style={styles.helper}>
          {error}
        </Text>
      ) : hint ? (
        <Text variant="caption" style={styles.helper}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

export function OtpInput({
  value,
  onChange,
  length = 6,
  error,
  autoFocus = false,
}: {
  value: string;
  onChange: (value: string) => void;
  length?: number;
  error?: string | null;
  autoFocus?: boolean;
}) {
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const digits = Array.from({ length });

  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Enter the six digit delivery PIN"
        onPress={() => inputRef.current?.focus()}
        style={styles.otpRow}
      >
        {digits.map((_, index) => {
          const active = value.length === index;
          return (
            <View
              key={index}
              style={[
                styles.otpBox,
                active && { borderColor: colors.green, backgroundColor: colors.greenTint },
                value[index] ? { borderColor: colors.greenDark } : null,
                error && { borderColor: colors.red },
              ]}
            >
              <Text style={styles.otpDigit}>{value[index] ?? ''}</Text>
            </View>
          );
        })}
        <TextInput
          ref={inputRef}
          value={value}
          onChangeText={(text) => onChange(text.replace(/\D/g, '').slice(0, length))}
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="one-time-code"
          autoFocus={autoFocus}
          caretHidden
          maxLength={length}
          style={styles.otpHidden}
        />
      </Pressable>
      {error ? (
        <Text variant="caption" color={colors.red} style={styles.helper}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    gap: 6,
  },
  label: {
    marginLeft: 2,
  },
  inputWrap: {
    minHeight: 52,
    borderRadius: radii.md + 2,
    borderWidth: 1.5,
    backgroundColor: colors.card,
    paddingHorizontal: spacing.md + 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  inputWrapMultiline: {
    minHeight: 108,
    alignItems: 'flex-start',
    paddingVertical: spacing.md,
  },
  input: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 15,
    color: colors.text,
    paddingVertical: 0,
    minHeight: 48,
  },
  inputMultiline: {
    minHeight: 82,
    textAlignVertical: 'top',
    lineHeight: 21,
  },
  helper: {
    marginLeft: 2,
  },
  otpRow: {
    flexDirection: 'row',
    gap: spacing.sm + 1,
    justifyContent: 'space-between',
  },
  otpBox: {
    flex: 1,
    maxWidth: 54,
    height: 58,
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  otpDigit: {
    fontFamily: fonts.bold,
    fontSize: 22,
    color: colors.text,
  },
  otpHidden: {
    position: 'absolute',
    opacity: 0.01,
    width: 1,
    height: 1,
  },
});
