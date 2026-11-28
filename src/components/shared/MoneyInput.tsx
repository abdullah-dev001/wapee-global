import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform } from 'react-native';

import { Input, type InputProps } from '@/components/ui';
import {
  formatMinorAsMajor,
  parseMajorAmount,
  parseMajorToMinor,
  type CurrencyCode,
} from '@/lib/money';

export type MoneyInputProps = Omit<
  InputProps,
  // `onChange` is omitted too: TextInput's own onChange takes an event, and
  // ours takes minor units, so inheriting both makes the type ambiguous.
  'value' | 'onChange' | 'onChangeText' | 'keyboardType' | 'prefix'
> & {
  /** Minor units, or null for an empty field. */
  value: number | null;
  /**
   * Called with minor units; null when the field is emptied or is not a number; NaN when the
   * amount has more decimals than the currency allows (so every `z.number()` schema refuses
   * to save it, while the field shows why). Never a silently shortened amount (B-003).
   */
  onChange: (amountMinor: number | null) => void;
  /** The BRANCH currency (decision 23) — never a business-level default. */
  currency: CurrencyCode;
  /** Business locale, for the decimal separator and digit shapes. */
  locale: string;
  /** Shown inside the field before the number, e.g. "£". */
  symbol?: string;
};

/**
 * Money field that stores **integer minor units** and never floats
 * (CLAUDE.md §6).
 *
 * The text the person is typing is held locally so a half-finished "12." is not
 * reformatted under their cursor; the parsed value goes up on every keystroke.
 * All parsing lives in `lib/money`, which handles the currency exponent (PKR and
 * JPY have none, KWD has three), locale decimal separators, and non-ASCII digits.
 */
export function MoneyInput({
  value,
  onChange,
  currency,
  locale,
  symbol,
  ...inputProps
}: MoneyInputProps) {
  const { t } = useTranslation();
  // The raw text is local so a half-typed "12." is not reformatted under the
  // cursor. `lastProps` lets an EXTERNAL change (loading a record, switching
  // branch) resync the text during render — no effect, no flash of stale value.
  const [text, setText] = useState(() =>
    value === null ? '' : formatMinorAsMajor(value, currency),
  );
  const [lastProps, setLastProps] = useState({ value, currency });

  // Object.is, not !==: NaN (too many decimals) must equal itself or this would loop.
  if (!Object.is(lastProps.value, value) || lastProps.currency !== currency) {
    setLastProps({ value, currency });
    const parsed = text.trim() === '' ? null : parseMajorToMinor(text, currency, locale);
    // Only overwrite when the incoming value is genuinely different from what is
    // already typed, so echoing our own onChange back does not reformat mid-edit.
    // NaN is our own "too many decimals" echo: keep what the person typed.
    if (parsed !== value && !Number.isNaN(value)) {
      setText(value === null ? '' : formatMinorAsMajor(value, currency));
    }
  }

  const typed = text.trim() === '' ? null : parseMajorAmount(text, currency, locale);
  const decimalsError =
    typed && !typed.ok && typed.reason === 'too_many_decimals'
      ? typed.maxDecimals === 0
        ? t('money.wholeNumbersOnly', { currency })
        : t('money.tooManyDecimals', { currency, count: typed.maxDecimals })
      : undefined;

  return (
    <Input
      {...inputProps}
      error={decimalsError ?? inputProps.error}
      value={text}
      onChangeText={(next) => {
        setText(next);
        if (next.trim() === '') return onChange(null);
        const result = parseMajorAmount(next, currency, locale);
        if (result.ok) onChange(result.minor);
        else onChange(result.reason === 'too_many_decimals' ? Number.NaN : null);
      }}
      prefix={symbol}
      // `decimal-pad` has no minus sign, which is right for a price.
      keyboardType={Platform.OS === 'ios' ? 'decimal-pad' : 'numeric'}
      inputMode="decimal"
    />
  );
}
